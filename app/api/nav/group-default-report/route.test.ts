import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { setSessionAuthForTests } from "../../../lib/auth/sessionTenant";
import {
  GROUP_DEFAULT_SETUP_PUBLIC,
  resetGroupDefaultReportProbeForTests,
  setGroupDefaultReportSqlForTests,
} from "../../../lib/groupDefaultReport/store";

const TENANT = "11111111-1111-1111-1111-111111111111";

type Row = { group_key: string; report_key: string; updated_at: string };

const SENTINEL = 'relation "zz_sentinel_c" does not exist SELECT customerId amount required';

function memorySql(opts?: { missing?: boolean; sentinel?: boolean }) {
  const rows = new Map<string, Row>();
  function key(userId: string, tenantId: string, groupKey: string) {
    return userId + "|" + tenantId + "|" + groupKey;
  }
  const sql = function (strings: TemplateStringsArray, ...values: unknown[]) {
    const query = String.raw({ raw: strings });
    if (opts && opts.sentinel) {
      throw new Error(SENTINEL);
    }
    if (opts && opts.missing) {
      throw new Error('relation "user_group_default_report" does not exist');
    }
    if (query.indexOf("LIMIT 0") >= 0) return Promise.resolve([]);
    if (query.indexOf("INSERT INTO public.user_group_default_report") >= 0) {
      const userId = String(values[0]);
      const tenantId = String(values[1]);
      const groupKey = String(values[2]);
      const reportKey = String(values[3]);
      const row = { group_key: groupKey, report_key: reportKey, updated_at: "2026-09-26T00:00:00.000Z" };
      rows.set(key(userId, tenantId, groupKey), row);
      return Promise.resolve([row]);
    }
    if (query.indexOf("DELETE FROM public.user_group_default_report") >= 0) {
      rows.delete(key(String(values[1]), String(values[0]), String(values[2])));
      return Promise.resolve([]);
    }
    if (query.indexOf("SELECT group_key, report_key") >= 0) {
      const tenantId = String(values[0]);
      const userId = String(values[1]);
      const groupKey = values[2] != null ? String(values[2]) : "";
      const out: Row[] = [];
      rows.forEach(function (row, k) {
        if (k.indexOf(userId + "|" + tenantId + "|") !== 0) return;
        if (groupKey && row.group_key !== groupKey) return;
        out.push(row);
      });
      return Promise.resolve(out);
    }
    return Promise.resolve([]);
  };
  return sql as any;
}

function sessionUser(overrides?: Record<string, unknown>) {
  return {
    userId: "22222222-2222-2222-2222-222222222222",
    username: "chris",
    isMaster: false,
    forceDemo: false,
    tenantId: TENANT,
    tenantCompanyTag: "yb",
    tenantName: "Y&B",
    allowedTenantIds: [TENANT],
    allowedTabs: null as string[] | null,
    allowedProducts: ["bi"],
    userType: "salesman",
    slsmanCodes: ["CT", "H"],
    ...overrides,
  };
}

function authAs(overrides?: Record<string, unknown>) {
  const user = sessionUser(overrides);
  setSessionAuthForTests(async function () {
    return { user: user };
  });
  return user;
}

async function readJson(res: Response) {
  return res.json();
}

function url(qs = "") {
  return new Request("http://local.test/api/nav/group-default-report" + qs);
}

afterEach(function () {
  setSessionAuthForTests(null);
  setGroupDefaultReportSqlForTests(null);
  resetGroupDefaultReportProbeForTests();
});

test("PUT saves a default and GET returns it; DELETE clears back to first report", async function () {
  setGroupDefaultReportSqlForTests(memorySql());
  authAs({ userType: "tenant_admin", slsmanCodes: [], allowedTabs: null });
  const { GET, PUT, DELETE } = await import("./route.ts");

  const saved = await PUT(
    new Request("http://local.test/api/nav/group-default-report", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ groupKey: "invoice-dash", reportKey: "margin" }),
    })
  );
  assert.equal(saved.status, 200);
  const savedBody = await readJson(saved);
  assert.equal(savedBody.groupKey, "invoice-dash");
  assert.equal(savedBody.reportKey, "margin");
  assert.equal(savedBody.href, "/invoice-dash/margin");

  const got = await GET(url("?groupKey=invoice-dash"));
  assert.equal(got.status, 200);
  const gotBody = await readJson(got);
  assert.equal(gotBody.reportKey, "margin");
  assert.equal(gotBody.href, "/invoice-dash/margin");

  const listed = await GET(url());
  const listBody = await readJson(listed);
  assert.equal(listBody.defaults.length, 1);
  assert.equal(listBody.defaults[0].href, "/invoice-dash/margin");

  const cleared = await DELETE(
    new Request("http://local.test/api/nav/group-default-report", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ groupKey: "invoice-dash" }),
    })
  );
  assert.equal(cleared.status, 200);
  const clearedBody = await readJson(cleared);
  assert.equal(clearedBody.reportKey, null);
  assert.equal(clearedBody.href, "/invoice-dash/overview");

  const after = await GET(url("?groupKey=invoice-dash"));
  assert.equal((await readJson(after)).reportKey, null);
});

test("GET degrades to no choice when the table is missing; PUT is 503", async function () {
  setGroupDefaultReportSqlForTests(memorySql({ missing: true }));
  authAs();
  const { GET, PUT } = await import("./route.ts");
  const listed = await GET(url());
  assert.equal(listed.status, 200);
  assert.deepEqual((await readJson(listed)).defaults, []);

  const saved = await PUT(
    new Request("http://local.test/api/nav/group-default-report", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ groupKey: "invoice-dash", reportKey: "margin" }),
    })
  );
  assert.equal(saved.status, 503);
  const savedBody = await readJson(saved);
  assert.equal(savedBody.error, GROUP_DEFAULT_SETUP_PUBLIC);
  assert.equal(JSON.stringify(savedBody).indexOf("TODO(backend)") < 0, true);
});

test("unknown report_key and unknown group are rejected", async function () {
  setGroupDefaultReportSqlForTests(memorySql());
  authAs();
  const { PUT } = await import("./route.ts");
  const badReport = await PUT(
    new Request("http://local.test/api/nav/group-default-report", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ groupKey: "invoice-dash", reportKey: "not-a-report" }),
    })
  );
  assert.equal(badReport.status, 400);

  const badGroup = await PUT(
    new Request("http://local.test/api/nav/group-default-report", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ groupKey: "not-a-group", reportKey: "overview" }),
    })
  );
  assert.equal(badGroup.status, 400);
});

test("tab grants and salesman sessions cannot set a default for a disallowed group", async function () {
  setGroupDefaultReportSqlForTests(memorySql());
  authAs({
    userType: "salesman",
    slsmanCodes: ["CT"],
    allowedTabs: ["invoice-dash"],
  });
  const { PUT, GET } = await import("./route.ts");

  const invoice = await PUT(
    new Request("http://local.test/api/nav/group-default-report", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ groupKey: "invoice-dash", reportKey: "freight" }),
    })
  );
  assert.equal(invoice.status, 200);
  assert.equal((await readJson(invoice)).href, "/invoice-dash/freight");

  const gl = await PUT(
    new Request("http://local.test/api/nav/group-default-report", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ groupKey: "gl-dash", reportKey: "overview" }),
    })
  );
  assert.equal(gl.status, 403);

  const glGet = await GET(url("?groupKey=gl-dash"));
  assert.equal(glGet.status, 403);
});

test("defaults work for a second nav group (GL), not only Invoice", async function () {
  setGroupDefaultReportSqlForTests(memorySql());
  authAs({ userType: "tenant_admin", slsmanCodes: [] });
  const { PUT, GET } = await import("./route.ts");
  const saved = await PUT(
    new Request("http://local.test/api/nav/group-default-report", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ groupKey: "gl-dash", reportKey: "statements/pl" }),
    })
  );
  assert.equal(saved.status, 200);
  assert.equal((await readJson(saved)).href, "/gl-dash/statements/pl");
  const got = await GET(url("?groupKey=gl-dash"));
  assert.equal((await readJson(got)).reportKey, "statements/pl");
});

test("Set as default for this group saves and reloads in combined", async function () {
  setGroupDefaultReportSqlForTests(memorySql());
  const BF = "22222222-2222-2222-2222-222222222222";
  authAs({
    userType: "tenant_admin",
    slsmanCodes: [],
    tenantSelection: "all",
    allowedTenantIds: [TENANT, BF],
  });
  const { GET, PUT } = await import("./route.ts");
  const listed = await GET(url());
  assert.equal(listed.status, 200, String((await listed.clone().json()).error || ""));
  const saved = await PUT(
    new Request("http://local.test/api/nav/group-default-report", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ groupKey: "invoice-dash", reportKey: "margin" }),
    })
  );
  assert.equal(saved.status, 200, String((await saved.clone().json()).error || ""));
  assert.equal((await readJson(saved)).href, "/invoice-dash/margin");
  const got = await GET(url("?groupKey=invoice-dash"));
  assert.equal(got.status, 200);
  assert.equal((await readJson(got)).reportKey, "margin");
  const listedAgain = await GET(url());
  assert.equal(listedAgain.status, 200);
  const againBody = await readJson(listedAgain);
  assert.equal(againBody.defaults.length, 1);
  assert.equal(againBody.defaults[0].reportKey, "margin");
  assert.equal(againBody.defaults[0].href, "/invoice-dash/margin");
});

test("Admin User as temp_master (Master, no tenant) GET /api/nav is 200 not 403", async function () {
  setGroupDefaultReportSqlForTests(memorySql());
  authAs({
    isMaster: true,
    username: "temp_master",
    tenantId: "",
    tenantCompanyTag: "",
    tenantName: "",
    allowedTenantIds: [],
    userType: "tenant_admin",
    slsmanCodes: [],
  });
  const { GET } = await import("./route.ts");
  const listed = await GET(url());
  assert.equal(listed.status, 200);
  assert.notEqual(listed.status, 403);
  assert.deepEqual((await readJson(listed)).defaults, []);
});

test("forceDemo session does not crash when the table is missing", async function () {
  setGroupDefaultReportSqlForTests(memorySql({ missing: true }));
  authAs({ forceDemo: true, username: "Demo", userType: "tenant_admin", slsmanCodes: [] });
  const { GET, PUT } = await import("./route.ts");
  const listed = await GET(url());
  assert.equal(listed.status, 200);
  assert.deepEqual((await readJson(listed)).defaults, []);
  const saved = await PUT(
    new Request("http://local.test/api/nav/group-default-report", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ groupKey: "invoice-dash", reportKey: "overview" }),
    })
  );
  assert.ok(saved.status === 503 || saved.status === 200);
});

test("PUT SQL sentinel never appears in the 503 body", async function () {
  setGroupDefaultReportSqlForTests(memorySql({ sentinel: true }));
  authAs();
  const original = console.error;
  console.error = function () {};
  try {
    const { PUT } = await import("./route.ts");
    const saved = await PUT(
      new Request("http://local.test/api/nav/group-default-report", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groupKey: "invoice-dash", reportKey: "margin" }),
      })
    );
    const body = await readJson(saved);
    const dumped = JSON.stringify(body);
    assert.equal(saved.status, 503);
    assert.equal(body.error, GROUP_DEFAULT_SETUP_PUBLIC);
    assert.equal(dumped.indexOf("zz_sentinel_c") < 0, true);
    assert.equal(dumped.indexOf("SELECT") < 0, true);
    assert.equal(dumped.indexOf("TODO(backend)") < 0, true);
  } finally {
    console.error = original;
  }
});
