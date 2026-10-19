/**
 * Route-level salesman scope. Invokes the real Next.js handlers with a
 * Request. Mocks only auth() (JWT/session) and getSql() (DB). Does not
 * call enterSalesmanScope or pre-enter ALS — the handler must scope itself.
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
  optionValues,
  readHandlerResponse,
  routeRequest,
  salesmanCodesInSql,
  salesmanSession,
  salesmanSqlBindings,
  uniqueCsv,
  whyDownBody,
  type SessionKind,
  type SqlCall,
} from "../lib/auth/salesmanScopeRouteHarness";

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

process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://salesman-scope-route-test";
process.env.OPENAI_API_KEY = process.env.OPENAI_API_KEY || "test-salesman-scope-route";

const restoreFetch = installOpenAiFallbackFetch();

type Handler = (request: Request) => Promise<Response>;

const handlers: {
  kpis?: Handler;
  filters?: Handler;
  variance?: Handler;
  ask?: Handler;
  mikes360?: Handler;
  export?: Handler;
  drilldown?: Handler;
} = {};

before(async function () {
  const scopeMod = await import("../lib/tenant-scope");
  setTenantScopeReadersForTests = scopeMod.setTenantScopeReadersForTests;
  const kpis = await import("./kpis/route.ts");
  const filters = await import("./filters/route.ts");
  const variance = await import("./invoice/variance/breakdown/route.ts");
  const ask = await import("./ask/route.ts");
  const mikes360 = await import("./mikes-360/salesman/route.ts");
  const exportRoute = await import("./drilldown/export/route.ts");
  const drilldown = await import("./drilldown/route.ts");
  handlers.kpis = kpis.GET as Handler;
  handlers.filters = filters.GET as Handler;
  handlers.variance = variance.GET as Handler;
  handlers.ask = ask.POST as Handler;
  handlers.mikes360 = mikes360.GET as Handler;
  handlers.export = exportRoute.GET as Handler;
  handlers.drilldown = drilldown.GET as Handler;
});

let setTenantScopeReadersForTests: typeof import("../lib/tenant-scope").setTenantScopeReadersForTests;

function installLegacySalesmanReaders() {
  if (!setTenantScopeReadersForTests) return;
  const user = sessionBox.current && sessionBox.current.user;
  if (!user) {
    setTenantScopeReadersForTests(null);
    return;
  }
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [{ id: user.tenantId, tag: user.tenantCompanyTag, name: user.tenantName }];
    },
    salesmanScopes: async function () {
      if (user.userType !== "salesman") return [];
      return [
        {
          userId: user.userId,
          tenantId: user.tenantId,
          userType: "salesman" as const,
          slsmanCodes: user.slsmanCodes.slice(),
        },
      ];
    },
    scopeReadable: async function () {
      return true;
    },
    productAccess: async function () {
      return ["bi"];
    },
  });
}

function useSession(kind: SessionKind) {
  sessionBox.current = salesmanSession(kind);
  sqlCalls.length = 0;
  installLegacySalesmanReaders();
}

function requireHandler(name: keyof typeof handlers): Handler {
  const handler = handlers[name];
  if (!handler) throw new Error("handler not loaded: " + name);
  return handler;
}

async function invoke(handler: Handler, request: Request) {
  sqlCalls.length = 0;
  const res = await handler(request);
  const read = await readHandlerResponse(res);
  return {
    status: read.status,
    body: read.body,
    calls: sqlCalls.slice(),
  };
}

function assertOk(status: number, route: string) {
  assert.ok(status < 500, route + " status " + status);
  assert.notEqual(status, 401, route + " auth mock failed");
  assert.notEqual(status, 403, route + " forbidden");
}

function assertNoForeignSql(calls: SqlCall[], route: string) {
  assert.equal(anySqlValueHasCode(calls, FOREIGN_SALESMAN), false, route + " bound foreign " + FOREIGN_SALESMAN);
  const codes = salesmanCodesInSql(calls);
  assert.equal(codes.indexOf(FOREIGN_SALESMAN) >= 0, false, route + " salesman SQL codes " + codes.join(","));
}

function assertSalesmanSqlCsv(calls: SqlCall[], expected: string, route: string) {
  const bindings = salesmanSqlBindings(calls);
  assert.ok(bindings.length > 0, route + " expected a salesman SQL binding");
  const csvs = uniqueCsv(bindings);
  for (let i = 0; i < csvs.length; i++) {
    assert.equal(csvs[i], expected, route + " salesman SQL " + csvs.join("|") + " != " + expected);
  }
  assertNoForeignSql(calls, route);
}

function assertUnrestrictedOrPassThrough(calls: SqlCall[], expected: string | null, route: string) {
  const bindings = salesmanSqlBindings(calls);
  assert.ok(bindings.length > 0, route + " expected a salesman SQL binding");
  const csvs = uniqueCsv(bindings);
  const want = expected == null ? "" : expected;
  for (let i = 0; i < csvs.length; i++) {
    assert.equal(csvs[i], want, route + " admin SQL " + csvs.join("|") + " != " + (expected == null ? "null" : expected));
  }
}

after(function () {
  restoreFetch();
  if (setTenantScopeReadersForTests) setTenantScopeReadersForTests(null);
});

test("/api/kpis salesman: foreign-only salesman=76 is 403, not a SQL bind", async function () {
  useSession("salesman");
  const got = await invoke(requireHandler("kpis"), routeRequest("/api/kpis", "year=2024&month=1&salesman=76"));
  assert.equal(got.status, 403, "/api/kpis foreign status " + got.status);
  assert.equal(got.body.error, "Salesman not in your scope");
  assertNoForeignSql(got.calls, "/api/kpis foreign");
});

test("/api/kpis salesman: mixed CT,76 and repeated CT&76 403 on the foreign code", async function () {
  useSession("salesman");
  const csv = await invoke(requireHandler("kpis"), routeRequest("/api/kpis", "year=2024&month=1&salesman=CT,76"));
  assert.equal(csv.status, 403, "/api/kpis mixed csv");
  assert.equal(csv.body.error, "Salesman not in your scope");

  const repeated = await invoke(requireHandler("kpis"), routeRequest("/api/kpis", "year=2024&month=1&salesman=CT&salesman=76"));
  assert.equal(repeated.status, 403, "/api/kpis mixed repeated");
});

test("/api/kpis salesman: omitted salesman scopes to CT,H not unrestricted", async function () {
  useSession("salesman");
  const got = await invoke(requireHandler("kpis"), routeRequest("/api/kpis", "year=2024&month=1"));
  assertOk(got.status, "/api/kpis omit");
  assertSalesmanSqlCsv(got.calls, "CT,H", "/api/kpis omit");
});

test("/api/filters salesman: options clipped to own codes, never 76", async function () {
  useSession("salesman");
  const foreign = await invoke(requireHandler("filters"), routeRequest("/api/filters", "salesman=76"));
  assert.equal(foreign.status, 403, "/api/filters foreign");
  assert.equal(foreign.body.error, "Salesman not in your scope");

  const mixed = await invoke(requireHandler("filters"), routeRequest("/api/filters", "salesman=CT,76"));
  assert.equal(mixed.status, 403, "/api/filters mixed");

  const omit = await invoke(requireHandler("filters"), routeRequest("/api/filters"));
  assertOk(omit.status, "/api/filters omit");
  assert.deepEqual(optionValues(omit.body), ["CT", "H"]);
});

test("/api/invoice/variance/breakdown salesman: by=id=76 and entity=76 are __none__", async function () {
  useSession("salesman");
  const byId = await invoke(
    requireHandler("variance"),
    routeRequest("/api/invoice/variance/breakdown", "year=2024&month=1&by=salesman&id=76")
  );
  assertOk(byId.status, "/api/invoice/variance/breakdown id=76");
  assertSalesmanSqlCsv(byId.calls, SALESMAN_NONE, "/api/invoice/variance/breakdown id=76");

  const entity = await invoke(
    requireHandler("variance"),
    routeRequest("/api/invoice/variance/breakdown", "year=2024&month=1&entity=76")
  );
  assertOk(entity.status, "/api/invoice/variance/breakdown entity=76");
  assertSalesmanSqlCsv(entity.calls, SALESMAN_NONE, "/api/invoice/variance/breakdown entity=76");
});

test("/api/invoice/variance/breakdown salesman: mixed id=CT,76 keeps CT; omit scopes to CT,H", async function () {
  useSession("salesman");
  const mixed = await invoke(
    requireHandler("variance"),
    routeRequest("/api/invoice/variance/breakdown", "year=2024&month=1&by=salesman&id=CT,76")
  );
  assertOk(mixed.status, "/api/invoice/variance/breakdown mixed");
  assertSalesmanSqlCsv(mixed.calls, "CT", "/api/invoice/variance/breakdown mixed");

  const scopedOmit = await invoke(
    requireHandler("variance"),
    routeRequest("/api/invoice/variance/breakdown", "year=2024&month=1&by=customer&id=CUST1")
  );
  assertOk(scopedOmit.status, "/api/invoice/variance/breakdown omit via customer by");
  assertSalesmanSqlCsv(scopedOmit.calls, "CT,H", "/api/invoice/variance/breakdown omit");
});

test("/api/ask Why Down POST salesman: entityId 76 is __none__ and never reaches SQL", async function () {
  useSession("salesman");
  const got = await invoke(
    requireHandler("ask"),
    routeRequest("/api/ask", "", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(whyDownBody("76")),
    })
  );
  assertOk(got.status, "/api/ask foreign");
  assert.notEqual(got.status, 503, "/api/ask missing OpenAI mock");
  assertSalesmanSqlCsv(got.calls, SALESMAN_NONE, "/api/ask foreign");
});

test("/api/ask Why Down POST salesman: mixed CT,76 keeps CT; omitted scopes to CT,H", async function () {
  useSession("salesman");
  const mixed = await invoke(
    requireHandler("ask"),
    routeRequest("/api/ask", "", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(whyDownBody("CT,76")),
    })
  );
  assertOk(mixed.status, "/api/ask mixed");
  assertSalesmanSqlCsv(mixed.calls, "CT", "/api/ask mixed");

  const omit = await invoke(
    requireHandler("ask"),
    routeRequest("/api/ask", "", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(whyDownBody()),
    })
  );
  assertOk(omit.status, "/api/ask omit");
  assertSalesmanSqlCsv(omit.calls, "CT,H", "/api/ask omit");
});

test("/api/mikes-360/salesman salesman: foreign 76 and mixed 403; omit is CT,H", async function () {
  useSession("salesman");
  const foreign = await invoke(
    requireHandler("mikes360"),
    routeRequest("/api/mikes-360/salesman", "core=1&salesman=76")
  );
  assert.equal(foreign.status, 403, "/api/mikes-360/salesman foreign");
  assert.equal(foreign.body.error, "Salesman not in your scope");
  assertNoForeignSql(foreign.calls, "/api/mikes-360/salesman foreign");

  const mixedCsv = await invoke(
    requireHandler("mikes360"),
    routeRequest("/api/mikes-360/salesman", "core=1&salesman=CT,76")
  );
  assert.equal(mixedCsv.status, 403, "/api/mikes-360/salesman mixed csv");

  const mixedRep = await invoke(
    requireHandler("mikes360"),
    routeRequest("/api/mikes-360/salesman", "core=1&salesman=CT&salesman=76")
  );
  assert.equal(mixedRep.status, 403, "/api/mikes-360/salesman mixed repeated");

  const omit = await invoke(requireHandler("mikes360"), routeRequest("/api/mikes-360/salesman", "core=1"));
  assertOk(omit.status, "/api/mikes-360/salesman omit");
  assert.equal(omit.body && omit.body.selectedSalesman, "CT,H");
  assertSalesmanSqlCsv(omit.calls, "CT,H", "/api/mikes-360/salesman omit");
});

test("/api/drilldown purchasing salesman: foreign 76 and mixed 403; buyer is a page filter", async function () {
  useSession("salesman");
  const foreign = await invoke(
    requireHandler("drilldown"),
    routeRequest("/api/drilldown", "dash=purchasing&metric=poOrderedYtd&salesman=76&buyer=Pat")
  );
  assert.equal(foreign.status, 403, "/api/drilldown purchasing foreign");
  assertNoForeignSql(foreign.calls, "/api/drilldown purchasing foreign");

  const mixed = await invoke(
    requireHandler("drilldown"),
    routeRequest("/api/drilldown", "dash=purchasing&metric=poOrderedYtd&salesman=CT,76&buyer=Pat")
  );
  assert.equal(mixed.status, 403, "/api/drilldown purchasing mixed");
  assertNoForeignSql(mixed.calls, "/api/drilldown purchasing mixed");

  const omit = await invoke(
    requireHandler("drilldown"),
    routeRequest("/api/drilldown", "dash=purchasing&metric=poOrderedYtd&buyer=Pat")
  );
  assertOk(omit.status, "/api/drilldown purchasing omit");
  assertNoForeignSql(omit.calls, "/api/drilldown purchasing omit");
});

test("/api/drilldown/export salesman: foreign 76 and mixed 403; omit CT,H", async function () {
  useSession("salesman");
  const foreign = await invoke(
    requireHandler("export"),
    routeRequest("/api/drilldown/export", "dash=invoice&format=csv&salesman=76")
  );
  assert.equal(foreign.status, 403, "/api/drilldown/export foreign");
  assert.equal(foreign.body.error, "Salesman not in your scope");
  assertNoForeignSql(foreign.calls, "/api/drilldown/export foreign");

  const mixed = await invoke(
    requireHandler("export"),
    routeRequest("/api/drilldown/export", "dash=invoice&format=csv&salesman=CT,76")
  );
  assert.equal(mixed.status, 403, "/api/drilldown/export mixed csv");

  const repeated = await invoke(
    requireHandler("export"),
    routeRequest("/api/drilldown/export", "dash=invoice&format=csv&salesman=CT&salesman=76")
  );
  assert.equal(repeated.status, 403, "/api/drilldown/export mixed repeated");

  const omit = await invoke(requireHandler("export"), routeRequest("/api/drilldown/export", "dash=invoice&format=csv"));
  assertOk(omit.status, "/api/drilldown/export omit");
  assertSalesmanSqlCsv(omit.calls, "CT,H", "/api/drilldown/export omit");
});

test("Tenant Admin is unrestricted: multi-select and foreign codes pass through", async function () {
  useSession("tenant_admin");

  const kpisMixed = await invoke(requireHandler("kpis"), routeRequest("/api/kpis", "year=2024&month=1&salesman=CT,76"));
  assertOk(kpisMixed.status, "admin /api/kpis mixed");
  assertUnrestrictedOrPassThrough(kpisMixed.calls, "CT,76", "admin /api/kpis mixed");

  const kpisOmit = await invoke(requireHandler("kpis"), routeRequest("/api/kpis", "year=2024&month=1"));
  assertOk(kpisOmit.status, "admin /api/kpis omit");
  assertUnrestrictedOrPassThrough(kpisOmit.calls, null, "admin /api/kpis omit");

  const filters = await invoke(requireHandler("filters"), routeRequest("/api/filters"));
  assertOk(filters.status, "admin /api/filters");
  assert.deepEqual(optionValues(filters.body), ["CT", "76", "H"]);

  const variance = await invoke(
    requireHandler("variance"),
    routeRequest("/api/invoice/variance/breakdown", "year=2024&month=1&by=salesman&id=76")
  );
  assertOk(variance.status, "admin variance");
  assertUnrestrictedOrPassThrough(variance.calls, "76", "admin variance");

  const ask = await invoke(
    requireHandler("ask"),
    routeRequest("/api/ask", "", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(whyDownBody("76")),
    })
  );
  assertOk(ask.status, "admin /api/ask");
  assertUnrestrictedOrPassThrough(ask.calls, "76", "admin /api/ask");

  const mikes = await invoke(
    requireHandler("mikes360"),
    routeRequest("/api/mikes-360/salesman", "core=1&salesman=CT,H,76")
  );
  assertOk(mikes.status, "admin /api/mikes-360/salesman");
  assert.equal(mikes.body && mikes.body.selectedSalesman, "CT,H,76");
  assertUnrestrictedOrPassThrough(mikes.calls, "CT,H,76", "admin /api/mikes-360/salesman");

  const exported = await invoke(
    requireHandler("export"),
    routeRequest("/api/drilldown/export", "dash=invoice&format=csv&salesman=CT,76")
  );
  assertOk(exported.status, "admin /api/drilldown/export");
  assertUnrestrictedOrPassThrough(exported.calls, "CT,76", "admin /api/drilldown/export");
});
