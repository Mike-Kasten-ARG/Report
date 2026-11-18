import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { setSessionAuthForTests } from "../../../lib/auth/sessionTenant";
import { hashSendToMeEmail } from "../../../lib/askSendToMe/hash";
import { ASK_SEND_SELECT_TENANT_HINT } from "../../../lib/askSendToMe/types";
import type { TenantScope } from "../../../lib/tenant-scope";

const USER_ID = "11111111-1111-1111-1111-111111111111";
const TENANT_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const SAMPLE_EMAIL = "pat@example.com";

const CPG = { id: TENANT_ID, tag: "cpg", name: "CPG" };

function biScope(): TenantScope {
  return {
    mode: "single",
    tenants: [CPG],
    tenantIds: [CPG.id],
    tenantTags: ["cpg"],
    salesmanByTenant: { cpg: null },
    demo: false,
    cacheKey: "cpg",
    primary: CPG,
  };
}

function matchingHistory(extra?: Record<string, unknown>[]) {
  return [
    { role: "user", content: "YTD sales", tenantId: "cpg", salesman: "all" },
    { role: "assistant", content: "YTD total $10", tenantId: "cpg", salesman: "all" },
  ].concat(extra || []);
}

let sessionUser: Record<string, unknown> = {
  userId: USER_ID,
  username: "pat",
  isMaster: false,
  forceDemo: false,
  demoMode: false,
  allowedTabs: ["ask-mike"],
  allowedProducts: ["bi", "crm", "collections"],
};

let userRow: Record<string, unknown> | null = {
  id: USER_ID,
  username: "pat",
  is_master: false,
  force_demo: false,
  active: true,
  email: SAMPLE_EMAIL,
};

let gateOk = true;
let gateStatus = 401;
let gateError = "Unauthorized";
let windowCount = 0;
let dayCount = 0;
let storeShouldThrow = false;
const logs: Record<string, unknown>[] = [];
const mailCalls: Record<string, unknown>[] = [];
const auditCalls: Record<string, unknown>[] = [];
let mailerOn = true;
let mailShouldFail = false;
let auditShouldThrow = false;
let crmAllowed = true;

const tenant = {
  userId: USER_ID,
  username: "pat",
  isMaster: false,
  forceDemo: false,
  tenantId: TENANT_ID,
  tenantCompanyTag: "cpg",
  tenantName: "CPG",
  allowedTenantIds: [TENANT_ID],
  allowedTabs: ["ask-mike"],
  allowedProducts: ["bi", "crm", "collections"],
  userType: "tenant_admin",
  slsmanCodes: [],
  salesmanScope: { mode: "unrestricted" as const, assignedCodes: [] as string[] },
  hasGlAccess: true,
};

mock.module(new URL("../../../lib/tenant-scope.ts", import.meta.url).href, {
  namedExports: {
    requireApiTenantScope: async function () {
      if (!gateOk) {
        const { NextResponse } = await import("next/server");
        return { ok: false, response: NextResponse.json({ error: gateError }, { status: gateStatus }) };
      }
      return { ok: true, scope: biScope(), tenant: tenant, productExclusions: [] };
    },
    querySalesmanScope: function () {
      return tenant.salesmanScope;
    },
  },
});

mock.module(new URL("../../../lib/auth/users.ts", import.meta.url).href, {
  namedExports: {
    findUserById: async function () {
      if (!userRow) return null;
      return {
        id: String(userRow.id),
        username: String(userRow.username),
        password_hash: "x",
        is_master: !!userRow.is_master,
        force_demo: !!userRow.force_demo,
        active: true,
        email: userRow.email == null ? null : String(userRow.email),
      };
    },
  },
});

mock.module(new URL("../../../lib/askSendToMe/store.ts", import.meta.url).href, {
  namedExports: {
    reserveAskSendSlot: async function (input: Record<string, unknown>) {
      if (storeShouldThrow) {
        throw new Error("TODO(backend): permission denied for relation ask_mike_send_log");
      }
      if (windowCount >= 5 || dayCount >= 30) {
        return { ok: false, reason: "rate_limited" };
      }
      const row = {
        id: "log-1",
        userId: input.userId,
        tenantId: input.tenantId,
        surface: input.surface,
        scopeKey: input.scopeKey,
        turnCount: input.turnCount,
        toEmailHash: input.toEmailHash,
        resendId: null,
        status: "reserved",
      };
      logs.push(row);
      return { ok: true, id: "log-1" };
    },
    finalizeAskSendLog: async function (opts: { id: string; status: "sent" | "failed"; resendId?: string | null }) {
      if (storeShouldThrow) {
        throw new Error("duplicate key value violates unique constraint");
      }
      const row = logs.find(function (item) {
        return item.id === opts.id;
      });
      if (row) {
        row.status = opts.status;
        row.resendId = opts.resendId || null;
      }
    },
    probeAskSendLogSchema: async function () {
      return true;
    },
  },
});

mock.module(new URL("../../../lib/briefing/mailer.ts", import.meta.url).href, {
  namedExports: {
    mailerConfigured: function () {
      return mailerOn;
    },
    sendBriefEmail: async function (opts: Record<string, unknown>) {
      mailCalls.push(opts);
      if (mailShouldFail) throw new Error("Resend request failed");
      return { id: "re_test_1" };
    },
  },
});

mock.module(new URL("../../../lib/audit/index.ts", import.meta.url).href, {
  namedExports: {
    AUDIT_ACTIONS: { ASK_SEND_TO_ME: "ask.send_to_me" },
    writeAuditEvent: async function (input: Record<string, unknown>) {
      if (auditShouldThrow) throw new Error("audit write failed: pat@example.com");
      auditCalls.push(input);
    },
  },
});

mock.module(new URL("../../../lib/ask/crmPipelineAnswer.ts", import.meta.url).href, {
  namedExports: {
    resolveAskCrmActor: async function () {
      return {
        identity: { userId: USER_ID, username: "pat", isMaster: false, forceDemo: false },
        crmScope: { role: crmAllowed ? "salesperson" : "none", salesmanKeys: ["CT"], customerNums: [] },
        productAllowed: crmAllowed,
        allowCrmTools: crmAllowed,
        denyReason: crmAllowed ? null : "CRM is not available for this login.",
      };
    },
  },
});

let POST: typeof import("./route").POST;

before(async function () {
  ({ POST } = await import("./route"));
});

afterEach(function () {
  setSessionAuthForTests(null);
  sessionUser = {
    userId: USER_ID,
    username: "pat",
    isMaster: false,
    forceDemo: false,
    demoMode: false,
    allowedTabs: ["ask-mike"],
    allowedProducts: ["bi", "crm", "collections"],
  };
  userRow = {
    id: USER_ID,
    username: "pat",
    is_master: false,
    force_demo: false,
    active: true,
    email: SAMPLE_EMAIL,
  };
  tenant.allowedProducts = ["bi", "crm", "collections"];
  tenant.forceDemo = false;
  tenant.isMaster = false;
  tenant.salesmanScope = { mode: "unrestricted", assignedCodes: [] };
  gateOk = true;
  gateStatus = 401;
  gateError = "Unauthorized";
  windowCount = 0;
  dayCount = 0;
  storeShouldThrow = false;
  logs.length = 0;
  mailCalls.length = 0;
  auditCalls.length = 0;
  mailerOn = true;
  mailShouldFail = false;
  auditShouldThrow = false;
  crmAllowed = true;
});

function authed() {
  setSessionAuthForTests(async function () {
    return { user: sessionUser };
  });
}

function req(body: unknown) {
  return new Request("http://local.test/api/ask/send-to-me?tenant=" + TENANT_ID, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("POST /api/ask/send-to-me is 401 without a session", async function () {
  setSessionAuthForTests(async function () {
    return { user: undefined };
  });
  const res = await POST(req({ surface: "bi", history: matchingHistory() }));
  assert.equal(res.status, 401);
  assert.equal(mailCalls.length, 0);
});

test("POST /api/ask/send-to-me is 400 when body has to, email, recipients, cc, or bcc", async function () {
  authed();
  const keys = ["to", "email", "recipients", "cc", "bcc"];
  for (let i = 0; i < keys.length; i++) {
    const body: Record<string, unknown> = { surface: "bi", history: matchingHistory() };
    body[keys[i]] = keys[i] === "recipients" ? ["other@example.com"] : "other@example.com";
    const res = await POST(req(body));
    assert.equal(res.status, 400, keys[i]);
    const data = await res.json();
    assert.equal(data.error, "Recipient cannot be supplied");
  }
  assert.equal(mailCalls.length, 0);
});

test("POST /api/ask/send-to-me is 403 for Demo Mode and force_demo", async function () {
  authed();
  sessionUser.forceDemo = true;
  userRow = Object.assign({}, userRow, { force_demo: true });
  const res = await POST(req({ surface: "bi", history: matchingHistory() }));
  assert.equal(res.status, 403);
  assert.equal(mailCalls.length, 0);
});

test("POST /api/ask/send-to-me is 409 when the session user has no email", async function () {
  authed();
  userRow = Object.assign({}, userRow, { email: null });
  const res = await POST(req({ surface: "bi", history: matchingHistory() }));
  assert.equal(res.status, 409);
  const data = await res.json();
  assert.match(String(data.error), /email/i);
  assert.equal(mailCalls.length, 0);
});

test("POST /api/ask/send-to-me is 429 on the 31st send in a day", async function () {
  authed();
  windowCount = 0;
  dayCount = 30;
  const res = await POST(req({ surface: "bi", history: matchingHistory() }));
  assert.equal(res.status, 429);
  assert.equal(mailCalls.length, 0);
  assert.equal(logs.length, 0);
  const data = await res.json();
  assert.equal(data.error, "Too many emails. Try again later.");
});

test("POST /api/ask/send-to-me is 429 on the sixth send in 10 minutes", async function () {
  authed();
  windowCount = 5;
  dayCount = 5;
  const res = await POST(req({ surface: "bi", history: matchingHistory() }));
  assert.equal(res.status, 429);
  assert.equal(mailCalls.length, 0);
  assert.equal(logs.length, 0);
  const data = await res.json();
  assert.equal(data.error, "Too many emails. Try again later.");
});

test("POST /api/ask/send-to-me drops cross-tenant, scopeKey, and rep-mismatch turns", async function () {
  authed();
  const res = await POST(
    req({
      surface: "bi",
      history: matchingHistory([
        { role: "assistant", content: "SUP leak $99", tenantId: "sup", salesman: "all" },
        { role: "assistant", content: "rep leak", tenantId: "cpg", salesman: "CT" },
        { role: "assistant", content: "key leak", scopeKey: "tenants:sup|lock:|rep:" },
      ]),
    })
  );
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.maskedEmail, "p***@example.com");
  assert.ok(data.sentAt);
  assert.equal(JSON.stringify(data).indexOf(SAMPLE_EMAIL), -1);
  assert.equal(mailCalls.length, 1);
  const html = String(mailCalls[0].html || "");
  assert.equal(html.indexOf("SUP leak"), -1);
  assert.equal(html.indexOf("rep leak"), -1);
  assert.equal(html.indexOf("key leak"), -1);
  assert.match(html, /YTD total \$10/);
});

test("POST /api/ask/send-to-me is 400 when every history turn is dropped", async function () {
  authed();
  const res = await POST(
    req({
      surface: "bi",
      history: [{ role: "assistant", content: "Mark Fields $2,146,770.07", tenantId: "sup", salesman: "all" }],
    })
  );
  assert.equal(res.status, 400);
  assert.equal(mailCalls.length, 0);
});

test("POST /api/ask/send-to-me escapes HTML and never includes tool output or SQL", async function () {
  authed();
  const res = await POST(
    req({
      surface: "bi",
      history: [
        { role: "user", content: "YTD", tenantId: "cpg", salesman: "all" },
        { role: "assistant", content: '<script>alert("x")</script>', tenantId: "cpg", salesman: "all" },
      ],
    })
  );
  assert.equal(res.status, 200);
  const html = String(mailCalls[0].html || "");
  assert.equal(html.indexOf("<script>"), -1);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /SELECT |system prompt|tool output/i);
});

test("POST /api/ask/send-to-me is 403 on CRM for a BI-only user", async function () {
  authed();
  sessionUser.allowedProducts = ["bi"];
  tenant.allowedProducts = ["bi"];
  crmAllowed = false;
  const res = await POST(req({ surface: "crm", history: matchingHistory() }));
  assert.equal(res.status, 403);
  assert.equal(mailCalls.length, 0);
});

test("POST /api/ask/send-to-me sends only to the session user and writes a hashed audit row", async function () {
  authed();
  const res = await POST(req({ surface: "bi", history: matchingHistory() }));
  assert.equal(res.status, 200);
  assert.deepEqual(mailCalls[0].to, [SAMPLE_EMAIL]);
  assert.match(String(mailCalls[0].subject), /Ask Mike conversation: BI · CPG/);
  assert.equal(logs[0].toEmailHash, hashSendToMeEmail(SAMPLE_EMAIL));
  assert.equal(logs[0].status, "sent");
  assert.equal(logs[0].resendId, "re_test_1");
  assert.equal(auditCalls.length, 1);
  assert.equal(auditCalls[0].action, "ask.send_to_me");
  assert.equal(auditCalls[0].summary, "Emailed Ask Mike conversation");
  const after = auditCalls[0].after as Record<string, unknown>;
  assert.equal(after.maskedEmail, "p***@example.com");
  assert.equal(JSON.stringify(auditCalls[0]).indexOf(SAMPLE_EMAIL), -1);
});

test("POST /api/ask/send-to-me is 415 unless Content-Type is application/json", async function () {
  authed();
  const missing = new Request("http://local.test/api/ask/send-to-me?tenant=" + TENANT_ID, {
    method: "POST",
    body: JSON.stringify({ surface: "bi", history: matchingHistory() }),
  });
  const missingRes = await POST(missing);
  assert.equal(missingRes.status, 415);
  const text = new Request("http://local.test/api/ask/send-to-me?tenant=" + TENANT_ID, {
    method: "POST",
    headers: { "content-type": "text/plain" },
    body: JSON.stringify({ surface: "bi", history: matchingHistory() }),
  });
  const textRes = await POST(text);
  assert.equal(textRes.status, 415);
  const charset = new Request("http://local.test/api/ask/send-to-me?tenant=" + TENANT_ID, {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify({ surface: "bi", history: matchingHistory() }),
  });
  const charsetRes = await POST(charset);
  assert.equal(charsetRes.status, 200);
  assert.equal(mailCalls.length, 1);
});

test("POST /api/ask/send-to-me rejects a cross-origin Origin header", async function () {
  authed();
  const cross = new Request("http://local.test/api/ask/send-to-me?tenant=" + TENANT_ID, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://evil.example" },
    body: JSON.stringify({ surface: "bi", history: matchingHistory() }),
  });
  const crossRes = await POST(cross);
  assert.equal(crossRes.status, 403);
  assert.equal(mailCalls.length, 0);
  const same = new Request("http://local.test/api/ask/send-to-me?tenant=" + TENANT_ID, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://local.test" },
    body: JSON.stringify({ surface: "bi", history: matchingHistory() }),
  });
  const sameRes = await POST(same);
  assert.equal(sameRes.status, 200);
  assert.equal(mailCalls.length, 1);
});

test("POST /api/ask/send-to-me returns generic Send failed on Resend or DB errors", async function () {
  authed();
  mailShouldFail = true;
  const resendRes = await POST(req({ surface: "bi", history: matchingHistory() }));
  assert.equal(resendRes.status, 500);
  const resendData = await resendRes.json();
  assert.equal(resendData.error, "Send failed");
  assert.equal(JSON.stringify(resendData).indexOf("Resend"), -1);
  assert.equal(logs[0].status, "failed");
  mailShouldFail = false;
  logs.length = 0;
  mailCalls.length = 0;
  storeShouldThrow = true;
  const dbRes = await POST(req({ surface: "bi", history: matchingHistory() }));
  assert.equal(dbRes.status, 500);
  const dbData = await dbRes.json();
  assert.equal(dbData.error, "Send failed");
  assert.equal(JSON.stringify(dbData).indexOf("TODO(backend)"), -1);
  assert.equal(JSON.stringify(dbData).indexOf("permission denied"), -1);
  assert.equal(mailCalls.length, 0);
});

test("POST /api/ask/send-to-me stays 200 when the audit write fails after a successful send", async function () {
  authed();
  auditShouldThrow = true;
  const res = await POST(req({ surface: "bi", history: matchingHistory() }));
  const data = await res.json();
  assert.equal(res.status, 200);
  assert.equal(data.ok, true);
  assert.equal(mailCalls.length, 1);
  assert.equal(logs[0].status, "sent");
  assert.equal(auditCalls.length, 0);
  assert.equal(JSON.stringify(data).indexOf("audit write failed"), -1);
  assert.equal(JSON.stringify(data).indexOf(SAMPLE_EMAIL), -1);
});

function masterNoTenant() {
  sessionUser = {
    userId: USER_ID,
    username: "master",
    isMaster: true,
    forceDemo: false,
    demoMode: false,
    allowedTabs: ["ask-mike"],
    allowedProducts: ["bi", "crm", "collections"],
  };
  userRow = Object.assign({}, userRow, { is_master: true, force_demo: false });
  gateOk = false;
  gateStatus = 403;
  gateError = "Select a tenant";
  authed();
}

test("POST /api/ask/send-to-me no-tenant Master drops tenant-tagged history and 400s", async function () {
  masterNoTenant();
  const res = await POST(req({ surface: "bi", history: matchingHistory() }));
  assert.equal(res.status, 400);
  const data = await res.json();
  assert.equal(data.error, ASK_SEND_SELECT_TENANT_HINT);
  assert.equal(mailCalls.length, 0);
});

test("POST /api/ask/send-to-me no-tenant Master never puts tenant-tagged turns in mailer html or text", async function () {
  masterNoTenant();
  const emptyKey = "tenants:|lock:|rep:";
  const secrets = [
    "CPG SECRET ALPHA",
    "SUP SECRET BETA",
    "BF SECRET GAMMA",
    "UNTAGGED SECRET DELTA",
  ];
  const res = await POST(
    req({
      surface: "bi",
      history: [
        { role: "user", content: "CPG Q", tenantId: "cpg", salesman: "all" },
        { role: "assistant", content: secrets[0], tenantId: "cpg", salesman: "all" },
        { role: "user", content: "SUP Q", tenantId: "sup", salesman: "all" },
        { role: "assistant", content: secrets[1], tenantId: "sup", salesman: "all" },
        { role: "assistant", content: secrets[2], tenantId: "bf", salesman: "all" },
        { role: "assistant", content: "", tenantId: "cpg", salesman: "all" },
        { role: "assistant", content: secrets[3] },
        { role: "user", content: "hello", scopeKey: emptyKey },
        { role: "assistant", content: "safe empty-scope omega", scopeKey: emptyKey },
      ],
    })
  );
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.kept, 2);
  assert.equal(data.dropped, 7);
  assert.equal(mailCalls.length, 1);
  const html = String(mailCalls[0].html || "");
  const text = String(mailCalls[0].text || "");
  assert.ok(html.length > 0);
  assert.ok(text.length > 0);
  for (let i = 0; i < secrets.length; i++) {
    assert.equal(html.indexOf(secrets[i]), -1, "html " + secrets[i]);
    assert.equal(text.indexOf(secrets[i]), -1, "text " + secrets[i]);
  }
  assert.equal(html.indexOf("CPG Q"), -1);
  assert.equal(text.indexOf("CPG Q"), -1);
  assert.match(html, /safe empty-scope omega/);
  assert.match(text, /safe empty-scope omega/);
  assert.equal((text.match(/^Mike:/gm) || []).length, 1, "empty tenant-tagged turn must not add a Mike block");
  assert.equal((text.match(/^You:/gm) || []).length, 1);
});

test("POST /api/ask/send-to-me no-tenant Master sends only empty-scope matching turns", async function () {
  masterNoTenant();
  const emptyKey = "tenants:|lock:|rep:";
  const res = await POST(
    req({
      surface: "bi",
      history: [
        { role: "assistant", content: "CPG leak $99", tenantId: "cpg", salesman: "all" },
        { role: "assistant", content: "untagged leak" },
        { role: "user", content: "hello", scopeKey: emptyKey },
        { role: "assistant", content: "safe empty-scope", scopeKey: emptyKey },
      ],
    })
  );
  assert.equal(res.status, 200);
  assert.equal(mailCalls.length, 1);
  const html = String(mailCalls[0].html || "");
  assert.equal(html.indexOf("CPG leak"), -1);
  assert.equal(html.indexOf("untagged leak"), -1);
  assert.match(html, /safe empty-scope/);
  assert.deepEqual(mailCalls[0].to, [SAMPLE_EMAIL]);
});

test("POST /api/ask/send-to-me no-tenant non-Master is 403", async function () {
  sessionUser = {
    userId: USER_ID,
    username: "pat",
    isMaster: false,
    forceDemo: false,
    demoMode: false,
    allowedTabs: ["ask-mike"],
    allowedProducts: ["bi"],
  };
  gateOk = false;
  gateStatus = 403;
  gateError = "Select a tenant";
  authed();
  const res = await POST(req({ surface: "bi", history: matchingHistory() }));
  assert.equal(res.status, 403);
  const data = await res.json();
  assert.equal(data.error, "Select a tenant");
  assert.equal(mailCalls.length, 0);
});

test("POST /api/ask/send-to-me no-tenant Master Demo is 403", async function () {
  masterNoTenant();
  sessionUser.forceDemo = true;
  userRow = Object.assign({}, userRow, { force_demo: true });
  const res = await POST(req({ surface: "bi", history: matchingHistory() }));
  assert.equal(res.status, 403);
  assert.equal(mailCalls.length, 0);
});

test("POST /api/ask/send-to-me no-tenant Master still 400s recipient override", async function () {
  masterNoTenant();
  const res = await POST(
    req({
      surface: "bi",
      history: matchingHistory(),
      to: "other@example.com",
    })
  );
  assert.equal(res.status, 400);
  const data = await res.json();
  assert.equal(data.error, "Recipient cannot be supplied");
  assert.equal(mailCalls.length, 0);
});
