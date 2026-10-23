import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { setSessionAuthForTests } from "../../../lib/auth/sessionTenant";
import { hashSendToMeEmail } from "../../../lib/askSendToMe/hash";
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
const logs: Record<string, unknown>[] = [];
const mailCalls: Record<string, unknown>[] = [];
const auditCalls: Record<string, unknown>[] = [];
let mailerOn = true;
let mailShouldFail = false;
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
    countAskSendLogSince: async function (_userId: string, since: Date) {
      const age = Date.now() - since.getTime();
      if (age <= 10 * 60 * 1000 + 1000) return windowCount;
      return dayCount;
    },
    insertAskSendLog: async function (row: Record<string, unknown>) {
      logs.push(row);
      return "log-1";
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
  logs.length = 0;
  mailCalls.length = 0;
  auditCalls.length = 0;
  mailerOn = true;
  mailShouldFail = false;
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
  assert.equal(logs[0].status, "rate_limited");
});

test("POST /api/ask/send-to-me is 429 on the sixth send in 10 minutes", async function () {
  authed();
  windowCount = 5;
  dayCount = 5;
  const res = await POST(req({ surface: "bi", history: matchingHistory() }));
  assert.equal(res.status, 429);
  assert.equal(mailCalls.length, 0);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].status, "rate_limited");
  assert.equal(logs[0].toEmailHash, hashSendToMeEmail(SAMPLE_EMAIL));
  assert.equal(JSON.stringify(logs[0]).indexOf(SAMPLE_EMAIL), -1);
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
