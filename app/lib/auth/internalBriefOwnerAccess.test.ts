/**
 * M1: owner actor requires active user + tenant membership, then the same
 * salesman scope snapshot as interactive sign-in (resolveSessionSalesmanScope).
 */
import assert from "node:assert/strict";
import { after, before, mock, test } from "node:test";
import { parseYearMonth } from "../parseYearMonth";
import { resetRequestSalesmanScopeForTests } from "./salesmanRequestScope";
import type { SqlCall } from "./salesmanScopeRouteHarness";

const TENANT_ID = "11111111-1111-1111-1111-111111111111";
const SCHEDULE_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const REPORT_ID = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const PROMPT_ID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const USER_ID = "user-salesman-ct-h";
const OWNER_EMAIL = "mike@nipseytech.com";

const sqlCalls: SqlCall[] = [];
const box: {
  user: {
    id: string;
    username: string;
    password_hash: string;
    is_master: boolean;
    force_demo: boolean;
    active: boolean;
  } | null;
  tenant: {
    id: string;
    name: string;
    slug: string | null;
    company_tag: string;
    active: boolean;
  } | null;
  scopeRow: {
    user_id: string;
    tenant_id: string;
    user_type: "tenant_admin" | "salesman";
    slsman_codes: string[];
  } | null;
} = {
  user: null,
  tenant: null,
  scopeRow: null,
};

function denySql(strings: TemplateStringsArray | string, ...values: unknown[]) {
  const parts = typeof strings === "string" ? [strings] : Array.from(strings);
  sqlCalls.push({ strings: parts, values: values });
  return Promise.resolve([]);
}
(denySql as { transaction?: (fn: (inner: typeof denySql) => unknown) => Promise<unknown> }).transaction = function (fn) {
  return Promise.resolve(fn(denySql));
};

function scopeSql(strings: TemplateStringsArray) {
  const query = String.raw({ raw: strings });
  if (query.indexOf("LIMIT 0") >= 0) return [];
  if (query.indexOf("FROM public.user_salesman_scope") >= 0) {
    return box.scopeRow ? [box.scopeRow] : [];
  }
  throw new Error("unexpected salesman-scope query " + query);
}

mock.module(new URL("./users.ts", import.meta.url).href, {
  namedExports: {
    findUserById: async function () {
      return box.user;
    },
    userCanActivateTenant: async function () {
      return box.tenant;
    },
  },
});

mock.module(new URL("../../../auth.ts", import.meta.url).href, {
  namedExports: {
    auth: async function () {
      return null;
    },
    handlers: {},
    signIn: async function () {},
    signOut: async function () {},
  },
});

mock.module(new URL("../db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      return denySql;
    },
    parseYearMonth: parseYearMonth,
  },
});

process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://owner-access-test";
process.env.OPENAI_API_KEY = process.env.OPENAI_API_KEY || "test-owner-access";
process.env.RESEND_API_KEY = process.env.RESEND_API_KEY || "test-resend";
process.env.RESEND_FROM = process.env.RESEND_FROM || "Ask Mike <mike@nipseytech.com>";

const resendCalls: unknown[] = [];
const originalFetch = globalThis.fetch;
globalThis.fetch = async function (input: RequestInfo | URL, init?: RequestInit) {
  const url = String(input && typeof input === "object" && "url" in input ? (input as Request).url : input);
  if (/api\.resend\.com/i.test(url)) {
    resendCalls.push(JSON.parse(String((init && init.body) || "{}")));
    return new Response(JSON.stringify({ id: "should-not-send" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }
  if (typeof originalFetch === "function") return originalFetch(input as any, init);
  throw new Error("fetch not available for " + url);
};

let internalBriefActorForOwner: typeof import("./sessionTenant").internalBriefActorForOwner;
let OWNER_LACKS_ACCESS: typeof import("./sessionTenant").OWNER_LACKS_ACCESS;
let sendAskScheduleMail: typeof import("../askSchedules/sendMail").sendAskScheduleMail;
let sendSavedReportMail: typeof import("../reports/sendMail").sendSavedReportMail;
let emptyDoc: typeof import("../reports/normalize").emptyDoc;
let resolveSessionSalesmanScope: typeof import("./userSalesmanScope").resolveSessionSalesmanScope;
let setUserSalesmanScopeSqlForTests: typeof import("./userSalesmanScope").setUserSalesmanScopeSqlForTests;
let resetUserSalesmanScopeEnsureForTests: typeof import("./userSalesmanScope").resetUserSalesmanScopeEnsureForTests;

before(async function () {
  const sessionTenant = await import("./sessionTenant");
  internalBriefActorForOwner = sessionTenant.internalBriefActorForOwner;
  OWNER_LACKS_ACCESS = sessionTenant.OWNER_LACKS_ACCESS;
  sendAskScheduleMail = (await import("../askSchedules/sendMail")).sendAskScheduleMail;
  sendSavedReportMail = (await import("../reports/sendMail")).sendSavedReportMail;
  emptyDoc = (await import("../reports/normalize")).emptyDoc;
  const scopeMod = await import("./userSalesmanScope");
  resolveSessionSalesmanScope = scopeMod.resolveSessionSalesmanScope;
  setUserSalesmanScopeSqlForTests = scopeMod.setUserSalesmanScopeSqlForTests;
  resetUserSalesmanScopeEnsureForTests = scopeMod.resetUserSalesmanScopeEnsureForTests;
  setUserSalesmanScopeSqlForTests(scopeSql as never);
});

after(function () {
  globalThis.fetch = originalFetch;
  if (setUserSalesmanScopeSqlForTests) setUserSalesmanScopeSqlForTests(null);
});

function resetBox() {
  box.user = {
    id: USER_ID,
    username: "chris",
    password_hash: "x",
    is_master: false,
    force_demo: false,
    active: true,
  };
  box.tenant = {
    id: TENANT_ID,
    name: "Y&B",
    slug: "yb",
    company_tag: "yb",
    active: true,
  };
  box.scopeRow = {
    user_id: USER_ID,
    tenant_id: TENANT_ID,
    user_type: "salesman",
    slsman_codes: ["CT", "H"],
  };
  sqlCalls.length = 0;
  resendCalls.length = 0;
  resetRequestSalesmanScopeForTests();
  if (resetUserSalesmanScopeEnsureForTests) resetUserSalesmanScopeEnsureForTests();
}

function sampleJob() {
  return {
    id: SCHEDULE_ID,
    tenantId: TENANT_ID,
    userId: USER_ID,
    savedPromptId: PROMPT_ID,
    promptName: "Invoice KPIs",
    prompt: "What is YTD GP% on invoices?",
    mode: "normal" as const,
    cadence: "weekdays" as const,
    sendTime: "07:00",
    timezone: "America/New_York",
    enabled: true,
    ownerEmail: OWNER_EMAIL,
    extraRecipients: [] as string[],
    recipients: [OWNER_EMAIL],
    lastSentAt: null,
    lastError: null,
    lastSentLocalDate: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    companyTag: "yb",
  };
}

function sampleReportSchedule() {
  return {
    recipients: [OWNER_EMAIL],
    daysOfWeek: [1, 2, 3, 4, 5],
    sendTime: "07:00",
    timezone: "America/New_York",
    enabled: true,
    attachPdf: true,
    attachCsv: false,
    lastSentAt: null,
    lastError: null,
    lastSentLocalDate: null,
  };
}

function sendLogOk(calls: SqlCall[]) {
  for (let c = calls.length - 1; c >= 0; c--) {
    const text = calls[c].strings.join("");
    if (text.indexOf("send_log") < 0 || !/INSERT/i.test(text)) continue;
    return { ok: calls[c].values[5], error: calls[c].values[6] };
  }
  return null;
}

async function interactiveSignInScope() {
  return resolveSessionSalesmanScope({
    userId: USER_ID,
    tenantId: TENANT_ID,
    isMaster: !!(box.user && box.user.is_master),
    forceDemo: !!(box.user && box.user.force_demo),
    username: (box.user && box.user.username) || "",
  });
}

async function assertNoSend(error: string) {
  const sent = await sendAskScheduleMail({
    request: new Request("http://cron.local/api/cron/ask-schedules"),
    job: sampleJob(),
    force: true,
    isTest: false,
  });
  assert.equal(sent.sent, false);
  assert.equal((sent as { error?: string }).error, error);
  assert.equal(resendCalls.length, 0);
  const log = sendLogOk(sqlCalls);
  assert.ok(log, "expected a send log insert");
  assert.equal(log && log.ok, false);
  assert.equal(log && log.error, error);

  sqlCalls.length = 0;
  resendCalls.length = 0;
  const report = await sendSavedReportMail({
    request: new Request("http://cron.local/api/cron/report-schedules"),
    tenantId: TENANT_ID,
    companyTag: "yb",
    reportId: REPORT_ID,
    name: "Weekly",
    doc: emptyDoc(),
    schedule: sampleReportSchedule(),
    createdBy: USER_ID,
    force: true,
    isTest: false,
  });
  assert.equal(report.sent, false);
  assert.equal((report as { error?: string }).error, error);
  assert.equal(resendCalls.length, 0);
}

test("deactivated owner skips Ask/report send and logs ok:false", async function () {
  resetBox();
  box.user = Object.assign({}, box.user, { active: false });
  const owner = await internalBriefActorForOwner({ userId: USER_ID, tenantId: TENANT_ID });
  assert.deepEqual(owner, { ok: false, error: OWNER_LACKS_ACCESS });
  await assertNoSend(OWNER_LACKS_ACCESS);
});

test("removed member skips Ask/report send and logs ok:false", async function () {
  resetBox();
  box.tenant = null;
  const owner = await internalBriefActorForOwner({ userId: USER_ID, tenantId: TENANT_ID });
  assert.deepEqual(owner, { ok: false, error: OWNER_LACKS_ACCESS });
  await assertNoSend(OWNER_LACKS_ACCESS);
});

test("no scope row + active member: owner actor scope === interactive sign-in scope for that user and tenant", async function () {
  resetBox();
  box.scopeRow = null;
  const interactive = await interactiveSignInScope();
  const owner = await internalBriefActorForOwner({ userId: USER_ID, tenantId: TENANT_ID });
  assert.equal(owner.ok, true);
  if (!owner.ok) return;
  assert.deepEqual(
    { userType: owner.actor.userType, slsmanCodes: owner.actor.slsmanCodes },
    interactive
  );
  assert.deepEqual(interactive, { userType: "tenant_admin", slsmanCodes: [] });
});

test("restricted salesman row still scopes to that salesman's codes", async function () {
  resetBox();
  const interactive = await interactiveSignInScope();
  const owner = await internalBriefActorForOwner({ userId: USER_ID, tenantId: TENANT_ID });
  assert.equal(owner.ok, true);
  if (!owner.ok) return;
  assert.deepEqual(
    { userType: owner.actor.userType, slsmanCodes: owner.actor.slsmanCodes },
    interactive
  );
  assert.equal(owner.actor.userType, "salesman");
  assert.deepEqual(owner.actor.slsmanCodes, ["CT", "H"]);
});

test("mixed tenant_admin + salesman: owner actor matches interactive sign-in per tenant", async function () {
  const adminTenant = TENANT_ID;
  const salesTenant = "22222222-2222-2222-2222-222222222222";
  resetBox();
  box.scopeRow = null;
  box.tenant = Object.assign({}, box.tenant, { id: adminTenant, company_tag: "yb" });
  const interactiveAdmin = await resolveSessionSalesmanScope({
    userId: USER_ID,
    tenantId: adminTenant,
    isMaster: false,
    forceDemo: false,
    username: "chris",
  });
  const ownerAdmin = await internalBriefActorForOwner({ userId: USER_ID, tenantId: adminTenant });
  assert.equal(ownerAdmin.ok, true);
  if (!ownerAdmin.ok) return;
  assert.deepEqual(
    { userType: ownerAdmin.actor.userType, slsmanCodes: ownerAdmin.actor.slsmanCodes },
    interactiveAdmin
  );
  assert.equal(interactiveAdmin.userType, "tenant_admin");
  assert.deepEqual(interactiveAdmin.slsmanCodes, []);

  box.tenant = Object.assign({}, box.tenant, { id: salesTenant, company_tag: "acme", name: "Acme" });
  box.scopeRow = {
    user_id: USER_ID,
    tenant_id: salesTenant,
    user_type: "salesman",
    slsman_codes: ["CT", "H"],
  };
  const interactiveSales = await resolveSessionSalesmanScope({
    userId: USER_ID,
    tenantId: salesTenant,
    isMaster: false,
    forceDemo: false,
    username: "chris",
  });
  const ownerSales = await internalBriefActorForOwner({ userId: USER_ID, tenantId: salesTenant });
  assert.equal(ownerSales.ok, true);
  if (!ownerSales.ok) return;
  assert.deepEqual(
    { userType: ownerSales.actor.userType, slsmanCodes: ownerSales.actor.slsmanCodes },
    interactiveSales
  );
  assert.equal(ownerSales.actor.userType, "salesman");
  assert.deepEqual(ownerSales.actor.slsmanCodes, ["CT", "H"]);
});
