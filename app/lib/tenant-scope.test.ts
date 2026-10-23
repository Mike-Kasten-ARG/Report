import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR,
  FAIL_CLOSED_INTERNAL_BRIEF_ACTOR,
  INTERNAL_BRIEF_SALESMAN_SCOPE_HEADER,
  TenantAuthError,
  encodeInternalBriefSalesmanScope,
  internalBriefActorFromSession,
  internalBriefRequest,
  loadSessionTenant,
  requireMasterAdmin,
  setSessionAuthForTests,
} from "./auth/sessionTenant";
import {
  runWithActiveTenantRequestCache,
  runWithFindActiveTenantForTests,
} from "./auth/activeSessionTenant";
import { FAIL_CLOSED_SALESMAN_SCOPE } from "./auth/salesmanFilter";
import { resetRequestSalesmanScopeForTests } from "./auth/salesmanRequestScope";
import { bindRequestTenantScope, resetRequestTenantScopeForTests } from "./auth/tenantRequestScope";
import {
  buildTenantScope,
  findAccessibleTenant,
  nteTenantInSql,
  querySalesmanScope,
  salesmanScopeFromTenantScope,
  requestedTenantFromRequest,
  requestTenantTokens,
  requireApiTenantScope,
  tenantTokensFromUnknown,
  requireSingleTenantScope,
  requireExplicitTenantForWrite,
  resolveTenantScope,
  assertRequestTenantParams,
  salesmanPredicateSql,
  salesmanByTenantUnnest,
  sliceScopeToSingleTenant,
  setTenantScopeReadersForTests,
  shouldBlockLegacyCombined,
  isCombinedSafeLegacyPath,
  tenantScopeCacheKey,
  tenantScopeHasProductAccess,
  narrowScopeByProductAccess,
  tenantScopeIsSubset,
  productExclusionNote,
  withProductExclusions,
  uuidTenantInSql,
  EMPTY_TENANT_SCOPE,
  PICK_ONE_TENANT,
  TENANT_NOT_IN_MEMBERSHIPS,
  SALESMAN_NOT_IN_SCOPE,
  INVALID_SALESMAN,
  narrowScopeBySalesmanSelection,
  applySalesmanSelectionToScope,
  buildSalesmanFilterOptions,
  formatSalesmanPairLabel,
  salesmanUiFromTenantScope,
} from "./tenant-scope";
import { nteScopeFrag } from "./scope-sql";
import { UNRESTRICTED_SALESMAN_SCOPE } from "./auth/salesmanFilter";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const BF_ID = "22222222-2222-2222-2222-222222222222";
const YB_ID = "33333333-3333-3333-3333-333333333333";
const SS_ID = "44444444-4444-4444-4444-444444444444";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

const CPG = { id: CPG_ID, tag: "cpg", name: "CPG" };
const BF = { id: BF_ID, tag: "bf", name: "BF" };
const SS = { id: SS_ID, tag: "ss", name: "Southern States" };

function session(partial?: Partial<Parameters<typeof resolveTenantScope>[0]>) {
  return {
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
    productsByTenant: { [CPG_ID]: ["bi"], [BF_ID]: ["bi"] },
    userType: "tenant_admin",
    slsmanCodes: [],
    salesmanScope: { mode: "unrestricted" as const, userType: "tenant_admin" as const, assignedCodes: [] },
    ...partial,
  };
}

function req(path: string, query = "") {
  return new Request("http://local.test" + path + (query ? "?" + query : ""));
}

test.afterEach(function () {
  setTenantScopeReadersForTests(null);
  setSessionAuthForTests(null);
  resetRequestSalesmanScopeForTests();
  resetRequestTenantScopeForTests();
});

test("cacheKey encodes sorted tenants plus per-tenant salesman scope; null vs [] differ", function () {
  const admin = buildTenantScope({
    tenants: [BF, CPG],
    salesmanByTenant: { cpg: null, bf: null },
    demo: false,
  });
  const salesman = buildTenantScope({
    tenants: [BF, CPG],
    salesmanByTenant: { cpg: ["CT"], bf: null },
    demo: false,
  });
  const emptyCodes = buildTenantScope({
    tenants: [BF, CPG],
    salesmanByTenant: { cpg: [], bf: null },
    demo: false,
  });
  assert.deepEqual(admin.tenantTags, ["bf", "cpg"]);
  assert.deepEqual(admin.tenantIds, [BF_ID, CPG_ID]);
  assert.equal(admin.mode, "combined");
  assert.notEqual(admin.cacheKey, salesman.cacheKey);
  assert.notEqual(admin.cacheKey, emptyCodes.cacheKey);
  assert.notEqual(salesman.cacheKey, emptyCodes.cacheKey);
  assert.match(admin.cacheKey, /^tenants=bf,cpg\|s=/);
  assert.match(admin.cacheKey, /\|d=0$/);
  assert.equal(
    tenantScopeCacheKey(["bf", "cpg"], { bf: null, cpg: ["H"] }, false) !==
      tenantScopeCacheKey(["bf", "cpg"], { bf: null, cpg: [] }, false),
    true
  );
});

test("buildTenantScope forces single mode for Demo even when asked for combined", function () {
  const demo = buildTenantScope({
    tenants: [BF, CPG],
    salesmanByTenant: { cpg: null, bf: null },
    demo: true,
    mode: "combined",
  });
  assert.equal(demo.demo, true);
  assert.equal(demo.mode, "single");
  assert.deepEqual(demo.tenantTags, ["bf", "cpg"]);
});

test("two users with the same tenants but different salesman scope get different cacheKeys", function () {
  const a = buildTenantScope({
    tenants: [CPG, BF],
    salesmanByTenant: { cpg: ["X"], bf: null },
  });
  const b = buildTenantScope({
    tenants: [CPG, BF],
    salesmanByTenant: { cpg: ["Y"], bf: null },
  });
  assert.deepEqual(a.tenantTags, b.tenantTags);
  assert.notEqual(a.cacheKey, b.cacheKey);
});

test("combined scope after a deleted tenant is the remaining memberships", async function () {
  const SS = { id: "33333333-3333-3333-3333-333333333333", tag: "ss", name: "Supply Solutions" };
  const SUP = { id: "77777777-7777-7777-7777-777777777777", tag: "sup", name: "SUP" };
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [BF, CPG, SUP];
    },
    salesmanScopes: async function () {
      return [];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  const scope = await resolveTenantScope(
    session({
      tenantSelection: "all",
      allowedTenantIds: [BF_ID, CPG_ID, SS.id, SUP.id],
      tenantId: BF_ID,
      tenantCompanyTag: "bf",
      tenantName: "BF",
    })
  );
  assert.equal(scope.mode, "combined");
  assert.deepEqual(
    scope.tenants.map(function (row) {
      return row.tag;
    }),
    ["bf", "cpg", "sup"]
  );
  assert.equal(
    scope.tenants.some(function (row) {
      return row.tag === "ss";
    }),
    false
  );
});

function assertSelectTenant(e: unknown) {
  return e instanceof TenantAuthError && e.status === 403 && e.message === "Select a tenant";
}

async function assertDeadLiveSession(opts: { tenantId: string; tag: string; memberships: { id: string; tag: string; name: string }[]; isMaster?: boolean }) {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return opts.memberships;
    },
    salesmanScopes: async function () {
      return [];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  const live = session({
    isMaster: !!opts.isMaster,
    tenantId: opts.tenantId,
    tenantCompanyTag: opts.tag,
    tenantName: opts.tag.toUpperCase(),
    tenantSelection: opts.tenantId,
    allowedTenantIds: [opts.tenantId].concat(
      opts.memberships.map(function (row) {
        return row.id;
      })
    ),
  });
  await assert.rejects(function () { return resolveTenantScope(live); }, assertSelectTenant);
  await assert.rejects(
    function () {
      return resolveTenantScope(session({ isMaster: true, tenantId: opts.tenantId, tenantCompanyTag: opts.tag }));
    },
    assertSelectTenant
  );
  setSessionAuthForTests(async function () {
    return { user: live };
  });
  await assert.rejects(function () { return loadSessionTenant(); }, assertSelectTenant);
  setSessionAuthForTests(async function () {
    return {
      user: {
        userId: USER_ID,
        username: "master",
        isMaster: true,
        tenantId: opts.tenantId,
        tenantCompanyTag: opts.tag,
        tenantName: opts.tag.toUpperCase(),
        allowedTenantIds: [opts.tenantId],
      },
    };
  });
  await assert.rejects(function () { return loadSessionTenant(); }, assertSelectTenant);
}

test("live session whose only tenant was deleted is treated as no tenant", async function () {
  await runWithFindActiveTenantForTests(
    async function () {
      return null;
    },
    async function () {
      await assertDeadLiveSession({ tenantId: CPG_ID, tag: "cpg", memberships: [] });
    }
  );
});

test("live session whose only tenant was deactivated is treated as no tenant", async function () {
  await runWithFindActiveTenantForTests(
    async function () {
      return null;
    },
    async function () {
      await assertDeadLiveSession({ tenantId: CPG_ID, tag: "cpg", memberships: [] });
    }
  );
});

test("live session on a deactivated tenant is 403 even when other memberships remain", async function () {
  await runWithFindActiveTenantForTests(
    async function (tenantId) {
      if (tenantId === CPG_ID) return null;
      return { id: tenantId, name: tenantId, slug: null, company_tag: tenantId, active: true };
    },
    async function () {
      await assertDeadLiveSession({
        tenantId: CPG_ID,
        tag: "cpg",
        memberships: [BF],
      });
    }
  );
});

test("live session on a deleted tenant is 403 even when other memberships remain", async function () {
  await runWithFindActiveTenantForTests(
    async function (tenantId) {
      if (tenantId === CPG_ID) return null;
      return { id: tenantId, name: tenantId, slug: null, company_tag: tenantId, active: true };
    },
    async function () {
      await assertDeadLiveSession({
        tenantId: CPG_ID,
        tag: "cpg",
        memberships: [BF],
      });
    }
  );
});

test("session tenant lookup is a single active + deleted_at IS NULL indexed read", function () {
  const src = readFileSync(new URL("./auth/activeSessionTenant.ts", import.meta.url), "utf8");
  assert.match(src, /AND active IS TRUE/);
  assert.match(src, /AND deleted_at IS NULL/);
  assert.match(src, /WHERE id = \$\{id\}::uuid/);
  assert.match(src, /runWithActiveTenantRequestCache/);
  assert.doesNotMatch(src, /canQueryActiveTenant/);
  assert.doesNotMatch(src, /indexOf\(["']@["']\)/);
  assert.match(src, /setFindActiveTenantForTests/);
  const sessionSrc = readFileSync(new URL("./auth/sessionTenant.ts", import.meta.url), "utf8");
  assert.match(sessionSrc, /function requireMasterAdminInner/);
  assert.match(sessionSrc, /runWithActiveTenantRequestCache/);
  assert.match(sessionSrc, /loadSessionTenant\(\)/);
  const scopeSrc = readFileSync(new URL("./tenant-scope.ts", import.meta.url), "utf8");
  assert.match(scopeSrc, /function requireApiTenantScopeInner/);
  assert.match(scopeSrc, /runWithActiveTenantRequestCache/);
});

test("requireApiTenantScope shares one live-tenant lookup with loadSessionTenant + resolveTenantScope", async function () {
  let lookups = 0;
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [CPG, BF];
    },
    salesmanScopes: async function () {
      return [];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  setSessionAuthForTests(async function () {
    return { user: session() };
  });
  await runWithFindActiveTenantForTests(
    async function (tenantId) {
      lookups += 1;
      return { id: tenantId, name: "CPG", slug: "cpg", company_tag: "cpg", active: true };
    },
    async function () {
      const api = await requireApiTenantScope(req("/api/kpis", "tenant=cpg"));
      assert.equal(api.ok, true);
    }
  );
  assert.equal(lookups, 1);
});

test("requireMasterAdmin shares the per-request cache and treats a dead JWT tenant as no tenant", async function () {
  let lookups = 0;
  setSessionAuthForTests(async function () {
    return {
      user: {
        userId: USER_ID,
        username: "master",
        isMaster: true,
        tenantId: CPG_ID,
        tenantCompanyTag: "cpg",
        tenantName: "CPG",
        allowedTenantIds: [CPG_ID],
      },
    };
  });
  await runWithFindActiveTenantForTests(
    async function () {
      lookups += 1;
      return null;
    },
    async function () {
      await runWithActiveTenantRequestCache(async function () {
        const gated = await requireMasterAdmin();
        assert.equal(gated.ok, true);
        if (gated.ok) assert.equal(gated.tenant, null);
        await assert.rejects(function () {
          return loadSessionTenant();
        }, assertSelectTenant);
      });
    }
  );
  assert.equal(lookups, 1);
});

test("tamper: out-of-access uuid or tag throws 403 Tenant is not in your memberships", async function () {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [CPG, BF];
    },
    salesmanScopes: async function () {
      return [];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  await assert.rejects(
    function () {
      return resolveTenantScope(session(), YB_ID);
    },
    function (e: unknown) {
      assert.ok(e instanceof TenantAuthError);
      assert.equal((e as TenantAuthError).status, 403);
      assert.equal((e as TenantAuthError).message, TENANT_NOT_IN_MEMBERSHIPS);
      return true;
    }
  );
  await assert.rejects(
    function () {
      return resolveTenantScope(session(), "yb");
    },
    function (e: unknown) {
      assert.ok(e instanceof TenantAuthError);
      assert.equal((e as TenantAuthError).status, 403);
      assert.equal((e as TenantAuthError).message, TENANT_NOT_IN_MEMBERSHIPS);
      return true;
    }
  );
});

test("salesman-per-tenant: null unrestricted, [] no rows, codes restrict", async function () {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [CPG, BF];
    },
    salesmanScopes: async function () {
      return [
        { userId: USER_ID, tenantId: CPG_ID, userType: "salesman", slsmanCodes: ["CT"] },
        { userId: USER_ID, tenantId: BF_ID, userType: "tenant_admin", slsmanCodes: [] },
      ];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  const scope = await resolveTenantScope(session({ tenantSelection: "all" }), null);
  assert.equal(scope.mode, "combined");
  assert.deepEqual(scope.salesmanByTenant.cpg, ["CT"]);
  assert.equal(scope.salesmanByTenant.bf, null);

  const empty = await resolveTenantScope(session(), CPG_ID);
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [CPG, BF];
    },
    salesmanScopes: async function () {
      return [{ userId: USER_ID, tenantId: CPG_ID, userType: "salesman", slsmanCodes: [] }];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  const none = await resolveTenantScope(session(), "cpg");
  assert.equal(none.mode, "single");
  assert.deepEqual(none.salesmanByTenant.cpg, []);
  void empty;
});

test("single-tenant users stay mode single", async function () {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [CPG];
    },
    salesmanScopes: async function () {
      return [];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  const scope = await resolveTenantScope(
    session({
      allowedTenantIds: [CPG_ID],
      tenantSelection: CPG_ID,
    }),
    null
  );
  assert.equal(scope.mode, "single");
  assert.deepEqual(scope.tenantTags, ["cpg"]);
  assert.equal(scope.demo, false);
});

test("Demo / forceDemo / Master stay single-tenant", async function () {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [CPG, BF];
    },
    salesmanScopes: async function () {
      return [];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  const demo = await resolveTenantScope(session({ forceDemo: true, username: "Demo" }), null);
  assert.equal(demo.mode, "single");
  assert.equal(demo.demo, true);
  assert.deepEqual(demo.tenantTags, ["cpg"]);
  assert.equal(demo.salesmanByTenant.cpg, null);

  const master = await resolveTenantScope(session({ isMaster: true, tenantSelection: null }), null);
  assert.equal(master.mode, "single");
  assert.equal(master.demo, false);
  assert.deepEqual(master.tenantTags, ["cpg"]);
});

test("sliceScopeToSingleTenant keeps that tenant's salesman list", function () {
  const combined = buildTenantScope({
    tenants: [CPG, BF],
    salesmanByTenant: { cpg: ["CT"], bf: null },
    mode: "combined",
  });
  const cpg = sliceScopeToSingleTenant(combined, "cpg");
  assert.equal(cpg.mode, "single");
  assert.deepEqual(cpg.tenantTags, ["cpg"]);
  assert.deepEqual(cpg.salesmanByTenant.cpg, ["CT"]);
  const packed = salesmanByTenantUnnest(cpg);
  assert.deepEqual(packed.tags, ["cpg"]);
  assert.equal(packed.needed, true);
  assert.deepEqual(packed.codesCsv, ["CT"]);
  const bf = sliceScopeToSingleTenant(combined, "bf");
  assert.deepEqual(bf.tenantTags, ["bf"]);
  assert.equal(bf.salesmanByTenant.bf, null);
  assert.equal(salesmanByTenantUnnest(bf).needed, false);
});

test("requireSingleTenantScope returns 400 Pick one tenant in combined mode", function () {
  const combined = buildTenantScope({ tenants: [CPG, BF] });
  const blocked = requireSingleTenantScope(combined);
  assert.equal(blocked.ok, false);
  if (!blocked.ok) {
    assert.equal(blocked.response.status, 400);
  }
  const single = buildTenantScope({ tenants: [CPG] });
  assert.equal(requireSingleTenantScope(single).ok, true);
});

test("SQL helpers throw on an empty tenant set and never NULL-escape", function () {
  assert.throws(
    function () {
      nteTenantInSql("h", "");
    },
    function (e: unknown) {
      assert.ok(e instanceof TenantAuthError);
      assert.equal((e as TenantAuthError).message, EMPTY_TENANT_SCOPE);
      return true;
    }
  );
  assert.throws(
    function () {
      uuidTenantInSql("t", "   ");
    },
    function (e: unknown) {
      return e instanceof TenantAuthError;
    }
  );
  assert.throws(
    function () {
      salesmanPredicateSql("h", { tenants: [], tenantTags: [] } as never, []);
    },
    function (e: unknown) {
      return e instanceof TenantAuthError;
    }
  );
  const sql = nteTenantInSql("h", "${scope.tenantTags}");
  assert.equal(sql, "TRIM(h.tenant_id::text) = ANY(${scope.tenantTags}::text[])");
  assert.equal(sql.toLowerCase().indexOf("is null") < 0, true);
  const params: unknown[] = [];
  const pred = salesmanPredicateSql(
    "h",
    buildTenantScope({
      tenants: [CPG, BF],
      salesmanByTenant: { cpg: ["CT"], bf: null },
    }),
    params
  );
  assert.match(pred, /EXISTS \(SELECT 1 FROM unnest/);
  assert.match(pred, /LOWER\(TRIM\(h\.slsman\)\)/);
  assert.equal(params.length, 3);
  assert.deepEqual(params[0], ["bf", "cpg"]);
  assert.deepEqual(params[1], [false, true]);
  const packed = salesmanByTenantUnnest(
    buildTenantScope({
      tenants: [CPG, BF],
      salesmanByTenant: { cpg: "44" as never, bf: ["18"] },
    })
  );
  const cpgPacked = packed.tags.indexOf("cpg");
  const bfPacked = packed.tags.indexOf("bf");
  assert.equal(packed.restricted[cpgPacked], true);
  assert.equal(packed.codesCsv[cpgPacked], "44");
  assert.equal(packed.restricted[bfPacked], true);
  assert.equal(packed.codesCsv[bfPacked], "18");
  const pgArray = salesmanByTenantUnnest(
    buildTenantScope({
      tenants: [CPG, BF],
      salesmanByTenant: { cpg: "{44,18}" as never, bf: '{"18"}' as never },
    })
  );
  assert.deepEqual(pgArray.codesCsv[pgArray.tags.indexOf("cpg")].split(",").sort(), ["18", "44"]);
  assert.equal(pgArray.codesCsv[pgArray.tags.indexOf("bf")], "18");
  const crossFrag = nteScopeFrag(
    "h",
    buildTenantScope({
      tenants: [CPG, BF],
      salesmanByTenant: { cpg: ["44"], bf: ["18"] },
    })
  );
  assert.equal(crossFrag.values.length, 4);
  assert.equal(
    (crossFrag.values as unknown[]).some(function (value) {
      return value === undefined;
    }),
    false
  );
  assert.deepEqual(params[2], ["", "CT"]);
  const skip = salesmanPredicateSql(
    "h",
    buildTenantScope({
      tenants: [CPG, BF],
      salesmanByTenant: { cpg: null, bf: null },
    }),
    []
  );
  assert.equal(skip, "");
});

test("legacy helpers fail-closed when combined; narrowed ?tenant= or jwt uuid is allowed", function () {
  const multi = session({ tenantSelection: "all", allowedTenantIds: [CPG_ID, BF_ID] });
  assert.equal(shouldBlockLegacyCombined(multi, req("/api/kpis")), true);
  assert.equal(shouldBlockLegacyCombined(multi, req("/api/kpis", "tenant=all")), true);
  assert.equal(shouldBlockLegacyCombined(multi, req("/api/kpis", "tenant=cpg")), false);
  assert.equal(shouldBlockLegacyCombined(session({ isMaster: true }), req("/api/kpis")), false);
  assert.equal(shouldBlockLegacyCombined(session({ forceDemo: true }), req("/api/kpis")), false);
  assert.equal(
    shouldBlockLegacyCombined(
      session({ allowedTenantIds: [CPG_ID], tenantSelection: CPG_ID }),
      req("/api/kpis")
    ),
    false
  );
  assert.equal(
    shouldBlockLegacyCombined(
      session({ tenantSelection: CPG_ID, allowedTenantIds: [CPG_ID, BF_ID] }),
      req("/api/kpis")
    ),
    false,
    "jwt CPG selection is single-tenant even without ?tenant="
  );
  assert.equal(isCombinedSafeLegacyPath(req("/api/ask/saved")), true);
  assert.equal(isCombinedSafeLegacyPath(req("/api/ask/saved/abc")), true);
  assert.equal(isCombinedSafeLegacyPath(req("/api/ask/schedules")), true);
  assert.equal(isCombinedSafeLegacyPath(req("/api/ask/schedules/abc")), true);
  assert.equal(isCombinedSafeLegacyPath(req("/api/kpis")), false);
  assert.equal(isCombinedSafeLegacyPath(undefined), false);
});

test("legacy requireApiTenant fail-closed: combined returns 400 Pick one tenant", async function () {
  const { requireApiTenant } = await import("./auth/sessionTenant");
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [CPG, BF];
    },
    salesmanScopes: async function () {
      return [];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  setSessionAuthForTests(async function () {
    return { user: session() };
  });
  const blocked = await requireApiTenant(req("/api/kpis"));
  assert.equal(blocked.ok, false);
  if (!blocked.ok) {
    assert.equal(blocked.response.status, 400);
    const body = await blocked.response.json();
    assert.equal(body.error, PICK_ONE_TENANT);
  }
  const narrowed = await requireApiTenant(req("/api/kpis", "tenant=cpg"));
  assert.equal(narrowed.ok, true);

  setSessionAuthForTests(async function () {
    return { user: session({ tenantSelection: CPG_ID }) };
  });
  const jwtPicked = await requireApiTenant(req("/api/kpis"));
  assert.equal(jwtPicked.ok, true, "jwt CPG selection must not 400 legacy routes");
});

test("requireApiTenantScope 403s a tampered tenant param and 400s Pick one tenant via helper", async function () {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [CPG, BF];
    },
    salesmanScopes: async function () {
      return [];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  setSessionAuthForTests(async function () {
    return { user: session() };
  });
  const tamper = await requireApiTenantScope(req("/api/kpis", "tenant=yb"));
  assert.equal(tamper.ok, false);
  if (!tamper.ok) {
    assert.equal(tamper.response.status, 403);
    const body = await tamper.response.json();
    assert.equal(body.error, TENANT_NOT_IN_MEMBERSHIPS);
  }
  const combined = await requireApiTenantScope(req("/api/kpis"));
  assert.equal(combined.ok, true);
  if (combined.ok) {
    assert.equal(combined.scope.mode, "combined");
    const write = requireSingleTenantScope(combined.scope);
    assert.equal(write.ok, false);
    if (!write.ok) {
      assert.equal(write.response.status, 400);
      const body = await write.response.json();
      assert.equal(body.error, PICK_ONE_TENANT);
    }
  }
});

test("findAccessibleTenant and requestedTenantFromRequest accept uuid or tag", function () {
  const tenants = [CPG, BF];
  assert.equal(findAccessibleTenant(tenants, "cpg")?.id, CPG_ID);
  assert.equal(findAccessibleTenant(tenants, CPG_ID)?.tag, "cpg");
  assert.equal(findAccessibleTenant(tenants, "yb"), null);
  assert.equal(requestedTenantFromRequest(req("/api/kpis", "tenant=bf")), "bf");
  assert.equal(requestedTenantFromRequest(req("/api/kpis", "_tenant=" + YB_ID)), YB_ID);
  assert.equal(requestedTenantFromRequest(req("/api/kpis", "tenant=all")), null);
});

test("repeated tenant selector params 403 unless the values are identical", function () {
  assert.deepEqual(requestTenantTokens(req("/api/kpis", "tenant=cpg&tenant=cpg")), ["cpg"]);
  assert.deepEqual(requestTenantTokens(req("/api/kpis", "tenant=CPG&tenant=cpg")), ["CPG"]);
  assert.equal(requestedTenantFromRequest(req("/api/kpis", "tenant=cpg&companyTag=cpg")), "cpg");
  assert.throws(
    function () {
      requestTenantTokens(req("/api/kpis", "tenant=cpg&tenant=ws"));
    },
    function (e: unknown) {
      assert.ok(e instanceof TenantAuthError);
      assert.equal((e as TenantAuthError).status, 403);
      assert.equal((e as TenantAuthError).message, TENANT_NOT_IN_MEMBERSHIPS);
      return true;
    }
  );
  assert.throws(
    function () {
      requestTenantTokens(req("/api/kpis", "tenant=cpg&tenant=bf"));
    },
    function (e: unknown) {
      assert.ok(e instanceof TenantAuthError);
      assert.equal((e as TenantAuthError).status, 403);
      return true;
    }
  );
  const keys = ["tenant", "tenantId", "companyTag", "_tenant"];
  for (let i = 0; i < keys.length; i++) {
    assert.throws(
      function () {
        requestTenantTokens(req("/api/kpis", keys[i] + "=cpg&" + keys[i] + "=ws"));
      },
      TenantAuthError
    );
  }
  assert.throws(
    function () {
      requestedTenantFromRequest(req("/api/kpis", "tenant=cpg&tenantId=" + YB_ID));
    },
    TenantAuthError
  );
  assert.throws(
    function () {
      tenantTokensFromUnknown({ tenant: "cpg", companyTag: "aa" });
    },
    TenantAuthError
  );
  assert.deepEqual(tenantTokensFromUnknown({ tenant: "cpg", tenantId: "cpg" }), ["cpg"]);
});

test("no ?tenant= falls back to jwt tenantSelection as single-tenant CPG", async function () {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [CPG, BF];
    },
    salesmanScopes: async function () {
      return [];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  const picked = session({ tenantSelection: CPG_ID, allowedTenantIds: [CPG_ID, BF_ID] });
  const scope = await resolveTenantScope(picked, null);
  assert.equal(scope.mode, "single");
  assert.deepEqual(scope.tenantTags, ["cpg"]);
  assert.deepEqual(scope.tenantIds, [CPG_ID]);

  setSessionAuthForTests(async function () {
    return { user: picked };
  });
  const api = await requireApiTenantScope(req("/api/kpis"));
  assert.equal(api.ok, true);
  if (api.ok) {
    assert.equal(api.scope.mode, "single");
    assert.deepEqual(api.scope.tenantTags, ["cpg"]);
  }

  const combined = await resolveTenantScope(session({ tenantSelection: "all" }), null);
  assert.equal(combined.mode, "combined");
  assert.deepEqual(combined.tenantTags, ["bf", "cpg"]);
});

test("Master leftover ?tenant= is not membership-gated and stays on the session tenant", async function () {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [CPG, BF];
    },
    salesmanScopes: async function () {
      return [];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  const master = session({ isMaster: true, tenantSelection: CPG_ID });
  const leftover = await resolveTenantScope(master, YB_ID);
  assert.equal(leftover.mode, "single");
  assert.deepEqual(leftover.tenantTags, ["cpg"]);
  const other = await resolveTenantScope(master, BF_ID);
  assert.deepEqual(other.tenantTags, ["cpg"]);
  const same = await resolveTenantScope(master, CPG_ID);
  assert.equal(same.mode, "single");
  assert.deepEqual(same.tenantTags, ["cpg"]);

  setSessionAuthForTests(async function () {
    return { user: master };
  });
  const api = await requireApiTenantScope(req("/api/gl/statements", "tenant=" + YB_ID));
  assert.equal(api.ok, true);
  if (api.ok) {
    assert.equal(api.scope.mode, "single");
    assert.deepEqual(api.scope.tenantTags, ["cpg"]);
  }
});

test("forceDemo ?tenant= of another membership stays on the JWT tenant", async function () {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [CPG, BF];
    },
    salesmanScopes: async function () {
      return [];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  const demo = session({
    forceDemo: true,
    username: "Demo",
    tenantId: CPG_ID,
    tenantCompanyTag: "cpg",
    tenantName: "CPG",
    tenantSelection: CPG_ID,
    allowedTenantIds: [CPG_ID, BF_ID],
  });
  await assertRequestTenantParams(demo, req("/api/kpis", "tenant=bf"));
  const switched = await resolveTenantScope(demo, "bf");
  assert.equal(switched.mode, "single");
  assert.deepEqual(switched.tenantTags, ["cpg"]);
  assert.equal(switched.primary.id, CPG_ID);
  const viaUuid = await resolveTenantScope(demo, BF_ID);
  assert.deepEqual(viaUuid.tenantTags, ["cpg"]);

  setSessionAuthForTests(async function () {
    return { user: demo };
  });
  const api = await requireApiTenantScope(req("/api/kpis", "tenant=bf"));
  assert.equal(api.ok, true);
  if (api.ok) {
    assert.equal(api.scope.mode, "single");
    assert.deepEqual(api.scope.tenantTags, ["cpg"]);
    assert.equal(api.scope.primary.id, CPG_ID);
  }
});

test("single-tenant user without ?tenant= stays on their own tenant", async function () {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [CPG];
    },
    salesmanScopes: async function () {
      return [];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  const only = session({
    isMaster: false,
    tenantSelection: null,
    tenantId: CPG_ID,
    allowedTenantIds: [CPG_ID],
  });
  const scope = await resolveTenantScope(only, null);
  assert.equal(scope.mode, "single");
  assert.deepEqual(scope.tenantTags, ["cpg"]);
  setSessionAuthForTests(async function () {
    return { user: only };
  });
  const api = await requireApiTenantScope(req("/api/gl/statements/bs"));
  assert.equal(api.ok, true);
  if (api.ok) {
    assert.equal(api.scope.mode, "single");
    assert.deepEqual(api.scope.tenantTags, ["cpg"]);
  }
});

test("querySalesmanScope ignores JWT assigned codes in combined mode", function () {
  const jwt = { mode: "forced" as const, userType: "salesman" as const, assignedCodes: ["18"] };
  const combined = buildTenantScope({
    tenants: [CPG, BF],
    salesmanByTenant: { cpg: ["18"], bf: null },
  });
  const skipped = querySalesmanScope(combined, jwt);
  assert.equal(skipped.mode, UNRESTRICTED_SALESMAN_SCOPE.mode);
  assert.deepEqual(skipped.assignedCodes, []);
  const single = buildTenantScope({
    tenants: [CPG],
    salesmanByTenant: { cpg: ["14"] },
  });
  const kept = querySalesmanScope(single, jwt);
  assert.equal(kept.mode, "forced");
  assert.deepEqual(kept.assignedCodes, ["14"], "selected tenant DB codes, not JWT 18");
  assert.deepEqual(salesmanScopeFromTenantScope(single).assignedCodes, ["14"]);
  const unrestricted = buildTenantScope({
    tenants: [BF],
    salesmanByTenant: { bf: null },
  });
  assert.equal(querySalesmanScope(unrestricted, jwt).mode, "unrestricted");
  const empty = buildTenantScope({
    tenants: [CPG],
    salesmanByTenant: { cpg: [] },
  });
  assert.equal(querySalesmanScope(empty).mode, "forced");
  assert.deepEqual(querySalesmanScope(empty).assignedCodes, []);
});

test("M1: missing DB row does not apply JWT codes to another tenant", async function () {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [CPG, BF];
    },
    salesmanScopes: async function () {
      return [{ userId: USER_ID, tenantId: CPG_ID, userType: "salesman", slsmanCodes: ["14"] }];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  const cpgJwt = session({
    userType: "salesman",
    slsmanCodes: ["14"],
    tenantId: CPG_ID,
    tenantCompanyTag: "cpg",
    tenantSelection: CPG_ID,
  });
  const bf = await resolveTenantScope(cpgJwt, BF_ID);
  assert.equal(bf.mode, "single");
  assert.equal(bf.salesmanByTenant.bf, null, "BF has no row: unrestricted, not CPG 14");
  const cpg = await resolveTenantScope(cpgJwt, CPG_ID);
  assert.deepEqual(cpg.salesmanByTenant.cpg, ["14"]);
});

function productAccessReaders(
  memberships: Array<{ id: string; tag: string; name: string }>,
  productsFor: (tenantId: string) => string[],
  salesmanScopes?: Array<{ userId: string; tenantId: string; userType: string; slsmanCodes: string[] }>
) {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return memberships;
    },
    salesmanScopes: async function () {
      return salesmanScopes || [];
    },
    scopeReadable: async function () {
      return true;
    },
    productAccess: async function (tenantId) {
      return productsFor(tenantId);
    },
  });
}

test("combined product access filters to entitled tenants instead of all-or-nothing 403", async function () {
  const combined = buildTenantScope({ tenants: [CPG, BF] });
  const jwtCrm = session({ allowedProducts: ["bi", "crm"] });
  productAccessReaders([CPG, BF], function (tenantId) {
    if (tenantId === CPG_ID) return ["bi", "crm"];
    if (tenantId === BF_ID) return ["bi"];
    return ["bi"];
  });
  assert.equal(await tenantScopeHasProductAccess(jwtCrm, combined, "crm"), true);
  assert.equal(await tenantScopeHasProductAccess(jwtCrm, combined, "bi"), true);
  const narrowedCrm = await narrowScopeByProductAccess(jwtCrm, combined, "crm");
  assert.ok(narrowedCrm);
  assert.deepEqual(narrowedCrm && narrowedCrm.scope.tenantIds, [CPG_ID]);
  assert.equal(narrowedCrm && narrowedCrm.scope.mode, "single");
  assert.deepEqual(narrowedCrm && narrowedCrm.excluded.map(function (row) { return row.tag; }), ["bf"]);
  assert.equal(tenantScopeIsSubset(combined, narrowedCrm!.scope), true);

  productAccessReaders([CPG, BF], function () {
    return ["bi", "crm"];
  });
  assert.equal(await tenantScopeHasProductAccess(jwtCrm, combined, "crm"), true);
  const allCrm = await narrowScopeByProductAccess(jwtCrm, combined, "crm");
  assert.equal(allCrm && allCrm.scope, combined);
  assert.deepEqual(allCrm && allCrm.excluded, []);

  const singleCpg = buildTenantScope({ tenants: [CPG] });
  productAccessReaders([CPG, BF], function () {
    return ["bi"];
  });
  assert.equal(
    await tenantScopeHasProductAccess(jwtCrm, singleCpg, "crm"),
    false,
    "single tenant uses productsByTenant or DB, not the JWT union"
  );

  setSessionAuthForTests(async function () {
    return { user: session({ tenantSelection: "all", allowedProducts: ["bi", "crm"] }) };
  });
  productAccessReaders([CPG, BF], function (tenantId) {
    if (tenantId === CPG_ID) return ["bi", "crm"];
    return ["bi"];
  });
  const mixedCrm = await requireApiTenantScope(req("/api/crm/accounts"));
  assert.equal(mixedCrm.ok, true, "combined CRM with one entitled tenant continues with reduced scope");
  if (mixedCrm.ok) {
    assert.deepEqual(mixedCrm.scope.tenantIds, [CPG_ID]);
    assert.equal(mixedCrm.scope.tenantTags.indexOf("bf"), -1);
    assert.equal(mixedCrm.productExclusions.length, 1);
    assert.equal(mixedCrm.productExclusions[0].name, "BF");
    assert.equal(mixedCrm.productExclusions[0].productLabel, "CRM");
  }

  productAccessReaders([CPG, BF], function () {
    return ["bi", "crm"];
  });
  const allowed = await requireApiTenantScope(req("/api/crm/accounts"));
  assert.equal(allowed.ok, true);
  if (allowed.ok) {
    assert.deepEqual(allowed.scope.tenantIds, [BF_ID, CPG_ID]);
    assert.deepEqual(allowed.productExclusions, []);
  }

  const masterOk = await tenantScopeHasProductAccess(session({ isMaster: true, allowedProducts: [] }), combined, "crm");
  assert.equal(masterOk, true);
});

test("combined mixed BI on/off reduces scope and never queries the excluded tenant_id", async function () {
  setSessionAuthForTests(async function () {
    return { user: session({ tenantSelection: "all", allowedProducts: ["bi"] }) };
  });
  productAccessReaders([CPG, BF, SS], function (tenantId) {
    if (tenantId === SS_ID) return [];
    return ["bi"];
  });
  const input = buildTenantScope({ tenants: [CPG, BF, SS] });
  const mixed = await requireApiTenantScope(req("/api/kpis"));
  assert.equal(mixed.ok, true);
  if (!mixed.ok) return;
  assert.equal(mixed.scope.mode, "combined");
  assert.deepEqual(mixed.scope.tenantTags, ["bf", "cpg"]);
  assert.deepEqual(mixed.scope.tenantIds, [BF_ID, CPG_ID]);
  assert.equal(mixed.scope.tenantIds.indexOf(SS_ID), -1);
  assert.equal(mixed.scope.tenantTags.indexOf("ss"), -1);
  assert.ok(!Object.prototype.hasOwnProperty.call(mixed.scope.salesmanByTenant, "ss"));
  assert.equal(tenantScopeIsSubset(input, mixed.scope), true);
  assert.equal(JSON.stringify(mixed.scope.tenantIds).indexOf(SS_ID), -1);
  const frag = nteScopeFrag("h", mixed.scope);
  const tags = frag.values[0] as string[];
  assert.deepEqual(tags, ["bf", "cpg"]);
  assert.equal(tags.indexOf("ss"), -1);
  assert.equal(mixed.productExclusions.length, 1);
  assert.equal(mixed.productExclusions[0].name, "Southern States");
  assert.equal(productExclusionNote(mixed.productExclusions[0]), "Southern States excluded: no BI access");
  const payload = withProductExclusions({ ok: true }, mixed.productExclusions);
  assert.equal(payload.excludedTenants[0].note, "Southern States excluded: no BI access");
});

test("combined all-off and single-tenant product-off still 403", async function () {
  setSessionAuthForTests(async function () {
    return { user: session({ tenantSelection: "all", allowedProducts: ["bi"] }) };
  });
  productAccessReaders([CPG, BF], function () {
    return [];
  });
  const allOff = await requireApiTenantScope(req("/api/kpis"));
  assert.equal(allOff.ok, false);
  if (!allOff.ok) assert.equal(allOff.response.status, 403);

  setSessionAuthForTests(async function () {
    return {
      user: session({
        tenantSelection: SS_ID,
        tenantId: SS_ID,
        tenantCompanyTag: "ss",
        allowedProducts: [],
        allowedTenantIds: [SS_ID],
      }),
    };
  });
  productAccessReaders([SS], function () {
    return [];
  });
  const singleOff = await requireApiTenantScope(req("/api/kpis", "tenant=ss"));
  assert.equal(singleOff.ok, false);
  if (!singleOff.ok) assert.equal(singleOff.response.status, 403);
});

test("CRM and Collections combined gates use the same product-scope narrowing", async function () {
  setSessionAuthForTests(async function () {
    return { user: session({ tenantSelection: "all", allowedProducts: ["bi", "crm", "collections"] }) };
  });
  productAccessReaders([CPG, BF], function (tenantId) {
    if (tenantId === CPG_ID) return ["bi", "crm", "collections"];
    return ["bi"];
  });
  const crm = await requireApiTenantScope(req("/api/crm/accounts"));
  assert.equal(crm.ok, true);
  if (crm.ok) {
    assert.deepEqual(crm.scope.tenantIds, [CPG_ID]);
    assert.equal(crm.productExclusions[0].productLabel, "CRM");
    assert.equal(productExclusionNote(crm.productExclusions[0]), "BF excluded: no CRM access");
  }
  const collections = await requireApiTenantScope(req("/api/collections/aging"));
  assert.equal(collections.ok, true);
  if (collections.ok) {
    assert.deepEqual(collections.scope.tenantIds, [CPG_ID]);
    assert.equal(collections.productExclusions[0].productLabel, "Collections");
    assert.equal(productExclusionNote(collections.productExclusions[0]), "BF excluded: no Collections access");
  }

  productAccessReaders([CPG, BF], function () {
    return ["bi"];
  });
  const crmOff = await requireApiTenantScope(req("/api/crm/accounts"));
  assert.equal(crmOff.ok, false);
  if (!crmOff.ok) assert.equal(crmOff.response.status, 403);
  const collectionsOff = await requireApiTenantScope(req("/api/collections/aging"));
  assert.equal(collectionsOff.ok, false);
  if (!collectionsOff.ok) assert.equal(collectionsOff.response.status, 403);
});

test("narrowScopeByProductAccess never widens and keeps salesmanByTenant on the reduced set", async function () {
  const input = buildTenantScope({
    tenants: [CPG, BF, SS],
    salesmanByTenant: { cpg: ["14"], bf: null, ss: ["99"] },
    mode: "combined",
  });
  productAccessReaders([CPG, BF, SS], function (tenantId) {
    if (tenantId === SS_ID) return [];
    return ["bi"];
  });
  const narrowed = await narrowScopeByProductAccess(session({ allowedProducts: ["bi"] }), input, "bi");
  assert.ok(narrowed);
  if (!narrowed) return;
  assert.equal(tenantScopeIsSubset(input, narrowed.scope), true);
  assert.deepEqual(narrowed.scope.tenantTags, ["bf", "cpg"]);
  assert.deepEqual(narrowed.scope.salesmanByTenant.cpg, ["14"]);
  assert.equal(narrowed.scope.salesmanByTenant.bf, null);
  assert.ok(!Object.prototype.hasOwnProperty.call(narrowed.scope.salesmanByTenant, "ss"));
  assert.equal(narrowed.scope.tenants.length < input.tenants.length, true);
  const fakeWider = buildTenantScope({ tenants: [CPG, BF, SS, { id: YB_ID, tag: "yb", name: "Y&B" }] });
  assert.equal(tenantScopeIsSubset(input, fakeWider), false);
});

test("GL lock and salesman scope stay unchanged beside the product filter", async function () {
  const { applyGlTenantGate } = await import("./glScope");
  const mixedGl = applyGlTenantGate(
    buildTenantScope({
      tenants: [CPG, BF],
      salesmanByTenant: { cpg: ["14"], bf: null },
      mode: "combined",
    })
  );
  assert.ok(mixedGl);
  assert.deepEqual(mixedGl && mixedGl.tenantTags, ["bf"]);
  assert.equal(mixedGl && mixedGl.salesmanByTenant.bf, null);
  const locked = applyGlTenantGate(
    buildTenantScope({
      tenants: [CPG, BF],
      salesmanByTenant: { cpg: ["44"], bf: ["18"] },
      mode: "combined",
    })
  );
  assert.equal(locked, null);

  setSessionAuthForTests(async function () {
    return {
      user: session({
        tenantSelection: "all",
        userType: "tenant_admin",
        slsmanCodes: [],
        allowedProducts: ["bi"],
      }),
    };
  });
  productAccessReaders(
    [CPG, BF, SS],
    function (tenantId) {
      if (tenantId === SS_ID) return [];
      return ["bi"];
    },
    [
      { userId: USER_ID, tenantId: CPG_ID, userType: "salesman", slsmanCodes: ["14"] },
      { userId: USER_ID, tenantId: BF_ID, userType: "tenant_admin", slsmanCodes: [] },
      { userId: USER_ID, tenantId: SS_ID, userType: "salesman", slsmanCodes: ["99"] },
    ]
  );
  const combined = await requireApiTenantScope(req("/api/kpis"));
  assert.equal(combined.ok, true);
  if (!combined.ok) return;
  assert.deepEqual(combined.scope.salesmanByTenant.cpg, ["14"], "combined CPG must stay 14 after product filter");
  assert.equal(combined.scope.salesmanByTenant.bf, null, "combined BF tenant_admin stays unrestricted");
  assert.ok(!Object.prototype.hasOwnProperty.call(combined.scope.salesmanByTenant, "ss"));
});

const PAIR_CATALOG = [
  { slsman: "14", name: "CPG Fourteen", tenantTag: "cpg" },
  { slsman: "14", name: "BF Fourteen", tenantTag: "bf" },
  { slsman: "18", name: "BF Eighteen", tenantTag: "bf" },
];

test("narrowScopeBySalesmanSelection keeps (tenant, code) pairs and 403s tampers", function () {
  const combined = buildTenantScope({
    tenants: [CPG, BF],
    salesmanByTenant: { cpg: ["14"], bf: ["18"] },
  });
  const both = narrowScopeBySalesmanSelection(combined, ["cpg:14", "bf:18"], PAIR_CATALOG);
  assert.deepEqual(both.salesmanByTenant.cpg, ["14"]);
  assert.deepEqual(both.salesmanByTenant.bf, ["18"]);
  assert.equal(both.cacheKey, combined.cacheKey);

  const cpgOnly = narrowScopeBySalesmanSelection(combined, "cpg:14", PAIR_CATALOG);
  assert.deepEqual(cpgOnly.salesmanByTenant.cpg, ["14"]);
  assert.deepEqual(cpgOnly.salesmanByTenant.bf, []);

  const bare = narrowScopeBySalesmanSelection(combined, "14", PAIR_CATALOG);
  assert.deepEqual(bare.salesmanByTenant.cpg, ["14"]);
  assert.deepEqual(bare.salesmanByTenant.bf, []);

  const cpgSel = narrowScopeBySalesmanSelection(combined, "cpg:14", PAIR_CATALOG);
  const bfSel = narrowScopeBySalesmanSelection(
    buildTenantScope({ tenants: [CPG, BF], salesmanByTenant: { cpg: null, bf: null } }),
    "bf:14",
    PAIR_CATALOG
  );
  assert.notEqual(cpgSel.cacheKey, bfSel.cacheKey);

  assert.throws(
    function () {
      narrowScopeBySalesmanSelection(combined, "bf:14", PAIR_CATALOG);
    },
    function (e: unknown) {
      assert.ok(e instanceof TenantAuthError);
      assert.equal((e as TenantAuthError).status, 403);
      assert.equal((e as TenantAuthError).message, SALESMAN_NOT_IN_SCOPE);
      return true;
    }
  );
  assert.throws(
    function () {
      narrowScopeBySalesmanSelection(combined, "aa:1", PAIR_CATALOG);
    },
    function (e: unknown) {
      assert.ok(e instanceof TenantAuthError);
      assert.equal((e as TenantAuthError).status, 403);
      assert.equal((e as TenantAuthError).message, TENANT_NOT_IN_MEMBERSHIPS);
      return true;
    }
  );
  assert.throws(
    function () {
      narrowScopeBySalesmanSelection(combined, "cpg:", PAIR_CATALOG);
    },
    function (e: unknown) {
      assert.ok(e instanceof TenantAuthError);
      assert.equal((e as TenantAuthError).status, 400);
      assert.equal((e as TenantAuthError).message, INVALID_SALESMAN);
      return true;
    }
  );

  const zeroCpg = buildTenantScope({
    tenants: [CPG, BF],
    salesmanByTenant: { cpg: [], bf: ["18"] },
  });
  assert.throws(
    function () {
      narrowScopeBySalesmanSelection(zeroCpg, "cpg:14", PAIR_CATALOG);
    },
    function (e: unknown) {
      assert.ok(e instanceof TenantAuthError);
      assert.equal((e as TenantAuthError).status, 403);
      return true;
    }
  );
  assert.equal(narrowScopeBySalesmanSelection(combined, [], PAIR_CATALOG), combined);
  assert.deepEqual(narrowScopeBySalesmanSelection(combined, "all", PAIR_CATALOG).salesmanByTenant, combined.salesmanByTenant);
});

test("narrowScopeBySalesmanSelection resolves in-scope names and 403s names whose code is out of scope", function () {
  const combined = buildTenantScope({
    tenants: [CPG, BF],
    salesmanByTenant: { cpg: ["14"], bf: ["18"] },
  });
  const byName = narrowScopeBySalesmanSelection(combined, "CPG Fourteen", PAIR_CATALOG);
  assert.deepEqual(byName.salesmanByTenant.cpg, ["14"]);
  assert.deepEqual(byName.salesmanByTenant.bf, []);

  const pairName = narrowScopeBySalesmanSelection(combined, "cpg:CPG Fourteen", PAIR_CATALOG);
  assert.deepEqual(pairName.salesmanByTenant.cpg, ["14"]);
  assert.deepEqual(pairName.salesmanByTenant.bf, []);

  const bfName = narrowScopeBySalesmanSelection(combined, "BF Eighteen", PAIR_CATALOG);
  assert.deepEqual(bfName.salesmanByTenant.cpg, []);
  assert.deepEqual(bfName.salesmanByTenant.bf, ["18"]);

  assert.throws(
    function () {
      narrowScopeBySalesmanSelection(combined, "BF Fourteen", PAIR_CATALOG);
    },
    function (e: unknown) {
      assert.ok(e instanceof TenantAuthError);
      assert.equal((e as TenantAuthError).status, 403);
      assert.equal((e as TenantAuthError).message, SALESMAN_NOT_IN_SCOPE);
      return true;
    }
  );
  assert.throws(
    function () {
      narrowScopeBySalesmanSelection(combined, "cpg:BF Eighteen", PAIR_CATALOG);
    },
    function (e: unknown) {
      assert.ok(e instanceof TenantAuthError);
      assert.equal((e as TenantAuthError).status, 403);
      assert.equal((e as TenantAuthError).message, SALESMAN_NOT_IN_SCOPE);
      return true;
    }
  );
  assert.throws(
    function () {
      narrowScopeBySalesmanSelection(combined, "Nobody", PAIR_CATALOG);
    },
    function (e: unknown) {
      assert.ok(e instanceof TenantAuthError);
      assert.equal((e as TenantAuthError).status, 403);
      return true;
    }
  );
});

test("applySalesmanSelectionToScope loads the catalog for restricted name tokens", async function () {
  const combined = buildTenantScope({
    tenants: [CPG, BF],
    salesmanByTenant: { cpg: ["14"], bf: ["18"] },
  });
  setTenantScopeReadersForTests({
    salesmanCatalog: async function () {
      return PAIR_CATALOG.slice();
    },
  });
  try {
    const byName = await applySalesmanSelectionToScope(combined, "CPG Fourteen");
    assert.deepEqual(byName.salesmanByTenant.cpg, ["14"]);
    assert.deepEqual(byName.salesmanByTenant.bf, []);
    const pairName = await applySalesmanSelectionToScope(combined, "bf:BF Eighteen");
    assert.deepEqual(pairName.salesmanByTenant.cpg, []);
    assert.deepEqual(pairName.salesmanByTenant.bf, ["18"]);
    await assert.rejects(
      function () {
        return applySalesmanSelectionToScope(combined, "BF Fourteen");
      },
      function (e: unknown) {
        assert.ok(e instanceof TenantAuthError);
        assert.equal((e as TenantAuthError).status, 403);
        return true;
      }
    );
  } finally {
    setTenantScopeReadersForTests(null);
  }
});

test("combined filter options keep CPG 14 and BF 14 as separate labeled pairs", function () {
  const combined = buildTenantScope({
    tenants: [CPG, BF],
    salesmanByTenant: { cpg: ["14"], bf: ["18"] },
  });
  const opts = buildSalesmanFilterOptions(combined, [
    { tenant_tag: "cpg", value: "14", label: "CPG Fourteen" },
    { tenant_tag: "bf", value: "14", label: "BF Fourteen" },
    { tenant_tag: "bf", value: "18", label: "BF Eighteen" },
  ]);
  assert.deepEqual(
    opts.map(function (row) {
      return row.value;
    }),
    ["cpg:14", "bf:18"]
  );
  assert.match(opts[0].label, /^CPG \u2013 14/);
  assert.match(formatSalesmanPairLabel("cpg", "14", "CPG Fourteen"), /^CPG \u2013 14/);
  const unrestricted = buildTenantScope({
    tenants: [CPG, BF],
    salesmanByTenant: { cpg: null, bf: null },
  });
  const all = buildSalesmanFilterOptions(unrestricted, [
    { tenant_tag: "cpg", value: "14", label: "CPG Fourteen" },
    { tenant_tag: "bf", value: "14", label: "BF Fourteen" },
  ]);
  assert.equal(all.length, 2);
  assert.equal(all[0].value, "cpg:14");
  assert.equal(all[1].value, "bf:14");
  const single = buildSalesmanFilterOptions(buildTenantScope({ tenants: [CPG], salesmanByTenant: { cpg: ["14"] } }), [
    { tenant_tag: "cpg", value: "14", label: "CPG Fourteen" },
  ]);
  assert.equal(single[0].value, "14");
  assert.equal(single[0].label, "CPG Fourteen");
});

test("combined restricted UI assigned codes are bf:18,cpg:44; mixed omits a pair csv", function () {
  const restricted = salesmanUiFromTenantScope(
    buildTenantScope({
      tenants: [CPG, BF],
      salesmanByTenant: { cpg: ["44"], bf: ["18"] },
    })
  );
  assert.equal(restricted.salesmanUserType, "salesman");
  assert.deepEqual(restricted.salesmanAssignedCodes, ["bf:18", "cpg:44"]);
  const mixed = salesmanUiFromTenantScope(
    buildTenantScope({
      tenants: [CPG, BF],
      salesmanByTenant: { cpg: ["14"], bf: null },
    })
  );
  assert.equal(mixed.salesmanUserType, "tenant_admin");
});

function briefReq(path: string, actor: Parameters<typeof internalBriefRequest>[3]) {
  return internalBriefRequest(new Request("http://cron.local" + path), path, "yb", actor);
}

test("requireApiTenantScope internal: restricted salesman is scoped to that salesman's codes", async function () {
  const actor = internalBriefActorFromSession({
    userType: "salesman",
    slsmanCodes: ["CT", "H"],
  });
  const gated = await requireApiTenantScope(briefReq("/api/kpis", actor));
  assert.equal(gated.ok, true);
  if (!gated.ok) return;
  assert.equal(gated.tenant, null);
  assert.deepEqual(gated.scope.salesmanByTenant.yb, ["CT", "H"]);
  const salesman = querySalesmanScope(gated.scope);
  assert.equal(salesman.mode, "forced");
  assert.deepEqual(salesman.assignedCodes, ["CT", "H"]);
});

test("requireApiTenantScope internal: company-level actor is tenant-wide; missing actor fails closed", async function () {
  const company = await requireApiTenantScope(briefReq("/api/kpis", COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR));
  assert.equal(company.ok, true);
  if (!company.ok) return;
  assert.equal(company.scope.salesmanByTenant.yb, null);
  assert.equal(querySalesmanScope(company.scope).mode, UNRESTRICTED_SALESMAN_SCOPE.mode);

  const missing = await requireApiTenantScope(briefReq("/api/kpis", null));
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.response.status, 403);

  const failClosed = await requireApiTenantScope(briefReq("/api/kpis", FAIL_CLOSED_INTERNAL_BRIEF_ACTOR));
  assert.equal(failClosed.ok, true);
  if (!failClosed.ok) return;
  assert.deepEqual(failClosed.scope.salesmanByTenant.yb, []);
  assert.equal(querySalesmanScope(failClosed.scope).mode, FAIL_CLOSED_SALESMAN_SCOPE.mode);
});

test("mixed tenant_admin + salesman: session path is tenant-wide in admin tenant and salesman-only in the other", async function () {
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
  setSessionAuthForTests(async function () {
    return {
      user: session({
        userType: "tenant_admin",
        slsmanCodes: [],
        tenantSelection: "all",
      }),
    };
  });
  const salesmanTenant = await requireApiTenantScope(req("/api/kpis", "tenant=cpg"));
  assert.equal(salesmanTenant.ok, true);
  if (!salesmanTenant.ok) return;
  assert.deepEqual(salesmanTenant.scope.salesmanByTenant.cpg, ["14"]);
  assert.equal(querySalesmanScope(salesmanTenant.scope).mode, "forced");

  const adminTenant = await requireApiTenantScope(req("/api/kpis", "tenant=bf"));
  assert.equal(adminTenant.ok, true);
  if (!adminTenant.ok) return;
  assert.equal(adminTenant.scope.salesmanByTenant.bf, null);
  assert.equal(querySalesmanScope(adminTenant.scope).mode, UNRESTRICTED_SALESMAN_SCOPE.mode);

  const combined = await requireApiTenantScope(req("/api/kpis"));
  assert.equal(combined.ok, true);
  if (!combined.ok) return;
  assert.equal(combined.scope.mode, "combined");
  assert.deepEqual(combined.scope.salesmanByTenant.cpg, ["14"], "combined CPG must stay 14, never tenant-wide");
  assert.equal(combined.scope.salesmanByTenant.bf, null, "combined BF tenant_admin is unrestricted");
  const packed = salesmanByTenantUnnest(combined.scope);
  const cpgIdx = packed.tags.indexOf("cpg");
  const bfIdx = packed.tags.indexOf("bf");
  assert.equal(packed.restricted[cpgIdx], true);
  assert.equal(packed.codesCsv[cpgIdx], "14");
  assert.equal(packed.restricted[bfIdx], false);
  assert.equal(packed.codesCsv[bfIdx], "");
  const frag = nteScopeFrag("h", combined.scope);
  const cpgSql = (frag.values[1] as string[]).indexOf("cpg");
  const bfSql = (frag.values[1] as string[]).indexOf("bf");
  assert.equal((frag.values[2] as boolean[])[cpgSql], true);
  assert.equal((frag.values[3] as string[])[cpgSql], "14");
  assert.equal((frag.values[2] as boolean[])[bfSql], false);
  assert.equal((frag.values[3] as string[])[bfSql], "");
});

test("requireApiTenant peek ignores salesman-scope header on non-internal requests", async function () {
  const { requireApiTenant } = await import("./auth/sessionTenant");
  const yb = { id: YB_ID, tag: "yb", name: "Y&B" };
  bindRequestTenantScope({
    scope: buildTenantScope({ tenants: [yb], salesmanByTenant: { yb: null }, mode: "single" }),
    tenant: null,
  });
  const encoded = encodeInternalBriefSalesmanScope(
    internalBriefActorFromSession({ userType: "salesman", slsmanCodes: ["CT", "H"] })
  );
  const withActor = await requireApiTenant(
    new Request("http://ask.local/api/kpis", {
      headers: encoded ? { [INTERNAL_BRIEF_SALESMAN_SCOPE_HEADER]: encoded } : {},
    })
  );
  assert.equal(withActor.ok, true);
  if (!withActor.ok) return;
  assert.equal(withActor.salesmanScope.mode, UNRESTRICTED_SALESMAN_SCOPE.mode, "ask.local must ignore actor header");

  const missing = await requireApiTenant(new Request("http://ask.local/api/kpis"));
  assert.equal(missing.ok, true);
  if (!missing.ok) return;
  assert.equal(missing.salesmanScope.mode, UNRESTRICTED_SALESMAN_SCOPE.mode);
});

test("internal owner with no memberships is 403, not JWT tenant-wide", async function () {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [];
    },
    salesmanScopes: async function () {
      return [];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  const actor = {
    kind: "user" as const,
    userId: USER_ID,
    userType: "tenant_admin",
    slsmanCodes: [],
  };
  const gated = await requireApiTenantScope(briefReq("/api/kpis", actor));
  assert.equal(gated.ok, false, "empty memberships must not JWT-fallback tenant-wide");
  if (!gated.ok) {
    assert.equal(gated.response.status, 403);
    const body = await gated.response.json();
    assert.equal(body.error, "Forbidden");
  }
});

test("dashboards render exactly one product-exclusion note; sidebar does not", function () {
  const pages = [
    "app/ar-ap-dash/open/page.tsx",
    "app/invoice-dash/overview/page.tsx",
    "app/components/CollectionsAgingCards.tsx",
  ];
  const note = readFileSync("app/components/ProductExclusionNote.tsx", "utf8");
  assert.match(note, /excluded: no /);
  assert.match(note, /data-testid="product-exclusion-note"/);

  const sidebar = readFileSync("app/components/Sidebar.tsx", "utf8");
  assert.equal(sidebar.indexOf("ProductExclusionNote"), -1);
  assert.equal(sidebar.indexOf("excludedTenants"), -1);

  for (let i = 0; i < pages.length; i++) {
    const src = readFileSync(pages[i], "utf8");
    const renders = src.match(/<ProductExclusionNote\b/g);
    assert.equal(renders && renders.length, 1, pages[i] + " must render exactly one note");
    assert.match(src, /excludedTenants/);
  }

  const apis = [
    "app/api/kpis/route.ts",
    "app/api/ar/open/route.ts",
    "app/api/filters/route.ts",
    "app/api/collections/aging/route.ts",
  ];
  for (let i = 0; i < apis.length; i++) {
    assert.match(readFileSync(apis[i], "utf8"), /withProductExclusions/);
  }
});

test("single-tenant product check uses that tenant's flags, not the JWT union", async function () {
  const jwtUnion = session({
    tenantId: CPG_ID,
    tenantSelection: CPG_ID,
    allowedProducts: ["bi", "crm", "collections"],
    productsByTenant: { [CPG_ID]: ["bi"], [BF_ID]: ["bi", "crm", "collections"] },
  });
  const singleCpg = buildTenantScope({ tenants: [CPG] });
  assert.equal(await tenantScopeHasProductAccess(jwtUnion, singleCpg, "crm"), false);
  assert.equal(await tenantScopeHasProductAccess(jwtUnion, singleCpg, "bi"), true);

  const singleBf = buildTenantScope({ tenants: [BF] });
  const jwtBfOff = session({
    tenantId: CPG_ID,
    tenantSelection: BF_ID,
    allowedProducts: ["bi", "crm"],
    productsByTenant: { [CPG_ID]: ["bi", "crm"], [BF_ID]: [] },
  });
  assert.equal(await tenantScopeHasProductAccess(jwtBfOff, singleBf, "bi"), false);
});

test("legacy requireApiTenant ?tenant=B uses B product flags", async function () {
  const { requireApiTenant } = await import("./auth/sessionTenant");
  productAccessReaders([CPG, BF], function (tenantId) {
    if (tenantId === BF_ID) return [];
    return ["bi"];
  });
  setSessionAuthForTests(async function () {
    return {
      user: session({
        tenantSelection: "all",
        allowedProducts: ["bi"],
        productsByTenant: { [CPG_ID]: ["bi"], [BF_ID]: [] },
        allowedTenantIds: [CPG_ID, BF_ID],
      }),
    };
  });
  const bfOff = await requireApiTenant(req("/api/kpis", "tenant=bf"));
  assert.equal(bfOff.ok, false);
  if (!bfOff.ok) assert.equal(bfOff.response.status, 403);

  const cpgOn = await requireApiTenant(req("/api/kpis", "tenant=cpg"));
  assert.equal(cpgOn.ok, true);
});

test("All-mode API product check uses the union of product flags, not the primary tenant only", async function () {
  const { sessionTenantAllowsProduct } = await import("./auth/sessionTenant");
  const primaryOff = session({
    tenantId: BF_ID,
    tenantCompanyTag: "bf",
    tenantName: "BF",
    tenantSelection: "all",
    allowedProducts: ["bi", "collections"],
    productsByTenant: { [BF_ID]: [], [CPG_ID]: ["bi", "collections"] },
    allowedTenantIds: [BF_ID, CPG_ID],
  });
  assert.equal(await sessionTenantAllowsProduct(primaryOff, "bi"), true);
  assert.equal(await sessionTenantAllowsProduct(primaryOff, "collections"), true);
  assert.equal(await sessionTenantAllowsProduct(primaryOff, "crm"), false);

  const allOff = session({
    tenantId: BF_ID,
    tenantCompanyTag: "bf",
    tenantName: "BF",
    tenantSelection: "all",
    allowedProducts: [],
    productsByTenant: { [BF_ID]: [], [CPG_ID]: [] },
    allowedTenantIds: [BF_ID, CPG_ID],
  });
  assert.equal(await sessionTenantAllowsProduct(allOff, "bi"), false);

  const singlePrimaryOff = session({
    tenantId: BF_ID,
    tenantCompanyTag: "bf",
    tenantName: "BF",
    tenantSelection: BF_ID,
    allowedProducts: ["bi"],
    productsByTenant: { [BF_ID]: [], [CPG_ID]: ["bi"] },
    allowedTenantIds: [BF_ID, CPG_ID],
  });
  assert.equal(await sessionTenantAllowsProduct(singlePrimaryOff, "bi"), false);
});

test("Collections writes in All require Pick one tenant even if narrowing leaves one tenant", async function () {
  const combined = session({ tenantSelection: "all" });
  const blocked = requireExplicitTenantForWrite(combined, req("/api/collections/promises"));
  assert.equal(blocked.ok, false);
  if (!blocked.ok) {
    assert.equal(blocked.response.status, 400);
    const body = await blocked.response.json();
    assert.equal(body.error, PICK_ONE_TENANT);
  }
  const explicit = requireExplicitTenantForWrite(combined, req("/api/collections/promises", "tenant=cpg"));
  assert.equal(explicit.ok, true);
  const picked = requireExplicitTenantForWrite(session({ tenantSelection: CPG_ID }), req("/api/collections/promises"));
  assert.equal(picked.ok, true);

  const letterAuth = readFileSync("app/lib/collections/letterAuth.ts", "utf8");
  assert.match(letterAuth, /requireExplicitTenantForWrite/);
  const tasks = readFileSync("app/api/collections/tasks/route.ts", "utf8");
  assert.match(tasks, /requireExplicitTenantForWrite/);
});

test("requireExplicitTenantForWrite ?tenant= is allowed only for a member tenant after requireApiTenantScope", async function () {
  productAccessReaders([CPG, BF], function () {
    return ["bi", "collections"];
  });
  setSessionAuthForTests(async function () {
    return {
      user: session({
        tenantSelection: "all",
        allowedProducts: ["bi", "collections"],
        productsByTenant: { [CPG_ID]: ["bi", "collections"], [BF_ID]: ["bi", "collections"] },
        allowedTenantIds: [CPG_ID, BF_ID],
      }),
    };
  });

  const memberReq = req("/api/collections/tasks", "tenant=cpg");
  const memberScope = await requireApiTenantScope(memberReq);
  assert.equal(memberScope.ok, true);
  const memberWrite = requireExplicitTenantForWrite(memberScope.ok ? memberScope.tenant : null, memberReq);
  assert.equal(memberWrite.ok, true);

  const foreignReq = req("/api/collections/tasks", "tenant=yb");
  const foreignScope = await requireApiTenantScope(foreignReq);
  assert.equal(foreignScope.ok, false);
  if (!foreignScope.ok) {
    assert.equal(foreignScope.response.status, 403);
    const foreignBody = await foreignScope.response.json();
    assert.equal(foreignBody.error, TENANT_NOT_IN_MEMBERSHIPS);
  }
  const foreignWriteAlone = requireExplicitTenantForWrite(session({ tenantSelection: "all" }), foreignReq);
  assert.equal(foreignWriteAlone.ok, true, "helper alone accepts any ?tenant=; scope must run first");

  const allReq = req("/api/collections/tasks");
  const allScope = await requireApiTenantScope(allReq);
  assert.equal(allScope.ok, true);
  const allWrite = requireExplicitTenantForWrite(allScope.ok ? allScope.tenant : null, allReq);
  assert.equal(allWrite.ok, false);
  if (!allWrite.ok) {
    assert.equal(allWrite.response.status, 400);
    const allBody = await allWrite.response.json();
    assert.equal(allBody.error, PICK_ONE_TENANT);
  }
});

test("combined salesman codes stay keyed per tenant and are never merged", async function () {
  const scope = buildTenantScope({
    tenants: [CPG, BF],
    salesmanByTenant: { cpg: ["44"], bf: ["18"] },
    mode: "combined",
  });
  assert.deepEqual(scope.salesmanByTenant.cpg, ["44"]);
  assert.deepEqual(scope.salesmanByTenant.bf, ["18"]);
  assert.equal(JSON.stringify(scope.salesmanByTenant.cpg).indexOf("18"), -1);
  assert.equal(JSON.stringify(scope.salesmanByTenant.bf).indexOf("44"), -1);
});

test("restricted rep stays locked to own codes per tenant under All; single-tenant restricted user is unchanged", async function () {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [CPG, BF];
    },
    salesmanScopes: async function () {
      return [
        { userId: USER_ID, tenantId: CPG_ID, userType: "salesman", slsmanCodes: ["44"] },
        { userId: USER_ID, tenantId: BF_ID, userType: "salesman", slsmanCodes: ["18"] },
      ];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  setSessionAuthForTests(async function () {
    return {
      user: session({
        userType: "salesman",
        slsmanCodes: ["18"],
        tenantSelection: "all",
        tenantId: BF_ID,
        tenantCompanyTag: "bf",
      }),
    };
  });
  const all = await requireApiTenantScope(req("/api/filters"));
  assert.equal(all.ok, true);
  if (!all.ok) return;
  assert.equal(all.scope.mode, "combined");
  assert.deepEqual(all.scope.salesmanByTenant.bf, ["18"]);
  assert.deepEqual(all.scope.salesmanByTenant.cpg, ["44"]);
  assert.equal(JSON.stringify(all.scope.salesmanByTenant.bf).indexOf("44"), -1);
  assert.equal(JSON.stringify(all.scope.salesmanByTenant.cpg).indexOf("18"), -1);
  const packed = salesmanByTenantUnnest(all.scope);
  const bfIdx = packed.tags.indexOf("bf");
  const cpgIdx = packed.tags.indexOf("cpg");
  assert.equal(packed.codesCsv[bfIdx], "18");
  assert.equal(packed.codesCsv[cpgIdx], "44");

  const cpgOnly = await requireApiTenantScope(req("/api/filters", "tenant=cpg"));
  assert.equal(cpgOnly.ok, true);
  if (!cpgOnly.ok) return;
  assert.equal(cpgOnly.scope.mode, "single");
  assert.deepEqual(cpgOnly.scope.salesmanByTenant.cpg, ["44"]);
  assert.ok(!Object.prototype.hasOwnProperty.call(cpgOnly.scope.salesmanByTenant, "bf"));

  setTenantScopeReadersForTests({
    memberships: async function () {
      return [CPG];
    },
    salesmanScopes: async function () {
      return [{ userId: USER_ID, tenantId: CPG_ID, userType: "salesman", slsmanCodes: ["44"] }];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  setSessionAuthForTests(async function () {
    return {
      user: session({
        userType: "salesman",
        slsmanCodes: ["44"],
        tenantSelection: CPG_ID,
        tenantId: CPG_ID,
        tenantCompanyTag: "cpg",
        allowedTenantIds: [CPG_ID],
        productsByTenant: { [CPG_ID]: ["bi"] },
      }),
    };
  });
  const single = await requireApiTenantScope(req("/api/filters"));
  assert.equal(single.ok, true);
  if (!single.ok) return;
  assert.equal(single.scope.mode, "single");
  assert.deepEqual(single.scope.tenantTags, ["cpg"]);
  assert.deepEqual(single.scope.salesmanByTenant.cpg, ["44"]);
});
