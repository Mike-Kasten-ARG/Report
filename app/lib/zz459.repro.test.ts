/**
 * Equivalent cases for EPM zz459.repro.test.ts.
 *
 * M1: login CPG, CPG revoked, BF kept — loadSessionTenant / getSessionTenant()
 * (no request, All) / requireApiSessionUser must 403 TENANT_NOT_IN_MEMBERSHIPS
 * and collections/loadHomepage must not show CPG KPIs.
 *
 * M2: requireMasterSession / requireMasterAdmin / requireProductSession must
 * re-check the live user so a deactivated or deleted master is 401 on
 * /api/master-settings and master-only CRM routes.
 */
import assert from "node:assert/strict";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { emptyManagerStrip } from "./collections/managerStrip";
import { TENANT_NOT_IN_MEMBERSHIPS } from "./tenantScopeConstants";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const BF_ID = "22222222-2222-2222-2222-222222222222";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const CPG_PAST_DUE = 424242;

const CPG = { id: CPG_ID, tag: "cpg", name: "CPG" };
const BF = { id: BF_ID, tag: "bf", name: "BF" };

const stripCalls: { companyTag: string; tenantId: string }[] = [];

mock.module(new URL("./collections/loadManagerStrip.ts", import.meta.url).href, {
  namedExports: {
    loadCollectionsManagerStrip: async function (opts: { companyTag: string; tenantId: string }) {
      stripCalls.push({ companyTag: String(opts.companyTag || ""), tenantId: String(opts.tenantId || "") });
      const empty = emptyManagerStrip();
      return {
        ...empty,
        aging: {
          available: true,
          source: "aging-api",
          asOf: "2026-10-23",
          buckets: [],
          totalBalance: CPG_PAST_DUE,
          note: null,
        },
      };
    },
  },
});

let getSessionTenant: typeof import("./auth/sessionTenant").getSessionTenant;
let loadSessionTenant: typeof import("./auth/sessionTenant").loadSessionTenant;
let requireApiSessionUser: typeof import("./auth/sessionTenant").requireApiSessionUser;
let requireMasterAdmin: typeof import("./auth/sessionTenant").requireMasterAdmin;
let requireMasterSession: typeof import("./auth/sessionTenant").requireMasterSession;
let requireProductSession: typeof import("./auth/sessionTenant").requireProductSession;
let setSessionAuthForTests: typeof import("./auth/sessionTenant").setSessionAuthForTests;
let TenantAuthError: typeof import("./auth/sessionTenant").TenantAuthError;
let runWithFindLiveSessionUserForTests: typeof import("./auth/liveSessionUser").runWithFindLiveSessionUserForTests;
let resetRequestSalesmanScopeForTests: typeof import("./auth/salesmanRequestScope").resetRequestSalesmanScopeForTests;
let resetRequestTenantScopeForTests: typeof import("./auth/tenantRequestScope").resetRequestTenantScopeForTests;
let clearLiveMembershipCacheForTests: typeof import("./tenant-scope").clearLiveMembershipCacheForTests;
let setTenantScopeReadersForTests: typeof import("./tenant-scope").setTenantScopeReadersForTests;
let loadCollectionsHomepage: typeof import("./collections/loadHomepage").loadCollectionsHomepage;
let emptyCollectionsHomepageKpis: typeof import("./collections/homepage").emptyCollectionsHomepageKpis;
let getMasterSettingsUsers: typeof import("../api/master-settings/users/route").GET;
let getCrmMeetingPrep: typeof import("../api/crm/accounts/[id]/meeting-prep/route").GET;
let getCrmVariance: typeof import("../api/crm/accounts/[id]/variance/route").GET;

before(async function () {
  const sessionMod = await import("./auth/sessionTenant");
  getSessionTenant = sessionMod.getSessionTenant;
  loadSessionTenant = sessionMod.loadSessionTenant;
  requireApiSessionUser = sessionMod.requireApiSessionUser;
  requireMasterAdmin = sessionMod.requireMasterAdmin;
  requireMasterSession = sessionMod.requireMasterSession;
  requireProductSession = sessionMod.requireProductSession;
  setSessionAuthForTests = sessionMod.setSessionAuthForTests;
  TenantAuthError = sessionMod.TenantAuthError;
  runWithFindLiveSessionUserForTests = (await import("./auth/liveSessionUser")).runWithFindLiveSessionUserForTests;
  resetRequestSalesmanScopeForTests = (await import("./auth/salesmanRequestScope")).resetRequestSalesmanScopeForTests;
  resetRequestTenantScopeForTests = (await import("./auth/tenantRequestScope")).resetRequestTenantScopeForTests;
  const scopeMod = await import("./tenant-scope");
  clearLiveMembershipCacheForTests = scopeMod.clearLiveMembershipCacheForTests;
  setTenantScopeReadersForTests = scopeMod.setTenantScopeReadersForTests;
  loadCollectionsHomepage = (await import("./collections/loadHomepage")).loadCollectionsHomepage;
  emptyCollectionsHomepageKpis = (await import("./collections/homepage")).emptyCollectionsHomepageKpis;
  getMasterSettingsUsers = (await import("../api/master-settings/users/route")).GET;
  getCrmMeetingPrep = (await import("../api/crm/accounts/[id]/meeting-prep/route")).GET;
  getCrmVariance = (await import("../api/crm/accounts/[id]/variance/route")).GET;
});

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
    allowedProducts: ["bi", "collections", "crm"],
    productsByTenant: { [CPG_ID]: ["bi", "collections"], [BF_ID]: ["bi", "collections"] },
    userType: "tenant_admin",
    slsmanCodes: [],
    salesmanScope: { mode: "unrestricted" as const, userType: "tenant_admin" as const, assignedCodes: [] },
    ...partial,
  };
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
      return ["bi", "collections", "crm"];
    },
  });
  setSessionAuthForTests(async function () {
    return { user: session() };
  });
}

function assertLoginTenantRevoked(e: unknown) {
  assert.ok(e instanceof TenantAuthError);
  assert.equal((e as InstanceType<typeof TenantAuthError>).status, 403);
  assert.equal((e as InstanceType<typeof TenantAuthError>).message, TENANT_NOT_IN_MEMBERSHIPS);
  return true;
}

beforeEach(function () {
  liveMemberships = [CPG, BF];
  stripCalls.length = 0;
  clearLiveMembershipCacheForTests();
  installReaders();
});

afterEach(function () {
  setTenantScopeReadersForTests(null);
  setSessionAuthForTests(null);
  resetRequestSalesmanScopeForTests();
  resetRequestTenantScopeForTests();
  clearLiveMembershipCacheForTests();
  stripCalls.length = 0;
});

test("zz459 M1: login CPG revoked / BF kept — loadSessionTenant is 403", async function () {
  liveMemberships = [BF];
  await assert.rejects(function () {
    return loadSessionTenant();
  }, assertLoginTenantRevoked);
});

test("zz459 M1: login CPG revoked / BF kept — getSessionTenant() on All still 403", async function () {
  liveMemberships = [BF];
  await assert.rejects(function () {
    return getSessionTenant();
  }, assertLoginTenantRevoked);
});

test("zz459 M1: login CPG revoked / BF kept — requireApiSessionUser is 403", async function () {
  liveMemberships = [BF];
  const gated = await requireApiSessionUser();
  assert.equal(gated.ok, false);
  if (!gated.ok) {
    assert.equal(gated.response.status, 403);
    assert.deepEqual(await gated.response.json(), { error: TENANT_NOT_IN_MEMBERSHIPS });
  }
});

test("zz459 M1: login CPG revoked / BF kept — loadHomepage does not show CPG KPIs", async function () {
  liveMemberships = [BF];
  const page = await loadCollectionsHomepage();
  assert.deepEqual(page.kpis, emptyCollectionsHomepageKpis());
  assert.equal(page.kpis.pastDueAmount, null);
  assert.notEqual(page.kpis.pastDueAmount, CPG_PAST_DUE);
  assert.deepEqual(page.warnings, [TENANT_NOT_IN_MEMBERSHIPS]);
  assert.equal(stripCalls.length, 0, "manager strip must not run for a revoked login tenant");
});

async function withDeadMaster(
  live: { id: string; active: boolean } | null,
  run: () => Promise<void>
) {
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
      return live;
    },
    run
  );
}

async function assertGate401(
  gated: { ok: true } | { ok: false; response: { status: number; json: () => Promise<unknown> } }
) {
  assert.equal(gated.ok, false);
  if (!gated.ok) {
    assert.equal(gated.response.status, 401);
    assert.deepEqual(await gated.response.json(), { error: "Unauthorized" });
  }
}

test("zz459 M2: deactivated master is 401 on master/product gates", async function () {
  await withDeadMaster({ id: USER_ID, active: false }, async function () {
    await assertGate401(await requireMasterSession());
    await assertGate401(await requireMasterAdmin());
    await assertGate401(await requireProductSession("crm"));
  });
});

test("zz459 M2: deleted master is 401 on master/product gates", async function () {
  await withDeadMaster(null, async function () {
    await assertGate401(await requireMasterSession());
    await assertGate401(await requireMasterAdmin());
    await assertGate401(await requireProductSession("collections"));
  });
});

test("zz459 M2: deactivated master is 401 on /api/master-settings and master-only CRM", async function () {
  await withDeadMaster({ id: USER_ID, active: false }, async function () {
    const settings = await getMasterSettingsUsers();
    assert.equal(settings.status, 401);
    assert.deepEqual(await settings.json(), { error: "Unauthorized" });

    const meeting = await getCrmMeetingPrep(new Request("http://local.test/api/crm/accounts/x/meeting-prep"), {
      params: { id: "x" },
    });
    assert.equal(meeting.status, 401);

    const variance = await getCrmVariance(new Request("http://local.test/api/crm/accounts/x/variance"), {
      params: { id: "x" },
    });
    assert.equal(variance.status, 401);
  });
});

test("zz459 M2: deleted master is 401 on /api/master-settings and master-only CRM", async function () {
  await withDeadMaster(null, async function () {
    const settings = await getMasterSettingsUsers();
    assert.equal(settings.status, 401);
    const meeting = await getCrmMeetingPrep(new Request("http://local.test/api/crm/accounts/y/meeting-prep"), {
      params: { id: "y" },
    });
    assert.equal(meeting.status, 401);
  });
});
