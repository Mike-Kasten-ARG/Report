/**
 * Mixed owner-actor on briefing.internal → requireApiTenantScope / /api/kpis.
 * CPG salesman 14 + BF tenant_admin from user_salesman_scope.user_type via
 * resolveSessionSalesmanScope / internalBriefActorForOwner.
 */
import assert from "node:assert/strict";
import { after, afterEach, before, mock, test } from "node:test";
import { parseYearMonth } from "../lib/parseYearMonth";
import { nteScopeFrag } from "../lib/scope-sql";
import {
  ALL_TENANTS_SELECTION,
  querySalesmanScope,
  salesmanByTenantUnnest,
  setTenantScopeReadersForTests,
} from "../lib/tenant-scope";
import { UNRESTRICTED_SALESMAN_SCOPE } from "../lib/auth/salesmanFilter";
import { resetRequestSalesmanScopeForTests } from "../lib/auth/salesmanRequestScope";
import { resetRequestTenantScopeForTests } from "../lib/auth/tenantRequestScope";
import {
  createMockSql,
  readHandlerResponse,
  type SqlCall,
} from "../lib/auth/salesmanScopeRouteHarness";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const BF_ID = "22222222-2222-2222-2222-222222222222";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const CPG = { id: CPG_ID, tag: "cpg", name: "CPG" };
const BF = { id: BF_ID, tag: "bf", name: "BF" };

const tenantsById: Record<string, { id: string; name: string; slug: string; company_tag: string; active: boolean }> = {
  [CPG_ID]: { id: CPG_ID, name: "CPG", slug: "cpg", company_tag: "cpg", active: true },
  [BF_ID]: { id: BF_ID, name: "BF", slug: "bf", company_tag: "bf", active: true },
};

const scopeRows = [
  { user_id: USER_ID, tenant_id: CPG_ID, user_type: "salesman" as const, slsman_codes: ["14"] },
  { user_id: USER_ID, tenant_id: BF_ID, user_type: "tenant_admin" as const, slsman_codes: [] },
];

const sqlCalls: SqlCall[] = [];

function scopeSql(strings: TemplateStringsArray, ...values: unknown[]) {
  const query = String.raw({ raw: strings });
  if (query.indexOf("LIMIT 0") >= 0) return [];
  if (query.indexOf("FROM public.user_salesman_scope") >= 0) {
    const tenantId = values.length ? String(values[values.length - 1] || "") : "";
    if (query.indexOf("AND tenant_id") >= 0) {
      return scopeRows.filter(function (row) {
        return row.tenant_id === tenantId;
      });
    }
    return scopeRows.slice();
  }
  throw new Error("unexpected salesman-scope query " + query);
}

mock.module(new URL("../../auth.ts", import.meta.url).href, {
  namedExports: {
    auth: async function () {
      return null;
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

mock.module(new URL("../lib/auth/users.ts", import.meta.url).href, {
  namedExports: {
    findUserById: async function () {
      return {
        id: USER_ID,
        username: "pat",
        password_hash: "x",
        is_master: false,
        force_demo: false,
        active: true,
      };
    },
    userCanActivateTenant: async function (opts: { tenantId?: string | null }) {
      const id = String(opts.tenantId || "").trim();
      return tenantsById[id] || null;
    },
  },
});

process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://internal-brief-mixed-owner-test";

type Handler = (request: Request) => Promise<Response>;

let GET: Handler;
let requireApiTenantScope: typeof import("../lib/tenant-scope").requireApiTenantScope;
let internalBriefRequest: typeof import("../lib/auth/sessionTenant").internalBriefRequest;
let internalBriefActorForOwner: typeof import("../lib/auth/sessionTenant").internalBriefActorForOwner;
let setSessionAuthForTests: typeof import("../lib/auth/sessionTenant").setSessionAuthForTests;
let resolveSessionSalesmanScope: typeof import("../lib/auth/userSalesmanScope").resolveSessionSalesmanScope;
let setUserSalesmanScopeSqlForTests: typeof import("../lib/auth/userSalesmanScope").setUserSalesmanScopeSqlForTests;
let resetUserSalesmanScopeEnsureForTests: typeof import("../lib/auth/userSalesmanScope").resetUserSalesmanScopeEnsureForTests;

before(async function () {
  const kpis = await import("./kpis/route.ts");
  GET = kpis.GET as Handler;
  requireApiTenantScope = (await import("../lib/tenant-scope")).requireApiTenantScope;
  const sessionTenant = await import("../lib/auth/sessionTenant");
  internalBriefRequest = sessionTenant.internalBriefRequest;
  internalBriefActorForOwner = sessionTenant.internalBriefActorForOwner;
  setSessionAuthForTests = sessionTenant.setSessionAuthForTests;
  const scopeMod = await import("../lib/auth/userSalesmanScope");
  resolveSessionSalesmanScope = scopeMod.resolveSessionSalesmanScope;
  setUserSalesmanScopeSqlForTests = scopeMod.setUserSalesmanScopeSqlForTests;
  resetUserSalesmanScopeEnsureForTests = scopeMod.resetUserSalesmanScopeEnsureForTests;
  setUserSalesmanScopeSqlForTests(scopeSql as never);
});

after(function () {
  if (setUserSalesmanScopeSqlForTests) setUserSalesmanScopeSqlForTests(null);
});

afterEach(function () {
  setTenantScopeReadersForTests(null);
  if (setSessionAuthForTests) setSessionAuthForTests(null);
  resetRequestSalesmanScopeForTests();
  resetRequestTenantScopeForTests();
  sqlCalls.length = 0;
  if (resetUserSalesmanScopeEnsureForTests) resetUserSalesmanScopeEnsureForTests();
});

function installMixedReaders() {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [CPG, BF];
    },
    salesmanScopes: async function () {
      return [
        { userId: USER_ID, tenantId: CPG_ID, userType: "salesman", slsmanCodes: ["14"] },
        { userId: USER_ID, tenantId: BF_ID, userType: "tenant_admin", slsmanCodes: [] },
      ];
    },
    scopeReadable: async function () {
      return true;
    },
  });
}

function brief(path: string, companyTag: string, actor: Parameters<typeof internalBriefRequest>[3]) {
  return internalBriefRequest(new Request("http://cron.local" + path), path, companyTag, actor);
}

function ownerOpts(tenantId: string) {
  return { userId: USER_ID, tenantId: tenantId };
}

function assertCpgFourteenBfWide(scope: {
  mode: string;
  salesmanByTenant: Record<string, string[] | null>;
  tenantTags: string[];
}) {
  assert.equal(scope.mode, "combined");
  assert.deepEqual(scope.tenantTags.slice().sort(), ["bf", "cpg"]);
  assert.deepEqual(scope.salesmanByTenant.cpg, ["14"], "CPG must stay salesman 14, never tenant-wide");
  assert.equal(scope.salesmanByTenant.bf, null, "BF tenant_admin is unrestricted");
  const packed = salesmanByTenantUnnest(scope as Parameters<typeof salesmanByTenantUnnest>[0]);
  assert.equal(packed.needed, true);
  const cpg = packed.tags.indexOf("cpg");
  const bf = packed.tags.indexOf("bf");
  assert.ok(cpg >= 0 && bf >= 0);
  assert.equal(packed.restricted[cpg], true);
  assert.equal(packed.codesCsv[cpg], "14");
  assert.equal(packed.restricted[bf], false);
  assert.equal(packed.codesCsv[bf], "");
}

function salesmanUnnestFromCalls(calls: SqlCall[]) {
  for (let c = 0; c < calls.length; c++) {
    const values = calls[c].values;
    for (let i = 0; i < values.length; i++) {
      const tags = values[i];
      if (!Array.isArray(tags) || tags.indexOf("cpg") < 0 || tags.indexOf("bf") < 0) continue;
      if (!tags.every(function (tag) {
        return typeof tag === "string";
      })) {
        continue;
      }
      for (let j = i + 1; j < values.length; j++) {
        const restricted = values[j];
        if (!Array.isArray(restricted) || restricted.length !== tags.length) continue;
        if (typeof restricted[0] !== "boolean") continue;
        const codesCsv = values[j + 1];
        if (!Array.isArray(codesCsv) || codesCsv.length !== tags.length) continue;
        return {
          tags: tags as string[],
          restricted: restricted as boolean[],
          codesCsv: codesCsv.map(function (v) {
            return String(v);
          }),
        };
      }
    }
  }
  return null;
}

test("internal owner-actor mixed CPG salesman 14 + BF tenant_admin: combined is CPG(14)+BF-wide, never CPG-wide", async function () {
  installMixedReaders();

  const interactiveCpg = await resolveSessionSalesmanScope({
    userId: USER_ID,
    tenantId: CPG_ID,
    isMaster: false,
    forceDemo: false,
    username: "pat",
  });
  const interactiveBf = await resolveSessionSalesmanScope({
    userId: USER_ID,
    tenantId: BF_ID,
    isMaster: false,
    forceDemo: false,
    username: "pat",
  });
  assert.deepEqual(interactiveCpg, { userType: "salesman", slsmanCodes: ["14"] });
  assert.deepEqual(interactiveBf, { userType: "tenant_admin", slsmanCodes: [] });

  const ownerCpg = await internalBriefActorForOwner(ownerOpts(CPG_ID));
  const ownerBf = await internalBriefActorForOwner(ownerOpts(BF_ID));
  assert.equal(ownerCpg.ok, true);
  assert.equal(ownerBf.ok, true);
  if (!ownerCpg.ok || !ownerBf.ok) return;
  assert.equal(ownerCpg.actor.userId, USER_ID);
  assert.equal(ownerCpg.actor.userType, "salesman");
  assert.deepEqual(ownerCpg.actor.slsmanCodes, ["14"]);
  assert.equal(ownerBf.actor.userType, "tenant_admin");
  assert.deepEqual(ownerBf.actor.slsmanCodes, []);

  const missing = await requireApiTenantScope(brief("/api/kpis", ALL_TENANTS_SELECTION, null));
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.response.status, 403);

  const missingKpis = await GET(brief("/api/kpis?year=2024&month=1", ALL_TENANTS_SELECTION, null));
  assert.equal(missingKpis.status, 403);

  async function assertCombined(actor: typeof ownerBf.actor) {
    const gated = await requireApiTenantScope(brief("/api/kpis", ALL_TENANTS_SELECTION, actor));
    assert.equal(gated.ok, true);
    if (!gated.ok) return;
    assert.equal(gated.tenant, null);
    assertCpgFourteenBfWide(gated.scope);
    assert.equal(querySalesmanScope(gated.scope).mode, UNRESTRICTED_SALESMAN_SCOPE.mode);
    const frag = nteScopeFrag("h", gated.scope);
    const cpg = (frag.values[1] as string[]).indexOf("cpg");
    assert.equal((frag.values[2] as boolean[])[cpg], true);
    assert.equal((frag.values[3] as string[])[cpg], "14");

    sqlCalls.length = 0;
    const res = await GET(brief("/api/kpis?year=2024&month=1", ALL_TENANTS_SELECTION, actor));
    assert.ok(res.status < 500, "/api/kpis combined status " + res.status);
    assert.notEqual(res.status, 401);
    assert.notEqual(res.status, 403);
    const unnest = salesmanUnnestFromCalls(sqlCalls);
    assert.ok(unnest, "/api/kpis combined expected per-tenant salesman unnest params");
    const cpgSql = unnest.tags.indexOf("cpg");
    const bfSql = unnest.tags.indexOf("bf");
    assert.equal(unnest.restricted[cpgSql], true, "SQL must restrict CPG");
    assert.equal(unnest.codesCsv[cpgSql], "14");
    assert.equal(unnest.restricted[bfSql], false, "SQL must leave BF tenant-wide");
    assert.equal(unnest.codesCsv[bfSql], "");
  }

  // BF tenant_admin snapshot would have been CPG-wide if stamped onto every tenant.
  await assertCombined(ownerBf.actor);
  // CPG salesman snapshot would have restricted BF to 14 if stamped onto every tenant.
  await assertCombined(ownerCpg.actor);

  const cpg = await requireApiTenantScope(brief("/api/kpis", "cpg", ownerCpg.actor));
  assert.equal(cpg.ok, true);
  if (!cpg.ok) return;
  assert.equal(cpg.scope.mode, "single");
  assert.deepEqual(cpg.scope.salesmanByTenant.cpg, ["14"]);
  assert.equal(querySalesmanScope(cpg.scope).mode, "forced");
  assert.deepEqual(querySalesmanScope(cpg.scope).assignedCodes, ["14"]);
  sqlCalls.length = 0;
  const cpgRes = await GET(brief("/api/kpis?year=2024&month=1", "cpg", ownerCpg.actor));
  const cpgRead = await readHandlerResponse(cpgRes);
  assert.ok(cpgRead.status < 500, "/api/kpis CPG status " + cpgRead.status);
  assert.notEqual(cpgRead.status, 403);
  const cpgFrag = nteScopeFrag("h", cpg.scope);
  assert.deepEqual(cpgFrag.values[0], ["cpg"]);
  assert.equal((cpgFrag.values[2] as boolean[])[0], true);
  assert.equal((cpgFrag.values[3] as string[])[0], "14");

  const bf = await requireApiTenantScope(brief("/api/kpis", "bf", ownerBf.actor));
  assert.equal(bf.ok, true);
  if (!bf.ok) return;
  assert.equal(bf.scope.mode, "single");
  assert.equal(bf.scope.salesmanByTenant.bf, null);
  assert.equal(querySalesmanScope(bf.scope).mode, UNRESTRICTED_SALESMAN_SCOPE.mode);
  const bfFrag = nteScopeFrag("h", bf.scope);
  assert.deepEqual(bfFrag.values[0], ["bf"]);
  assert.equal(bfFrag.values.length, 1, "BF tenant-wide SQL has no salesman unnest");
});

test("mixed tenant_admin + salesman: session combined /api/kpis SQL is CPG(14)+BF-wide, never CPG-wide", async function () {
  installMixedReaders();
  setSessionAuthForTests(async function () {
    return {
      user: {
        userId: USER_ID,
        username: "pat",
        isMaster: false,
        forceDemo: false,
        tenantId: CPG_ID,
        tenantCompanyTag: "cpg",
        tenantName: "CPG",
        tenantSelection: "all",
        allowedTenantIds: [CPG_ID, BF_ID],
        allowedTabs: null,
        allowedProducts: null,
        userType: "tenant_admin",
        slsmanCodes: [],
      },
    };
  });

  const gated = await requireApiTenantScope(new Request("http://local.test/api/kpis"));
  assert.equal(gated.ok, true);
  if (!gated.ok) return;
  assertCpgFourteenBfWide(gated.scope);

  sqlCalls.length = 0;
  const res = await GET(new Request("http://local.test/api/kpis?year=2024&month=1"));
  const read = await readHandlerResponse(res);
  assert.ok(read.status < 500, "/api/kpis session combined status " + read.status);
  assert.notEqual(read.status, 401);
  assert.notEqual(read.status, 403);
  const unnest = salesmanUnnestFromCalls(sqlCalls);
  assert.ok(unnest, "/api/kpis session combined expected per-tenant salesman unnest params");
  const cpgSql = unnest.tags.indexOf("cpg");
  const bfSql = unnest.tags.indexOf("bf");
  assert.equal(unnest.restricted[cpgSql], true, "SQL must restrict CPG");
  assert.equal(unnest.codesCsv[cpgSql], "14");
  assert.equal(unnest.restricted[bfSql], false, "SQL must leave BF tenant-wide");
  assert.equal(unnest.codesCsv[bfSql], "");
});
