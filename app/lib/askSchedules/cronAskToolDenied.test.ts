/**
 * Ticket (b): a route-backed Ask tool 401/403 fails the scheduled run
 * (asked.ok=false) so sendMail does not send and the log is ok:false.
 */
import assert from "node:assert/strict";
import { after, before, mock, test } from "node:test";
import { NextResponse } from "next/server";
import { parseYearMonth } from "../parseYearMonth";
import { salesmanSessionUser, type SqlCall } from "../auth/salesmanScopeRouteHarness";
import { resetRequestSalesmanScopeForTests } from "../auth/salesmanRequestScope";

const TENANT_ID = "11111111-1111-1111-1111-111111111111";
const SCHEDULE_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const PROMPT_ID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const OWNER_EMAIL = "mike@nipseytech.com";

const kpiAuth = { status: 401, error: "Unauthorized" };
const sqlCalls: SqlCall[] = [];
const sessionBox: { current: null } = { current: null };

function denySql(strings: TemplateStringsArray | string, ...values: unknown[]) {
  const parts = typeof strings === "string" ? [strings] : Array.from(strings);
  sqlCalls.push({ strings: parts, values: values });
  return Promise.resolve([]);
}
(denySql as { transaction?: (fn: (inner: typeof denySql) => unknown) => Promise<unknown> }).transaction = function (fn) {
  return Promise.resolve(fn(denySql));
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
      return denySql;
    },
    parseYearMonth: parseYearMonth,
  },
});

mock.module(new URL("../../api/kpis/route.ts", import.meta.url).href, {
  namedExports: {
    GET: async function () {
      return NextResponse.json({ error: kpiAuth.error }, { status: kpiAuth.status });
    },
  },
});

process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://cron-ask-denied-test";
process.env.OPENAI_API_KEY = process.env.OPENAI_API_KEY || "test-cron-ask-denied";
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
    return jsonResponse({
      choices: [{ message: { content: "should not be used after a 401/403 tool" } }],
    });
  }
  if (/api\.resend\.com/i.test(url)) {
    resendCalls.push(JSON.parse(String((init && init.body) || "{}")));
    return jsonResponse({ id: "email_should_not_send" });
  }
  if (typeof originalFetch === "function") {
    return originalFetch(input as any, init);
  }
  throw new Error("fetch not available for " + url);
};

let runAskQuestion: typeof import("../ask/run").runAskQuestion;
let sendAskScheduleMail: typeof import("./sendMail").sendAskScheduleMail;
let internalBriefActorFromSession: typeof import("../auth/sessionTenant").internalBriefActorFromSession;
let setSessionAuthForTests: typeof import("../auth/sessionTenant").setSessionAuthForTests;

before(async function () {
  const run = await import("../ask/run");
  runAskQuestion = run.runAskQuestion;
  const sendMail = await import("./sendMail");
  sendAskScheduleMail = sendMail.sendAskScheduleMail;
  const sessionTenant = await import("../auth/sessionTenant");
  internalBriefActorFromSession = sessionTenant.internalBriefActorFromSession;
  setSessionAuthForTests = sessionTenant.setSessionAuthForTests;
});

after(function () {
  globalThis.fetch = originalFetch;
  setSessionAuthForTests(null);
});

function begin() {
  sessionBox.current = null;
  setSessionAuthForTests(null);
  sqlCalls.length = 0;
  resendCalls.length = 0;
  resetRequestSalesmanScopeForTests();
}

function sampleJob() {
  return {
    id: SCHEDULE_ID,
    tenantId: TENANT_ID,
    userId: "user-tenant-admin",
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

function sendLogOkFlags(calls: SqlCall[]) {
  const flags: unknown[] = [];
  for (let c = 0; c < calls.length; c++) {
    const text = calls[c].strings.join("");
    if (text.indexOf("ask_mike_schedule_send_log") < 0) continue;
    if (!/INSERT/i.test(text)) continue;
    flags.push(calls[c].values[5]);
  }
  return flags;
}

function sendLogErrors(calls: SqlCall[]) {
  const errors: unknown[] = [];
  for (let c = 0; c < calls.length; c++) {
    const text = calls[c].strings.join("");
    if (text.indexOf("ask_mike_schedule_send_log") < 0) continue;
    if (!/INSERT/i.test(text)) continue;
    errors.push(calls[c].values[6]);
  }
  return errors;
}

async function assertDeniedRun(status: 401 | 403, error: string) {
  kpiAuth.status = status;
  kpiAuth.error = error;
  begin();
  const actor = internalBriefActorFromSession(salesmanSessionUser("tenant_admin"));
  const asked = await runAskQuestion({
    request: new Request("http://cron.local/api/cron/ask-schedules"),
    companyTag: "yb",
    question: "What is YTD GP% on invoices?",
    tenantId: TENANT_ID,
  });
  assert.equal(asked.ok, false);
  if (asked.ok) return;
  assert.equal(asked.status, status);
  assert.match(String(asked.error), new RegExp(error, "i"));

  begin();
  const sent = await sendAskScheduleMail({
    request: new Request("http://cron.local/api/cron/ask-schedules"),
    job: sampleJob(),
    force: true,
    isTest: false,
    salesmanActor: actor,
  });
  assert.equal(sent.sent, false);
  assert.match(String((sent as { error?: string }).error || ""), new RegExp(error, "i"));
  assert.equal(resendCalls.length, 0, "must not send email after tool " + status);
  const oks = sendLogOkFlags(sqlCalls);
  assert.ok(oks.length > 0, "expected a send log insert");
  assert.equal(oks[oks.length - 1], false);
  const errors = sendLogErrors(sqlCalls);
  assert.match(String(errors[errors.length - 1] || ""), new RegExp(error, "i"));
}

test("tool 401 fails the Ask run and sends nothing", async function () {
  await assertDeniedRun(401, "Unauthorized");
});

test("tool 403 fails the Ask run and sends nothing", async function () {
  await assertDeniedRun(403, "Forbidden");
});
