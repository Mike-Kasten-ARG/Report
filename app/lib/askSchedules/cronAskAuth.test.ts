/**
 * Ticket (b): scheduled Ask under cron must keep nested route-backed tools
 * internal (no silent 401) and return real figures for the schedule tenant
 * and owner's salesman scope.
 */
import assert from "node:assert/strict";
import { after, before, mock, test } from "node:test";
import { parseYearMonth } from "../parseYearMonth";
import {
  FOREIGN_SALESMAN,
  SALESMAN_NONE,
  anySqlValueHasCode,
  rowsForSql,
  salesmanCodesInSql,
  salesmanSessionUser,
  salesmanSqlBindings,
  uniqueCsv,
  type SqlCall,
} from "../auth/salesmanScopeRouteHarness";
import { resetRequestSalesmanScopeForTests } from "../auth/salesmanRequestScope";

const TENANT_ID = "11111111-1111-1111-1111-111111111111";
const OTHER_TENANT_ID = "22222222-2222-2222-2222-222222222222";
const SCHEDULE_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const PROMPT_ID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const OWNER_EMAIL = "mike@nipseytech.com";

const KPI_TOTALS = {
  invoice_count: 4,
  mdse_amt: 12500,
  active_customers: 2,
  total_gp: 2500,
  current_mdse: 12500,
  current_count: 4,
  prev_mdse: 10000,
  prev_count: 3,
  prior_period_mdse: 10000,
  prior_period_count: 3,
  max_inv_date: "2024-01-31",
};

const sqlCalls: SqlCall[] = [];
const sessionBox: { current: { user: ReturnType<typeof salesmanSessionUser> } | null } = { current: null };

function rowsForCronSql(sqlText: string) {
  if (/invoice_count/.test(sqlText) && /mdse_amt/.test(sqlText) && /nte_invoice_h/.test(sqlText)) {
    return [KPI_TOTALS];
  }
  if (/TO_CHAR\(h\.inv_date/.test(sqlText) && /nte_invoice_h/.test(sqlText)) {
    return [{ month: "2024-01", revenue: 12500, invoices: 4 }];
  }
  if (/first_inv_date/.test(sqlText)) {
    return [{ first_inv_date: "2023-01-01" }];
  }
  if (/ask_mike_schedules/.test(sqlText) && /company_tag/.test(sqlText) && /LIMIT 1/.test(sqlText)) {
    return [
      {
        id: SCHEDULE_ID,
        tenant_id: OTHER_TENANT_ID,
        user_id: "user-salesman-ct-h",
        saved_prompt_id: PROMPT_ID,
        cadence: "weekdays",
        send_time: "07:00",
        tz_name: "America/New_York",
        enabled: true,
        owner_email: OWNER_EMAIL,
        extra_recipients: [],
        last_sent_at: null,
        last_sent_local_date: null,
        last_error: null,
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
        prompt_name: "Invoice KPIs",
        prompt: "What is YTD GP% on invoices?",
        mode: "normal",
        company_tag: "acme",
      },
    ];
  }
  if (/FROM public\.users/.test(sqlText) && /CAST\(id AS text\)/.test(sqlText)) {
    return [
      {
        id: "user-salesman-ct-h",
        username: "chris",
        password_hash: "x",
        is_master: false,
        force_demo: false,
        active: true,
      },
    ];
  }
  if (/FROM public\.tenants/.test(sqlText) && /active IS TRUE/.test(sqlText)) {
    return [
      {
        id: OTHER_TENANT_ID,
        name: "Acme",
        slug: "acme",
        company_tag: "acme",
        active: true,
      },
    ];
  }
  if (/FROM public\.memberships/.test(sqlText)) {
    return [
      {
        id: OTHER_TENANT_ID,
        name: "Acme",
        company_tag: "acme",
        active: true,
        role: "sales",
      },
    ];
  }
  if (/user_salesman_scope/.test(sqlText) && /LIMIT 0/.test(sqlText)) return [];
  if (/FROM public\.user_salesman_scope/.test(sqlText)) {
    return [
      {
        user_id: "user-salesman-ct-h",
        tenant_id: OTHER_TENANT_ID,
        user_type: "salesman",
        slsman_codes: ["CT", "H"],
      },
    ];
  }
  return rowsForSql(sqlText);
}

function cronSql(strings: TemplateStringsArray | string, ...values: unknown[]) {
  if (typeof strings === "string") {
    sqlCalls.push({ strings: [strings], values: values });
    return Promise.resolve(rowsForCronSql(strings));
  }
  const parts = Array.from(strings);
  sqlCalls.push({ strings: parts, values: values });
  return Promise.resolve(rowsForCronSql(parts.join("")));
}
(cronSql as { transaction?: (fn: (inner: typeof cronSql) => unknown) => Promise<unknown> }).transaction = function (fn) {
  return Promise.resolve(fn(cronSql));
};

mock.module(new URL("../../../auth.ts", import.meta.url).href, {
  namedExports: {
    auth: async function () {
      return sessionBox.current;
    },
    handlers: {},
    signIn: async function () {},
    signOut: async function () {},
  },
});

mock.module(new URL("../db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      return cronSql;
    },
    parseYearMonth: parseYearMonth,
  },
});

process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://cron-ask-auth-test";
process.env.OPENAI_API_KEY = process.env.OPENAI_API_KEY || "test-cron-ask-auth";
process.env.RESEND_API_KEY = process.env.RESEND_API_KEY || "test-resend";
process.env.RESEND_FROM = process.env.RESEND_FROM || "Ask Mike <mike@nipseytech.com>";

const resendCalls: unknown[] = [];
const originalFetch = globalThis.fetch;

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status: status, headers: { "content-type": "application/json" } });
}

globalThis.fetch = async function (input: RequestInfo | URL, init?: RequestInit) {
  const url = String(input && typeof input === "object" && "url" in input ? (input as Request).url : input);
  if (/openai|ai-gateway\.vercel\.sh/i.test(url)) {
    const body = JSON.parse(String((init && init.body) || "{}"));
    const msgs = Array.isArray(body.messages) ? body.messages : [];
    const hasTool = msgs.some(function (m: { role?: string }) {
      return m && m.role === "tool";
    });
    if (!hasTool) {
      return jsonResponse({
        choices: [
          {
            message: {
              content: "",
              tool_calls: [
                {
                  id: "call-kpis",
                  type: "function",
                  function: { name: "get_invoice_kpis", arguments: "{}" },
                },
              ],
            },
          },
        ],
      });
    }
    const toolMsg = msgs.filter(function (m: { role?: string }) {
      return m && m.role === "tool";
    }).pop();
    return jsonResponse({
      choices: [{ message: { content: "Invoice KPIs tool result: " + String((toolMsg && toolMsg.content) || "") } }],
    });
  }
  if (/api\.resend\.com/i.test(url)) {
    resendCalls.push(JSON.parse(String((init && init.body) || "{}")));
    return jsonResponse({ id: "email_test" });
  }
  if (typeof originalFetch === "function") {
    return originalFetch(input as any, init);
  }
  throw new Error("fetch not available for " + url);
};

let runAskTool: typeof import("../askTools").runAskTool;
let isAskToolAuthDenied: typeof import("../askTools").isAskToolAuthDenied;
let runAskQuestion: typeof import("../ask/run").runAskQuestion;
let sendAskScheduleMail: typeof import("./sendMail").sendAskScheduleMail;
let sendTestAskScheduleMail: typeof import("./sendMail").sendTestAskScheduleMail;
let internalBriefRequest: typeof import("../auth/sessionTenant").internalBriefRequest;
let internalBriefActorFromSession: typeof import("../auth/sessionTenant").internalBriefActorFromSession;
let nestedInternalBriefRequest: typeof import("../auth/sessionTenant").nestedInternalBriefRequest;
let setSessionAuthForTests: typeof import("../auth/sessionTenant").setSessionAuthForTests;
let requireApiTenant: typeof import("../auth/sessionTenant").requireApiTenant;
let resetUserSalesmanScopeEnsureForTests: typeof import("../auth/userSalesmanScope").resetUserSalesmanScopeEnsureForTests;
let setUserSalesmanScopeSqlForTests: typeof import("../auth/userSalesmanScope").setUserSalesmanScopeSqlForTests;

before(async function () {
  const askTools = await import("../askTools");
  runAskTool = askTools.runAskTool;
  isAskToolAuthDenied = askTools.isAskToolAuthDenied;
  const run = await import("../ask/run");
  runAskQuestion = run.runAskQuestion;
  const sendMail = await import("./sendMail");
  sendAskScheduleMail = sendMail.sendAskScheduleMail;
  sendTestAskScheduleMail = sendMail.sendTestAskScheduleMail;
  const sessionTenant = await import("../auth/sessionTenant");
  internalBriefRequest = sessionTenant.internalBriefRequest;
  internalBriefActorFromSession = sessionTenant.internalBriefActorFromSession;
  nestedInternalBriefRequest = sessionTenant.nestedInternalBriefRequest;
  setSessionAuthForTests = sessionTenant.setSessionAuthForTests;
  requireApiTenant = sessionTenant.requireApiTenant;
  const scopeMod = await import("../auth/userSalesmanScope");
  resetUserSalesmanScopeEnsureForTests = scopeMod.resetUserSalesmanScopeEnsureForTests;
  setUserSalesmanScopeSqlForTests = scopeMod.setUserSalesmanScopeSqlForTests;
  setUserSalesmanScopeSqlForTests(cronSql as never);
});

after(function () {
  globalThis.fetch = originalFetch;
  setSessionAuthForTests(null);
  if (setUserSalesmanScopeSqlForTests) setUserSalesmanScopeSqlForTests(null);
});

function begin() {
  sessionBox.current = null;
  setSessionAuthForTests(null);
  sqlCalls.length = 0;
  resendCalls.length = 0;
  resetRequestSalesmanScopeForTests();
  resetUserSalesmanScopeEnsureForTests();
}

function salesmanActor() {
  return internalBriefActorFromSession(salesmanSessionUser("salesman"));
}

function adminActor() {
  return internalBriefActorFromSession(salesmanSessionUser("tenant_admin"));
}

function cronRequest() {
  return new Request("http://cron.local/api/cron/ask-schedules");
}

function sampleJob(overrides?: Record<string, unknown>) {
  return Object.assign(
    {
      id: SCHEDULE_ID,
      tenantId: TENANT_ID,
      userId: "user-salesman-ct-h",
      savedPromptId: PROMPT_ID,
      promptName: "Invoice KPIs",
      prompt: "What is YTD GP% on invoices?",
      mode: "normal",
      cadence: "weekdays",
      sendTime: "07:00",
      timezone: "America/New_York",
      enabled: true,
      ownerEmail: OWNER_EMAIL,
      extraRecipients: [],
      recipients: [OWNER_EMAIL],
      lastSentAt: null,
      lastError: null,
      lastSentLocalDate: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      companyTag: "yb",
    },
    overrides || {}
  );
}

async function cronAskCtx(actor: ReturnType<typeof salesmanActor>, companyTag = "yb") {
  const request = internalBriefRequest(cronRequest(), "/api/ask", companyTag, actor);
  const scoped = await requireApiTenant(request);
  if (!scoped.ok) throw new Error("expected internal ask ctx to bind");
  return {
    request: request,
    companyTag: companyTag,
    tenantId: TENANT_ID,
    year: "2024",
    month: "1",
    salesman: "all",
    branch: "all",
    salesmanScope: scoped.salesmanScope,
  };
}

function assertSalesmanSqlCsv(calls: SqlCall[], expected: string, label: string) {
  const bindings = salesmanSqlBindings(calls);
  assert.ok(bindings.length > 0, label + " expected a salesman SQL binding, got none");
  const csvs = uniqueCsv(bindings);
  for (let i = 0; i < csvs.length; i++) {
    assert.equal(csvs[i], expected, label + " salesman SQL " + csvs.join("|") + " != " + expected);
  }
  assert.equal(anySqlValueHasCode(calls, FOREIGN_SALESMAN), false, label + " bound foreign " + FOREIGN_SALESMAN);
  assert.equal(salesmanCodesInSql(calls).indexOf(FOREIGN_SALESMAN) >= 0, false, label + " codes " + salesmanCodesInSql(calls).join(","));
}

function invoiceCompanyTags(calls: SqlCall[]) {
  const tags: string[] = [];
  function pushTag(value: unknown) {
    if (value === "acme" || value === "yb") tags.push(String(value));
  }
  for (let c = 0; c < calls.length; c++) {
    const text = calls[c].strings.join("");
    if (!/nte_invoice_h/.test(text)) continue;
    const values = calls[c].values;
    for (let i = 0; i < values.length; i++) {
      const value = values[i];
      pushTag(value);
      if (Array.isArray(value)) {
        for (let j = 0; j < value.length; j++) pushTag(value[j]);
      }
    }
  }
  return tags;
}

test("isAskToolAuthDenied matches 401/403 only", function () {
  assert.equal(isAskToolAuthDenied({ ok: true }), false);
  assert.equal(isAskToolAuthDenied({ ok: false, status: 401 }), true);
  assert.equal(isAskToolAuthDenied({ ok: false, status: 403 }), true);
  assert.equal(isAskToolAuthDenied({ ok: false, error: "Unauthorized" }), true);
  assert.equal(isAskToolAuthDenied({ ok: false, error: "Forbidden" }), true);
  assert.equal(isAskToolAuthDenied({ ok: false, error: "Request failed" }), false);
});

test("no-session cron get_invoice_kpis returns mocked SQL figures", async function () {
  begin();
  const ctx = await cronAskCtx(adminActor());
  sqlCalls.length = 0;
  const result = await runAskTool("get_invoice_kpis", ctx, {});
  assert.equal(result.ok, true, String(result.error || ""));
  assert.equal(result.status, undefined);
  assert.equal(result.data.totalRevenue, 12500);
  assert.equal(result.data.invoiceCount, 4);
  assert.equal(result.data.activeCustomers, 2);
  assert.equal(result.data.grossProfitPct, 20);
  assert.equal(result.data.avgInvoiceValue, 3125);
});

test("no-session cron scheduled Ask send includes get_invoice_kpis figures and sends mail", async function () {
  begin();
  const sent = await sendAskScheduleMail({
    request: cronRequest(),
    job: sampleJob(),
    force: true,
    isTest: false,
    salesmanActor: adminActor(),
  });
  assert.equal(sent.sent, true, String((sent as { error?: string }).error || JSON.stringify(sent)));
  assert.equal(resendCalls.length, 1);
  const mail = resendCalls[0] as { html?: string; text?: string; to?: string[] };
  assert.ok(String(mail.html || mail.text || "").indexOf("12500") >= 0, "email should include KPI merchandise $");
  assert.deepEqual(mail.to, [OWNER_EMAIL]);
});

test("restricted owner cron get_invoice_kpis SQL is only that owner's salesmen", async function () {
  begin();
  const ctx = await cronAskCtx(salesmanActor());
  sqlCalls.length = 0;
  const result = await runAskTool("get_invoice_kpis", ctx, {});
  assert.equal(result.ok, true, String(result.error || ""));
  assert.equal(result.data.totalRevenue, 12500);
  assertSalesmanSqlCsv(sqlCalls, "CT,H", "cron get_invoice_kpis restricted owner");
});

test("ask.local user request is never promoted to briefing.internal", function () {
  const userReq = new Request("http://local.test/api/ask");
  const nested = nestedInternalBriefRequest(userReq, "/api/kpis", "yb", salesmanActor());
  assert.equal(new URL(nested.url).hostname, "ask.local");
});

test("no-session ask.local runAskQuestion fails 401 and isAskToolAuthDenied", async function () {
  begin();
  const asked = await runAskQuestion({
    request: new Request("http://ask.local/api/ask"),
    companyTag: "yb",
    question: "What is YTD GP% on invoices?",
    tenantId: TENANT_ID,
  });
  assert.equal(asked.ok, false);
  if (asked.ok) return;
  assert.equal(asked.status, 401);
  assert.equal(isAskToolAuthDenied({ ok: false, status: asked.status, error: asked.error }), true);
});

test("Ask send-test uses the schedule tenant, not the session tenant", async function () {
  begin();
  sessionBox.current = {
    user: Object.assign({}, salesmanSessionUser("salesman"), {
      allowedTenantIds: [TENANT_ID, OTHER_TENANT_ID],
    }),
  };
  sqlCalls.length = 0;
  resendCalls.length = 0;
  const result = await sendTestAskScheduleMail({
    request: new Request("http://local.test/api/ask/schedules/" + SCHEDULE_ID + "/send-test"),
    scheduleId: SCHEDULE_ID,
    userId: "user-salesman-ct-h",
    ownerUsername: "chris",
    isMaster: false,
    allowedTenantIds: [TENANT_ID, OTHER_TENANT_ID],
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.result.sent, true, String((result.result as { error?: string }).error || JSON.stringify(result.result)));
  const tags = invoiceCompanyTags(sqlCalls);
  assert.ok(tags.indexOf("acme") >= 0, "expected schedule tenant acme in KPI SQL, got " + tags.join(","));
  assert.equal(tags.indexOf("yb") >= 0, false, "session tenant yb must not bind KPI SQL");
});

test("Ask send-test on a schedule in another tenant is 403", async function () {
  begin();
  const result = await sendTestAskScheduleMail({
    request: new Request("http://local.test/api/ask/schedules/" + SCHEDULE_ID + "/send-test"),
    scheduleId: SCHEDULE_ID,
    userId: "user-salesman-ct-h",
    ownerUsername: "chris",
    isMaster: false,
    allowedTenantIds: [TENANT_ID],
  });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.status, 403);
  assert.equal(result.error, "Forbidden");
  assert.equal(resendCalls.length, 0);
});
