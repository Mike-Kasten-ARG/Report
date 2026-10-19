/**
 * Internal briefing.internal salesman scope. Restricted JWT fields must reach
 * loaders/SQL for PDF, Ask/report send-test, and nested GET handlers.
 */
import assert from "node:assert/strict";
import { after, before, mock, test } from "node:test";
import { parseYearMonth } from "../lib/parseYearMonth";
import {
  FOREIGN_SALESMAN,
  SALESMAN_NONE,
  anySqlValueHasCode,
  createMockSql,
  installOpenAiFallbackFetch,
  readHandlerResponse,
  routeRequest,
  salesmanCodesInSql,
  salesmanSession,
  salesmanSessionUser,
  salesmanSqlBindings,
  uniqueCsv,
  type SessionKind,
  type SqlCall,
} from "../lib/auth/salesmanScopeRouteHarness";
import { resetRequestSalesmanScopeForTests } from "../lib/auth/salesmanRequestScope";

const sessionBox: { current: ReturnType<typeof salesmanSession> | null } = { current: null };
const sqlCalls: SqlCall[] = [];

mock.module(new URL("../../auth.ts", import.meta.url).href, {
  namedExports: {
    auth: async function () {
      return sessionBox.current;
    },
    handlers: {},
    signIn: async function () {},
    signOut: async function () {},
  },
});

mock.module(new URL("../lib/db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      return createMockSql(sqlCalls);
    },
    parseYearMonth: parseYearMonth,
  },
});

process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://internal-brief-salesman-scope-test";
process.env.OPENAI_API_KEY = process.env.OPENAI_API_KEY || "test-internal-brief-salesman-scope";

const restoreFetch = installOpenAiFallbackFetch();

type Handler = (request: Request) => Promise<Response>;

const handlers: {
  overview?: Handler;
  kpis?: Handler;
  pdf?: Handler;
} = {};

let internalBriefRequest: typeof import("../lib/auth/sessionTenant").internalBriefRequest;
let internalBriefActorFromSession: typeof import("../lib/auth/sessionTenant").internalBriefActorFromSession;
let COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR: typeof import("../lib/auth/sessionTenant").COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR;
let FAIL_CLOSED_INTERNAL_BRIEF_ACTOR: typeof import("../lib/auth/sessionTenant").FAIL_CLOSED_INTERNAL_BRIEF_ACTOR;
let emptyDoc: typeof import("../lib/reports/normalize").emptyDoc;
let emptyReportFilters: typeof import("../lib/reports/render").emptyReportFilters;
let renderLiveReport: typeof import("../lib/reports/render").renderLiveReport;

before(async function () {
  const overview = await import("./executive-overview/route.ts");
  const kpis = await import("./kpis/route.ts");
  const pdf = await import("./executive-overview/pdf/route.ts");
  handlers.overview = overview.GET as Handler;
  handlers.kpis = kpis.GET as Handler;
  handlers.pdf = pdf.GET as Handler;
  const sessionTenant = await import("../lib/auth/sessionTenant");
  internalBriefRequest = sessionTenant.internalBriefRequest;
  internalBriefActorFromSession = sessionTenant.internalBriefActorFromSession;
  COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR = sessionTenant.COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR;
  FAIL_CLOSED_INTERNAL_BRIEF_ACTOR = sessionTenant.FAIL_CLOSED_INTERNAL_BRIEF_ACTOR;
  const normalize = await import("../lib/reports/normalize");
  emptyDoc = normalize.emptyDoc;
  const render = await import("../lib/reports/render");
  emptyReportFilters = render.emptyReportFilters;
  renderLiveReport = render.renderLiveReport;
});

function useSession(kind: SessionKind) {
  sessionBox.current = salesmanSession(kind);
  sqlCalls.length = 0;
  resetRequestSalesmanScopeForTests();
}

function requireHandler(name: keyof typeof handlers): Handler {
  const handler = handlers[name];
  if (!handler) throw new Error("handler not loaded: " + name);
  return handler;
}

async function invoke(handler: Handler, request: Request) {
  sqlCalls.length = 0;
  resetRequestSalesmanScopeForTests();
  const res = await handler(request);
  const read = await readHandlerResponse(res);
  return {
    status: read.status,
    body: read.body,
    calls: sqlCalls.slice(),
    headers: res.headers,
  };
}

function assertSalesmanSqlCsv(calls: SqlCall[], expected: string, route: string) {
  const bindings = salesmanSqlBindings(calls);
  assert.ok(bindings.length > 0, route + " expected a salesman SQL binding, got none");
  const csvs = uniqueCsv(bindings);
  for (let i = 0; i < csvs.length; i++) {
    assert.equal(csvs[i], expected, route + " salesman SQL " + csvs.join("|") + " != " + expected);
  }
  assert.equal(anySqlValueHasCode(calls, FOREIGN_SALESMAN), false, route + " bound foreign " + FOREIGN_SALESMAN);
  assert.equal(salesmanCodesInSql(calls).indexOf(FOREIGN_SALESMAN) >= 0, false, route + " codes " + salesmanCodesInSql(calls).join(","));
}

function salesmanActor() {
  return internalBriefActorFromSession(salesmanSessionUser("salesman"));
}

function masterActor() {
  return internalBriefActorFromSession({
    isMaster: true,
    forceDemo: false,
    userType: "tenant_admin",
    slsmanCodes: [],
  });
}

function kpiDoc() {
  const doc = emptyDoc();
  doc.pages[0].blocks = [
    {
      id: "kpi-1",
      type: "kpi",
      tool: "get_invoice_kpis",
      args: {},
      bind: { kpis: [{ label: "Sales", path: "totalRevenue", format: "money" }] },
    },
  ];
  return doc;
}

after(function () {
  restoreFetch();
});

test("internal /api/kpis as restricted salesman scopes SQL to CT,H not 76", async function () {
  const got = await invoke(
    requireHandler("kpis"),
    internalBriefRequest(routeRequest("/api/kpis", "year=2024&month=1"), "/api/kpis?year=2024&month=1", "yb", salesmanActor())
  );
  assert.ok(got.status < 500, "/api/kpis internal salesman status " + got.status);
  assert.notEqual(got.status, 401);
  assert.notEqual(got.status, 403);
  assertSalesmanSqlCsv(got.calls, "CT,H", "internal /api/kpis salesman");
});

test("internal /api/executive-overview as restricted salesman scopes SQL to CT,H", async function () {
  const got = await invoke(
    requireHandler("overview"),
    internalBriefRequest(
      routeRequest("/api/executive-overview"),
      "/api/executive-overview",
      "yb",
      salesmanActor()
    )
  );
  assert.ok(got.status < 500, "overview internal salesman status " + got.status);
  assert.notEqual(got.status, 401);
  assert.notEqual(got.status, 403);
  assertSalesmanSqlCsv(got.calls, "CT,H", "internal /api/executive-overview salesman");
});

test("internal /api/executive-overview as unrestricted master is company-wide", async function () {
  const got = await invoke(
    requireHandler("overview"),
    internalBriefRequest(routeRequest("/api/executive-overview"), "/api/executive-overview", "yb", masterActor())
  );
  assert.ok(got.status < 500, "overview internal master status " + got.status);
  assert.notEqual(got.status, 403);
  const bindings = salesmanSqlBindings(got.calls);
  assert.ok(bindings.length > 0, "overview master expected salesman SQL slot");
  const csvs = uniqueCsv(bindings);
  for (let i = 0; i < csvs.length; i++) {
    assert.equal(csvs[i], "", "overview master SQL should be null/unrestricted, got " + csvs.join("|"));
  }
});

test("internal /api/executive-overview company-level actor is company-wide", async function () {
  const got = await invoke(
    requireHandler("overview"),
    internalBriefRequest(
      routeRequest("/api/executive-overview"),
      "/api/executive-overview",
      "yb",
      COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR
    )
  );
  assert.ok(got.status < 500, "overview company-level status " + got.status);
  const bindings = salesmanSqlBindings(got.calls);
  assert.ok(bindings.length > 0, "overview company-level expected salesman SQL slot");
  const csvs = uniqueCsv(bindings);
  for (let i = 0; i < csvs.length; i++) {
    assert.equal(csvs[i], "", "overview company-level SQL " + csvs.join("|"));
  }
});

test("internal request missing salesman scope fails closed (403, no company-wide SQL)", async function () {
  const got = await invoke(
    requireHandler("overview"),
    internalBriefRequest(routeRequest("/api/executive-overview"), "/api/executive-overview", "yb", null)
  );
  assert.equal(got.status, 403, "missing scope must 403, got " + got.status);
  const failClosed = await invoke(
    requireHandler("kpis"),
    internalBriefRequest(routeRequest("/api/kpis"), "/api/kpis", "yb", FAIL_CLOSED_INTERNAL_BRIEF_ACTOR)
  );
  assert.ok(failClosed.status < 500);
  assertSalesmanSqlCsv(failClosed.calls, SALESMAN_NONE, "internal /api/kpis fail-closed");
});

test("/api/executive-overview/pdf as restricted salesman produces only that salesman's SQL", async function () {
  useSession("salesman");
  const got = await invoke(requireHandler("pdf"), routeRequest("/api/executive-overview/pdf"));
  assert.equal(got.status, 200, "pdf salesman status " + got.status + " " + (typeof got.body === "string" ? got.body : JSON.stringify(got.body)));
  const ctype = String(got.headers.get("content-type") || "");
  assert.match(ctype, /pdf/);
  assertSalesmanSqlCsv(got.calls, "CT,H", "/api/executive-overview/pdf salesman");
});

test("/api/executive-overview/pdf as unrestricted master is company-wide", async function () {
  useSession("tenant_admin");
  sessionBox.current = {
    user: {
      ...salesmanSessionUser("tenant_admin"),
      isMaster: true,
      userType: "tenant_admin",
      slsmanCodes: [],
    },
  };
  const got = await invoke(requireHandler("pdf"), routeRequest("/api/executive-overview/pdf"));
  assert.equal(got.status, 200, "pdf master status " + got.status);
  const bindings = salesmanSqlBindings(got.calls);
  assert.ok(bindings.length > 0, "pdf master expected salesman SQL slot");
  const csvs = uniqueCsv(bindings);
  for (let i = 0; i < csvs.length; i++) {
    assert.equal(csvs[i], "", "pdf master SQL " + csvs.join("|"));
  }
});

test("report send-test renderLiveReport as restricted salesman scopes KPI SQL to CT,H", async function () {
  resetRequestSalesmanScopeForTests();
  sqlCalls.length = 0;
  const live = await renderLiveReport({
    doc: kpiDoc(),
    request: routeRequest("/api/reports/r1/send-test"),
    companyTag: "yb",
    filters: emptyReportFilters(),
    internal: true,
    salesmanActor: salesmanActor(),
  });
  assert.ok(live.pdf.length > 0, "expected a PDF buffer");
  assertSalesmanSqlCsv(sqlCalls, "CT,H", "renderLiveReport internal salesman");
});

test("report send-test renderLiveReport missing actor fails closed (empty book, not company-wide)", async function () {
  resetRequestSalesmanScopeForTests();
  sqlCalls.length = 0;
  const live = await renderLiveReport({
    doc: kpiDoc(),
    request: routeRequest("/api/reports/r1/send-test"),
    companyTag: "yb",
    filters: emptyReportFilters(),
    internal: true,
    salesmanActor: null,
  });
  assert.ok(live.pdf.length > 0, "expected a PDF buffer");
  assertSalesmanSqlCsv(sqlCalls, SALESMAN_NONE, "renderLiveReport missing actor");
});
