/**
 * Revoke-after-login: live memberships (not the JWT) decide tenant scope.
 * Empty live set is 403. Partial revoke drops only that tenant. Normal
 * sessions stay 200. Deactivated / deleted users are 401.
 *
 * Routes below all enter requireApiTenantScope (the shared gate for API
 * routes, Ask tools via /api/ask, and converted server pages).
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  getSessionTenant,
  loadSessionTenant,
  requireApiSessionUser,
  requireMasterAdmin,
  requireMasterSession,
  requireProductSession,
  setSessionAuthForTests,
  TenantAuthError,
} from "./auth/sessionTenant";
import {
  runWithFindLiveSessionUserForTests,
  DEFAULT_LIVE_SESSION_TTL_MS,
  liveSessionTtlMs,
  setLiveSessionTtlMsForTests,
  clearLiveSessionUserCacheForTests,
  isLiveSessionUserLookupSql,
  SESSION_USER_UNAVAILABLE,
} from "./auth/liveSessionUser";
import { resetRequestSalesmanScopeForTests } from "./auth/salesmanRequestScope";
import { resetRequestTenantScopeForTests } from "./auth/tenantRequestScope";
import {
  EMPTY_TENANT_SCOPE,
  TENANT_NOT_IN_MEMBERSHIPS,
  requireApiTenantScope,
  resolveTenantScope,
  setTenantScopeReadersForTests,
  clearLiveMembershipCacheForTests,
} from "./tenant-scope";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const BF_ID = "22222222-2222-2222-2222-222222222222";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

const CPG = { id: CPG_ID, tag: "cpg", name: "CPG" };
const BF = { id: BF_ID, tag: "bf", name: "BF" };

/** Authenticated surfaces that resolve tenant scope on every request. */
export const REVOKE_SCOPED_ROUTES = [
  "/api/kpis",
  "/api/filters",
  "/api/ask",
  "/api/ar/open",
  "/api/collections/aging",
  "/api/open-orders",
  "/api/quotes",
  "/api/sales",
  "/api/invoice/variance",
  "/api/executive-overview",
];

let liveMemberships = [CPG, BF];

function session(partial?: Record<string, unknown>) {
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
    allowedProducts: ["bi", "collections"],
    productsByTenant: { [CPG_ID]: ["bi", "collections"], [BF_ID]: ["bi", "collections"] },
    userType: "tenant_admin",
    slsmanCodes: [],
    salesmanScope: { mode: "unrestricted" as const, userType: "tenant_admin" as const, assignedCodes: [] },
    ...partial,
  };
}

function req(path: string, query = "") {
  return new Request("http://local.test" + path + (query ? "?" + query : ""));
}

function installReaders() {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return liveMemberships.slice();
    },
    salesmanScopes: async function () {
      return [];
    },
    scopeReadable: async function () {
      return true;
    },
    productAccess: async function () {
      return ["bi", "collections"];
    },
  });
  setSessionAuthForTests(async function () {
    return { user: session() };
  });
}

test.beforeEach(function () {
  liveMemberships = [CPG, BF];
  clearLiveMembershipCacheForTests();
  clearLiveSessionUserCacheForTests();
  setLiveSessionTtlMsForTests(null);
  installReaders();
});

test.afterEach(function () {
  setTenantScopeReadersForTests(null);
  setSessionAuthForTests(null);
  resetRequestSalesmanScopeForTests();
  resetRequestTenantScopeForTests();
  clearLiveMembershipCacheForTests();
  clearLiveSessionUserCacheForTests();
  setLiveSessionTtlMsForTests(null);
});

test("live session TTL is 60s or less", function () {
  assert.equal(DEFAULT_LIVE_SESSION_TTL_MS, 60 * 1000);
  assert.ok(liveSessionTtlMs() <= 60 * 1000);
  setLiveSessionTtlMsForTests(120000);
  assert.equal(liveSessionTtlMs(), 60 * 1000, "test override cannot exceed 60s");
  setLiveSessionTtlMsForTests(15 * 1000);
  assert.equal(liveSessionTtlMs(), 15 * 1000);
});

test("revoke after login returns 403 on the next request for every scoped route", async function () {
  for (let i = 0; i < REVOKE_SCOPED_ROUTES.length; i++) {
    liveMemberships = [CPG, BF];
    const path = REVOKE_SCOPED_ROUTES[i];
    const before = await requireApiTenantScope(req(path));
    assert.equal(before.ok, true, path + " before revoke");
    if (before.ok) {
      assert.deepEqual(before.scope.tenantTags, ["bf", "cpg"]);
    }

    liveMemberships = [];
    const after = await requireApiTenantScope(req(path));
    assert.equal(after.ok, false, path + " after revoke-all must not 200");
    if (!after.ok) {
      assert.equal(after.response.status, 403, path);
      const body = await after.response.json();
      assert.equal(body.error, EMPTY_TENANT_SCOPE);
    }
  }
});

test("GET /api/ask revoke after login is 403 on the next request", async function () {
  const { GET } = await import("../api/ask/route");
  liveMemberships = [CPG, BF];
  const before = await GET(req("/api/ask"));
  assert.equal(before.status, 200);

  liveMemberships = [];
  const after = await GET(req("/api/ask"));
  assert.equal(after.status, 403);
  const body = await after.json();
  assert.equal(body.error, EMPTY_TENANT_SCOPE);
});

test("removing a partial membership drops only that tenant", async function () {
  liveMemberships = [CPG, BF];
  const combined = await requireApiTenantScope(req("/api/kpis"));
  assert.equal(combined.ok, true);
  if (combined.ok) {
    assert.equal(combined.scope.mode, "combined");
    assert.deepEqual(combined.scope.tenantTags, ["bf", "cpg"]);
  }

  // Login tenant stays CPG; revoke the other membership (BF).
  liveMemberships = [CPG];
  const remaining = await requireApiTenantScope(req("/api/filters"));
  assert.equal(remaining.ok, true, "remaining membership still serves data");
  if (remaining.ok) {
    assert.equal(remaining.scope.mode, "single");
    assert.deepEqual(remaining.scope.tenantTags, ["cpg"]);
    assert.equal(
      remaining.scope.tenants.some(function (row) {
        return row.tag === "bf";
      }),
      false
    );
  }

  const revokedPick = await requireApiTenantScope(req("/api/kpis", "tenant=bf"));
  assert.equal(revokedPick.ok, false, "revoked tenant pick is 403");
  if (!revokedPick.ok) {
    assert.equal(revokedPick.response.status, 403);
    const body = await revokedPick.response.json();
    assert.equal(body.error, TENANT_NOT_IN_MEMBERSHIPS);
  }

  const keptPick = await requireApiTenantScope(req("/api/ask", "tenant=cpg"));
  assert.equal(keptPick.ok, true);
  if (keptPick.ok) {
    assert.deepEqual(keptPick.scope.tenantTags, ["cpg"]);
  }
});

function assertLoginTenantRevoked(e: unknown) {
  assert.ok(e instanceof TenantAuthError);
  assert.equal((e as TenantAuthError).status, 403);
  assert.equal((e as TenantAuthError).message, TENANT_NOT_IN_MEMBERSHIPS);
  return true;
}

test("revoking the login tenant is 403 on requireProductSession", async function () {
  liveMemberships = [BF];
  const gated = await requireProductSession("crm");
  assert.equal(gated.ok, false);
  if (!gated.ok) {
    assert.equal(gated.response.status, 403);
    assert.deepEqual(await gated.response.json(), { error: TENANT_NOT_IN_MEMBERSHIPS });
  }
});

test("revoking the login tenant is 403 on loadSessionTenant / getSessionTenant / requireApiSessionUser", async function () {
  liveMemberships = [BF];
  await assert.rejects(function () {
    return loadSessionTenant();
  }, assertLoginTenantRevoked);
  await assert.rejects(function () {
    return getSessionTenant();
  }, assertLoginTenantRevoked);
  const gated = await requireApiSessionUser();
  assert.equal(gated.ok, false);
  if (!gated.ok) {
    assert.equal(gated.response.status, 403);
    const body = await gated.response.json();
    assert.equal(body.error, TENANT_NOT_IN_MEMBERSHIPS);
  }
});

test("revoking the login tenant does not show that tenant's Collections homepage KPIs", async function () {
  const { loadCollectionsHomepage } = await import("./collections/loadHomepage");
  liveMemberships = [BF];
  const page = await loadCollectionsHomepage();
  assert.equal(page.kpis.pastDueAmount, null);
  assert.equal(page.kpis.openPtpAmount, null);
  assert.deepEqual(page.warnings, [TENANT_NOT_IN_MEMBERSHIPS]);
});

test("deactivated master is 401 on requireMasterSession / requireMasterAdmin / requireProductSession", async function () {
  setSessionAuthForTests(async function () {
    return {
      user: session({
        isMaster: true,
        username: "master",
        allowedProducts: ["bi", "collections", "crm"],
      }),
    };
  });
  await runWithFindLiveSessionUserForTests(
    async function () {
      return { id: USER_ID, active: false };
    },
    async function () {
      const master = await requireMasterSession();
      assert.equal(master.ok, false);
      if (!master.ok) {
        assert.equal(master.response.status, 401);
        assert.deepEqual(await master.response.json(), { error: "Unauthorized" });
      }
      const admin = await requireMasterAdmin();
      assert.equal(admin.ok, false);
      if (!admin.ok) {
        assert.equal(admin.response.status, 401);
      }
      const product = await requireProductSession("crm");
      assert.equal(product.ok, false);
      if (!product.ok) {
        assert.equal(product.response.status, 401);
      }
    }
  );
});

test("failed user lookup is 503 on master and product gates", async function () {
  setSessionAuthForTests(async function () {
    return {
      user: session({
        isMaster: true,
        username: "master",
        allowedProducts: ["crm"],
      }),
    };
  });
  await runWithFindLiveSessionUserForTests(
    async function () {
      throw new TenantAuthError(503, SESSION_USER_UNAVAILABLE);
    },
    async function () {
      const master = await requireMasterSession();
      assert.equal(master.ok, false);
      if (!master.ok) {
        assert.equal(master.response.status, 503);
        assert.deepEqual(await master.response.json(), { error: SESSION_USER_UNAVAILABLE });
      }
      const product = await requireProductSession("crm");
      assert.equal(product.ok, false);
      if (!product.ok) assert.equal(product.response.status, 503);
    }
  );
});

test("deleted master is 401 on requireMasterSession / requireMasterAdmin / requireProductSession", async function () {
  setSessionAuthForTests(async function () {
    return {
      user: session({
        isMaster: true,
        username: "master",
        allowedProducts: ["crm"],
      }),
    };
  });
  await runWithFindLiveSessionUserForTests(
    async function () {
      return null;
    },
    async function () {
      const master = await requireMasterSession();
      assert.equal(master.ok, false);
      if (!master.ok) assert.equal(master.response.status, 401);
      const admin = await requireMasterAdmin();
      assert.equal(admin.ok, false);
      if (!admin.ok) assert.equal(admin.response.status, 401);
      const product = await requireProductSession("collections");
      assert.equal(product.ok, false);
      if (!product.ok) assert.equal(product.response.status, 401);
    }
  );
});

test("normal sessions are unaffected when memberships are unchanged", async function () {
  liveMemberships = [CPG, BF];
  for (let i = 0; i < REVOKE_SCOPED_ROUTES.length; i++) {
    const path = REVOKE_SCOPED_ROUTES[i];
    const first = await requireApiTenantScope(req(path));
    const second = await requireApiTenantScope(req(path));
    assert.equal(first.ok, true, path + " first");
    assert.equal(second.ok, true, path + " second");
    if (first.ok && second.ok) {
      assert.equal(first.scope.mode, "combined");
      assert.equal(second.scope.mode, "combined");
      assert.deepEqual(first.scope.tenantTags, ["bf", "cpg"]);
      assert.deepEqual(second.scope.tenantTags, ["bf", "cpg"]);
      assert.equal(first.scope.cacheKey, second.scope.cacheKey);
    }
  }
});

test("deactivated user is 401 on the next scoped request", async function () {
  liveMemberships = [CPG, BF];
  await runWithFindLiveSessionUserForTests(
    async function () {
      return { id: USER_ID, active: false };
    },
    async function () {
      const gated = await requireApiTenantScope(req("/api/kpis"));
      assert.equal(gated.ok, false);
      if (!gated.ok) {
        assert.equal(gated.response.status, 401);
        const body = await gated.response.json();
        assert.equal(body.error, "Unauthorized");
      }
    }
  );
});

test("deleted user is 401 on the next scoped request", async function () {
  liveMemberships = [CPG, BF];
  await runWithFindLiveSessionUserForTests(
    async function () {
      return null;
    },
    async function () {
      const gated = await requireApiTenantScope(req("/api/ask"));
      assert.equal(gated.ok, false);
      if (!gated.ok) {
        assert.equal(gated.response.status, 401);
        const body = await gated.response.json();
        assert.equal(body.error, "Unauthorized");
      }
    }
  );
});

test("resolveTenantScope drops revoked tenants and 403s when none remain", async function () {
  liveMemberships = [CPG, BF];
  const jwt = session();
  const before = await resolveTenantScope(jwt);
  assert.equal(before.mode, "combined");
  assert.deepEqual(before.tenantTags, ["bf", "cpg"]);

  liveMemberships = [BF];
  const partial = await resolveTenantScope(jwt);
  assert.equal(partial.mode, "single");
  assert.deepEqual(partial.tenantTags, ["bf"]);

  liveMemberships = [];
  await assert.rejects(
    function () {
      return resolveTenantScope(jwt);
    },
    function (e: unknown) {
      assert.ok(e instanceof TenantAuthError);
      assert.equal((e as TenantAuthError).status, 403);
      assert.equal((e as TenantAuthError).message, EMPTY_TENANT_SCOPE);
      return true;
    }
  );
});

test("#454 combined: out-of-scope tag is 403; empty scope is 403; in-scope tags stay", async function () {
  liveMemberships = [CPG, BF];
  const foreign = await requireApiTenantScope(req("/api/kpis", "tenant=yb"));
  assert.equal(foreign.ok, false);
  if (!foreign.ok) {
    assert.equal(foreign.response.status, 403);
    const body = await foreign.response.json();
    assert.equal(body.error, TENANT_NOT_IN_MEMBERSHIPS);
  }
  const ok = await requireApiTenantScope(req("/api/kpis"));
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.deepEqual(ok.scope.tenantTags, ["bf", "cpg"]);
  }
  liveMemberships = [];
  const empty = await requireApiTenantScope(req("/api/kpis"));
  assert.equal(empty.ok, false);
  if (!empty.ok) assert.equal(empty.response.status, 403);
});

test("loadAccessibleTenants never JWT-fallbacks after empty live memberships", function () {
  const src = readFileSync(new URL("./tenant-scope.ts", import.meta.url), "utf8");
  const start = src.indexOf("async function loadAccessibleTenants");
  const end = src.indexOf("async function loadSalesmanByTenant", start);
  assert.ok(start > 0 && end > start);
  const body = src.slice(start, end);
  assert.match(body, /listLiveMembershipTenants/);
  assert.match(body, /assertLiveSessionUser/);
  assert.match(body, /EMPTY_TENANT_SCOPE/);
  const listedAt = body.lastIndexOf("const listed");
  assert.ok(listedAt > 0);
  const afterListed = body.slice(listedAt);
  assert.match(afterListed, /EMPTY_TENANT_SCOPE/);
  assert.match(afterListed, /isLiveSessionUserTestHook/);
  const hookAt = afterListed.indexOf("isLiveSessionUserTestHook");
  const fallbackAt = afterListed.indexOf("verifiedJwtFallbackTenants");
  assert.ok(fallbackAt > hookAt, "JWT fallback after empty live set is test-hook only");
});

test("sessionTenant re-checks the live user, live memberships, and login tenant", function () {
  const src = readFileSync(new URL("./auth/sessionTenant.ts", import.meta.url), "utf8");
  assert.match(src, /assertLiveSessionUser/);
  assert.match(src, /listLiveMembershipTenants/);
  assert.match(src, /hasTenantScopeMembershipLoaderForTests/);
  assert.match(src, /export async function assertLiveLoginTenantMembership/);
  assert.match(src, /loginInLive/);
  const innerStart = src.indexOf("async function loadSessionTenantInner");
  const innerEnd = src.indexOf("export async function getSessionTenant", innerStart);
  assert.ok(innerStart > 0 && innerEnd > innerStart);
  const inner = src.slice(innerStart, innerEnd);
  assert.match(inner, /assertLiveLoginTenantMembership/);
  assert.match(src, /function requireMasterSession/);
  const masterAt = src.indexOf("export async function requireMasterSession");
  const productAt = src.indexOf("export async function requireProductSession");
  assert.ok(masterAt > 0 && productAt > masterAt);
  assert.match(src.slice(masterAt, productAt), /assertLiveSessionUser|liveSessionUserOrResponse/);
  assert.match(src.slice(productAt), /assertLiveLoginTenantMembership/);
});

test("live user lookup SQL is a single users id + active read", function () {
  const src = readFileSync(new URL("./auth/liveSessionUser.ts", import.meta.url), "utf8");
  assert.match(src, /SELECT id, active/);
  assert.match(src, /FROM public\.users/);
  assert.match(src, /CAST\(id AS text\)/);
  assert.match(src, /LIMIT 1/);
  assert.equal(isLiveSessionUserLookupSql("SELECT id, active FROM public.users WHERE CAST(id AS text) = $1 LIMIT 1"), true);
});
