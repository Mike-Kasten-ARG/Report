import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { setSessionAuthForTests } from "../../../lib/auth/sessionTenant";
import { readHandlerResponse, routeRequest } from "../../../lib/auth/salesmanScopeRouteHarness";
import {
  setMcubedArAuthForTests,
  setMcubedArDemoCookieForTests,
} from "../../../lib/mcubedAr/guard";
import { ArHttpError } from "../../../lib/mcubedAr/errors";
import { createManualInvoice } from "../../../lib/mcubedAr/invoices";
import { setMcubedArSqlForTests, type ArSql } from "../../../lib/mcubedAr/sql";
import { createMemoryArSql, createMemoryArStore } from "../../../lib/mcubedAr/testHarness";

type SessionUser = {
  userId: string;
  username: string;
  isMaster: boolean;
  forceDemo?: boolean;
  demoMode?: boolean;
  userType?: string;
};

function session(user: SessionUser) {
  return { user: user };
}

const TENANT_ADMIN: SessionUser = {
  userId: "user-tenant-admin",
  username: "admin",
  isMaster: false,
  forceDemo: false,
  demoMode: false,
  userType: "tenant_admin",
};
const SALESMAN: SessionUser = {
  userId: "user-salesman",
  username: "chris",
  isMaster: false,
  forceDemo: false,
  demoMode: false,
  userType: "salesman",
};
const DEMO: SessionUser = {
  userId: "user-demo",
  username: "Demo",
  isMaster: false,
  forceDemo: true,
  demoMode: true,
  userType: "tenant_admin",
};
const MASTER_DEMO: SessionUser = {
  userId: "user-master",
  username: "master",
  isMaster: true,
  forceDemo: false,
  demoMode: true,
};
const MASTER: SessionUser = {
  userId: "user-master",
  username: "master",
  isMaster: true,
  forceDemo: false,
  demoMode: false,
};

function authAs(user: SessionUser, cookie?: string | null) {
  const boxed = session(user);
  setSessionAuthForTests(async function () {
    return boxed;
  });
  setMcubedArAuthForTests(async function () {
    return boxed;
  });
  setMcubedArDemoCookieForTests(cookie);
  setMcubedArSqlForTests(createMemoryArSql(createMemoryArStore()));
}

afterEach(function () {
  setSessionAuthForTests(null);
  setMcubedArAuthForTests(null);
  setMcubedArDemoCookieForTests(undefined);
  setMcubedArSqlForTests(null);
});

async function getSummary() {
  const { GET } = await import("./summary/route");
  return readHandlerResponse(await GET());
}

async function postBalance() {
  const { POST } = await import("./balance/route");
  return readHandlerResponse(
    await POST(
      routeRequest("/api/admin/ar/balance", "", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ newBalanceCents: 1, note: "n" }),
      })
    )
  );
}

test("POST /balance is 403 for tenant admin, salesman, Demo, and Master-in-Demo", async function () {
  authAs(TENANT_ADMIN);
  assert.equal((await postBalance()).status, 403);
  authAs(SALESMAN);
  assert.equal((await postBalance()).status, 403);
  authAs(DEMO);
  assert.equal((await postBalance()).status, 403);
  authAs(MASTER_DEMO);
  assert.equal((await postBalance()).status, 403);
  authAs(MASTER, "1");
  assert.equal((await postBalance()).status, 403);
});

test("tenant admin, salesman, Demo user, and Master+demo-mode get 403; Master gets 200", async function () {
  authAs(TENANT_ADMIN);
  assert.equal((await getSummary()).status, 403);
  authAs(SALESMAN);
  assert.equal((await getSummary()).status, 403);
  authAs(DEMO);
  assert.equal((await getSummary()).status, 403);
  authAs(MASTER_DEMO);
  assert.equal((await getSummary()).status, 403);
  authAs(MASTER, "1");
  assert.equal((await getSummary()).status, 403);

  authAs(MASTER, "0");
  const ok = await getSummary();
  assert.equal(ok.status, 200);
  assert.equal(typeof (ok.body as { balanceCents?: unknown }).balanceCents, "number");
  assert.ok((ok.body as { openInvoices?: { count?: unknown } }).openInvoices);

  const posted = await postBalance();
  assert.equal(posted.status, 200);
});

function throwSql(err: unknown): ArSql {
  const fn = async function () {
    throw err;
  };
  return Object.assign(fn, {
    transaction: async function () {
      throw err;
    },
  }) as unknown as ArSql;
}

const UNKNOWN_ID = "22222222-2222-2222-2222-222222222222";
const VALID_ID = "11111111-1111-1111-1111-111111111111";

function assertGeneric500(res: { status: number; body: unknown }) {
  assert.equal(res.status, 500);
  assert.deepEqual(res.body, { error: "Request failed" });
  const raw = JSON.stringify(res.body).toLowerCase();
  assert.equal(raw.indexOf("secret"), -1);
  assert.equal(raw.indexOf("boom"), -1);
  assert.equal(raw.indexOf("stack"), -1);
}

async function postSend(id: string, init?: RequestInit) {
  const send = await import("./invoices/[id]/send/route");
  return readHandlerResponse(
    await send.POST(
      routeRequest("/api/admin/ar/invoices/" + id + "/send", "", {
        method: "POST",
        headers: { "content-type": "application/json" },
        ...(init || {}),
      }),
      { params: { id: id } }
    )
  );
}

async function getPdf(id: string) {
  const pdf = await import("./invoices/[id]/pdf/route");
  return readHandlerResponse(
    await pdf.GET(routeRequest("/api/admin/ar/invoices/" + id + "/pdf"), { params: { id: id } })
  );
}

async function postRun(init?: RequestInit) {
  const run = await import("./run/route");
  return readHandlerResponse(
    await run.POST(
      routeRequest("/api/admin/ar/run", "", {
        method: "POST",
        headers: { "content-type": "application/json" },
        ...(init || {}),
      })
    )
  );
}

test("B2 send: malformed id is 404 Not found", async function () {
  authAs(MASTER, "0");
  const res = await postSend("not-a-uuid");
  assert.equal(res.status, 404);
  assert.deepEqual(res.body, { error: "Not found" });
});

test("B2 send: unknown invoice id is 404", async function () {
  authAs(MASTER, "0");
  const res = await postSend(UNKNOWN_ID);
  assert.equal(res.status, 404);
  assert.equal(String((res.body as { error?: unknown }).error).toLowerCase().indexOf("not found") >= 0, true);
});

test("B2 send: missing recipient is 400 validation", async function () {
  authAs(MASTER, "0");
  const invoice = await createManualInvoice(
    {
      tenantId: VALID_ID,
      customerName: "QA B2",
      externalInvNo: "QA-B2-SEND",
      amountCents: 5000,
      invoiceDate: "2026-10-18",
    },
    { userId: "user-master", username: "master" }
  );
  const res = await postSend(invoice.id);
  assert.equal(res.status, 400);
  assert.equal((res.body as { error?: unknown }).error, "Recipient email is required");
});

test("B2 send: unexpected error is generic 500 with no leaked message", async function () {
  authAs(MASTER, "0");
  setMcubedArSqlForTests(throwSql(new Error("secret db boom")));
  assertGeneric500(await postSend(VALID_ID));
});

test("B2 pdf: malformed id is 404 Not found", async function () {
  authAs(MASTER, "0");
  const res = await getPdf("not-a-uuid");
  assert.equal(res.status, 404);
  assert.deepEqual(res.body, { error: "Not found" });
});

test("B2 pdf: unknown invoice id is 404", async function () {
  authAs(MASTER, "0");
  const res = await getPdf(UNKNOWN_ID);
  assert.equal(res.status, 404);
  assert.equal(String((res.body as { error?: unknown }).error).toLowerCase().indexOf("not found") >= 0, true);
});

test("B2 pdf: validation ArHttpError is 400, not 500", async function () {
  authAs(MASTER, "0");
  setMcubedArSqlForTests(throwSql(new ArHttpError(400, "amountCents must be a positive integer")));
  const res = await getPdf(VALID_ID);
  assert.equal(res.status, 400);
  assert.deepEqual(res.body, { error: "amountCents must be a positive integer" });
});

test("B2 pdf: unexpected error is generic 500 with no leaked message", async function () {
  authAs(MASTER, "0");
  setMcubedArSqlForTests(throwSql(new Error("secret db boom")));
  assertGeneric500(await getPdf(VALID_ID));
});

test("B2 run: malformed uuid from Postgres is 404 Not found", async function () {
  authAs(MASTER, "0");
  setMcubedArSqlForTests(
    throwSql({ code: "22P02", message: "invalid input syntax for type uuid: secret" })
  );
  const res = await postRun();
  assert.equal(res.status, 404);
  assert.deepEqual(res.body, { error: "Not found" });
  assert.equal(JSON.stringify(res.body).indexOf("secret"), -1);
});

test("B2 run: unknown resource is 404", async function () {
  authAs(MASTER, "0");
  setMcubedArSqlForTests(throwSql(new ArHttpError(404, "Not found")));
  const res = await postRun();
  assert.equal(res.status, 404);
  assert.deepEqual(res.body, { error: "Not found" });
});

test("B2 run: validation ArHttpError is 400, not 500", async function () {
  authAs(MASTER, "0");
  setMcubedArSqlForTests(throwSql(new ArHttpError(400, "tenantId is invalid")));
  const res = await postRun();
  assert.equal(res.status, 400);
  assert.deepEqual(res.body, { error: "tenantId is invalid" });
});

test("B2 run: unexpected error is generic 500 with no leaked message", async function () {
  authAs(MASTER, "0");
  setMcubedArSqlForTests(throwSql(new Error("secret db boom")));
  assertGeneric500(await postRun());
});

test("list routes return contract shapes for Master", async function () {
  authAs(MASTER, "0");
  const ledger = await import("./ledger/route");
  const payables = await import("./payables/route");
  const invoices = await import("./invoices/route");
  const templates = await import("./templates/route");
  const tenants = await import("./tenants/route");
  const audit = await import("./balance/audit/route");
  const reads = [
    await readHandlerResponse(await ledger.GET(routeRequest("/api/admin/ar/ledger"))),
    await readHandlerResponse(await payables.GET()),
    await readHandlerResponse(await invoices.GET(routeRequest("/api/admin/ar/invoices"))),
    await readHandlerResponse(await templates.GET()),
    await readHandlerResponse(await tenants.GET()),
    await readHandlerResponse(await audit.GET()),
  ];
  for (let i = 0; i < reads.length; i++) {
    assert.equal(reads[i].status, 200, "route " + i + " status");
    assert.ok(reads[i].body && typeof reads[i].body === "object");
  }
  const templatesBody = reads[3].body as { sendAllowlist?: unknown };
  assert.ok(Array.isArray(templatesBody.sendAllowlist));
  assert.ok((templatesBody.sendAllowlist as string[]).length >= 1);
});
