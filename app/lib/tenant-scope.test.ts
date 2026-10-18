import test from "node:test";
import assert from "node:assert/strict";
import { setSessionAuthForTests, TenantAuthError } from "./auth/sessionTenant";
import {
  buildTenantScope,
  findAccessibleTenant,
  nteTenantInSql,
  requestedTenantFromRequest,
  requireApiTenantScope,
  requireSingleTenantScope,
  resolveTenantScope,
  salesmanPredicateSql,
  setTenantScopeReadersForTests,
  shouldBlockLegacyCombined,
  tenantScopeCacheKey,
  uuidTenantInSql,
  EMPTY_TENANT_SCOPE,
  PICK_ONE_TENANT,
  TENANT_NOT_IN_MEMBERSHIPS,
} from "./tenant-scope";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const BF_ID = "22222222-2222-2222-2222-222222222222";
const YB_ID = "33333333-3333-3333-3333-333333333333";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

const CPG = { id: CPG_ID, tag: "cpg", name: "CPG" };
const BF = { id: BF_ID, tag: "bf", name: "BF" };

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
  assert.match(pred, /TRUE/);
  assert.match(pred, /TRIM\(h\.slsman\) = ANY/);
  assert.equal(params.length, 3);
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
