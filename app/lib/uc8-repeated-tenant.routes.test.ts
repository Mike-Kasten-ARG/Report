/**
 * Repeated tenant-selector params must 403 in the central parser.
 * Identical allowed values may pass. DB is mocked so /api/kpis can 200.
 */
import assert from "node:assert/strict";
import { after, before, mock, test } from "node:test";
import { parseYearMonth } from "./parseYearMonth";
import { createMockSql, type SqlCall } from "./auth/salesmanScopeRouteHarness";

const sqlCalls: SqlCall[] = [];

mock.module(new URL("../../auth.ts", import.meta.url).href, {
  namedExports: {
    auth: async function () {
      return mtSession();
    },
    handlers: {},
    signIn: async function () {},
    signOut: async function () {},
  },
});

mock.module(new URL("./db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      return createMockSql(sqlCalls);
    },
    parseYearMonth: parseYearMonth,
  },
});

process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://repeated-tenant-route-test";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const BF_ID = "22222222-2222-2222-2222-222222222222";
const WS_ID = "44444444-4444-4444-4444-444444444444";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

const MEMBERSHIPS = [
  { id: CPG_ID, tag: "cpg", name: "CPG" },
  { id: BF_ID, tag: "bf", name: "BF" },
];

function mtSession() {
  return {
    user: {
      userId: USER_ID,
      username: "mt_cpg_bf",
      isMaster: false,
      forceDemo: false,
      tenantId: CPG_ID,
      tenantCompanyTag: "cpg",
      tenantName: "CPG",
      tenantSelection: "all",
      allowedTenantIds: [CPG_ID, BF_ID],
      allowedTabs: null,
      allowedProducts: ["bi"],
      userType: "tenant_admin",
      slsmanCodes: [],
    },
  };
}

function req(path: string, query = "", init?: RequestInit) {
  return new Request("http://local.test" + path + (query ? "?" + query : ""), init);
}

async function readRes(res: Response) {
  const json = await res.json().catch(function () {
    return {};
  });
  return { status: res.status, body: json };
}

const handlers: {
  kpis?: (request: Request) => Promise<Response>;
  ask?: (request: Request) => Promise<Response>;
} = {};

let TENANT_NOT_IN_MEMBERSHIPS = "Tenant is not in your memberships";
let requireApiTenantScope: typeof import("./tenant-scope").requireApiTenantScope;
let setTenantScopeReadersForTests: typeof import("./tenant-scope").setTenantScopeReadersForTests;
let setSessionAuthForTests: typeof import("./auth/sessionTenant").setSessionAuthForTests;

before(async function () {
  const scopeMod = await import("./tenant-scope");
  const sessionMod = await import("./auth/sessionTenant");
  TENANT_NOT_IN_MEMBERSHIPS = scopeMod.TENANT_NOT_IN_MEMBERSHIPS;
  requireApiTenantScope = scopeMod.requireApiTenantScope;
  setTenantScopeReadersForTests = scopeMod.setTenantScopeReadersForTests;
  setSessionAuthForTests = sessionMod.setSessionAuthForTests;
  setTenantScopeReadersForTests({
    memberships: async function () {
      return MEMBERSHIPS.slice();
    },
    salesmanScopes: async function () {
      return [];
    },
    productAccess: async function () {
      return ["bi"];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  setSessionAuthForTests(async function () {
    return mtSession();
  });
  handlers.kpis = (await import("../api/kpis/route.ts")).GET as (request: Request) => Promise<Response>;
  handlers.ask = (await import("../api/ask/route.ts")).POST as (request: Request) => Promise<Response>;
});

after(function () {
  if (setTenantScopeReadersForTests) setTenantScopeReadersForTests(null);
  if (setSessionAuthForTests) setSessionAuthForTests(null);
});

test("mt_cpg_bf GET /api/kpis repeated tenant params: cpg&ws 403, cpg&cpg 200, tenant+ws id 403", async function () {
  const GET = handlers.kpis;
  if (!GET) throw new Error("kpis handler not loaded");

  const mixed = await readRes(await GET(req("/api/kpis", "tenant=cpg&tenant=ws")));
  assert.equal(mixed.status, 403, "tenant=cpg&tenant=ws");
  assert.equal(mixed.body.error, TENANT_NOT_IN_MEMBERSHIPS);

  const sameScope = await requireApiTenantScope(req("/api/kpis", "tenant=cpg&tenant=cpg"));
  assert.equal(sameScope.ok, true, "tenant=cpg&tenant=cpg scope");
  if (sameScope.ok) {
    assert.equal(sameScope.scope.mode, "single");
    assert.deepEqual(sameScope.scope.tenantTags, ["cpg"]);
  }
  const same = await readRes(await GET(req("/api/kpis", "tenant=cpg&tenant=cpg")));
  assert.equal(same.status, 200, "tenant=cpg&tenant=cpg " + String((same.body && same.body.error) || ""));
  assert.equal(same.body.error, undefined);

  const mixedKeys = await readRes(await GET(req("/api/kpis", "tenant=cpg&tenantId=" + WS_ID)));
  assert.equal(mixedKeys.status, 403, "tenant=cpg&tenantId=ws");
  assert.equal(mixedKeys.body.error, TENANT_NOT_IN_MEMBERSHIPS);
});

test("mt_cpg_bf POST /api/ask ?tenant=cpg with body tenant=aa is 403", async function () {
  const POST = handlers.ask;
  if (!POST) throw new Error("ask handler not loaded");
  const res = await readRes(
    await POST(
      req("/api/ask", "tenant=cpg", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: "What is YTD?", tenant: "aa" }),
      })
    )
  );
  assert.equal(res.status, 403);
  assert.equal(res.body.error, TENANT_NOT_IN_MEMBERSHIPS);
  assert.equal(res.body.answer, undefined);
});
