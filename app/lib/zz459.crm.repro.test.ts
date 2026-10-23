/**
 * EPM M3: CRM still served the JWT tenant after a revoke.
 * requireProductSession / crmAccountsTenantId / requireProductPage /
 * /crm/page.tsx must re-check live user + login-tenant membership.
 */
import assert from "node:assert/strict";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { readFileSync } from "node:fs";
import { TENANT_NOT_IN_MEMBERSHIPS } from "./tenantScopeConstants";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const BF_ID = "22222222-2222-2222-2222-222222222222";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

const CPG = { id: CPG_ID, tag: "cpg", name: "CPG" };
const BF = { id: BF_ID, tag: "bf", name: "BF" };

const redirects: string[] = [];
let homepageLoads = 0;

mock.module("next/navigation", {
  namedExports: {
    redirect: function (url: string) {
      redirects.push(String(url || ""));
      const err = new Error("NEXT_REDIRECT");
      (err as { digest?: string }).digest = "NEXT_REDIRECT;replace;" + url + ";307;";
      throw err;
    },
  },
});

mock.module(new URL("./crm/loadHomepage.ts", import.meta.url).href, {
  namedExports: {
    loadCrmHomepage: async function () {
      homepageLoads += 1;
      return {
        kpis: { openOpps: 99, pipelineAmount: 424242 },
        warnings: [],
        opportunities: [],
        prospects: [],
        prospectsTruncated: false,
        notes: [],
      };
    },
  },
});

let requireProductSession: typeof import("./auth/sessionTenant").requireProductSession;
let setSessionAuthForTests: typeof import("./auth/sessionTenant").setSessionAuthForTests;
let TenantAuthError: typeof import("./auth/sessionTenant").TenantAuthError;
let runWithFindLiveSessionUserForTests: typeof import("./auth/liveSessionUser").runWithFindLiveSessionUserForTests;
let resetRequestSalesmanScopeForTests: typeof import("./auth/salesmanRequestScope").resetRequestSalesmanScopeForTests;
let resetRequestTenantScopeForTests: typeof import("./auth/tenantRequestScope").resetRequestTenantScopeForTests;
let clearLiveMembershipCacheForTests: typeof import("./tenant-scope").clearLiveMembershipCacheForTests;
let setTenantScopeReadersForTests: typeof import("./tenant-scope").setTenantScopeReadersForTests;
let crmAccountsTenantId: typeof import("./crm/accountsAuth").crmAccountsTenantId;
let requireProductPage: typeof import("./auth/requireProductPage").requireProductPage;
let requireLiveSessionOrRedirect: typeof import("./auth/requireProductPage").requireLiveSessionOrRedirect;
let listAccountFollowUpsAction: typeof import("./crm/activitiesActions").listAccountFollowUpsAction;
let createAccountFollowUpAction: typeof import("./crm/activitiesActions").createAccountFollowUpAction;
let getCrmAccounts: typeof import("../api/crm/accounts/route").GET;
let getCrmVariance: typeof import("../api/crm/accounts/[id]/variance/route").GET;
let getCrmOppVariance: typeof import("../api/crm/opportunities/variance/route").GET;
let CrmIndexPage: typeof import("../crm/page").default;

before(async function () {
  const sessionMod = await import("./auth/sessionTenant");
  requireProductSession = sessionMod.requireProductSession;
  setSessionAuthForTests = sessionMod.setSessionAuthForTests;
  TenantAuthError = sessionMod.TenantAuthError;
  runWithFindLiveSessionUserForTests = (await import("./auth/liveSessionUser")).runWithFindLiveSessionUserForTests;
  resetRequestSalesmanScopeForTests = (await import("./auth/salesmanRequestScope")).resetRequestSalesmanScopeForTests;
  resetRequestTenantScopeForTests = (await import("./auth/tenantRequestScope")).resetRequestTenantScopeForTests;
  const scopeMod = await import("./tenant-scope");
  clearLiveMembershipCacheForTests = scopeMod.clearLiveMembershipCacheForTests;
  setTenantScopeReadersForTests = scopeMod.setTenantScopeReadersForTests;
  crmAccountsTenantId = (await import("./crm/accountsAuth")).crmAccountsTenantId;
  const pageGate = await import("./auth/requireProductPage");
  requireProductPage = pageGate.requireProductPage;
  requireLiveSessionOrRedirect = pageGate.requireLiveSessionOrRedirect;
  const actions = await import("./crm/activitiesActions");
  listAccountFollowUpsAction = actions.listAccountFollowUpsAction;
  createAccountFollowUpAction = actions.createAccountFollowUpAction;
  getCrmAccounts = (await import("../api/crm/accounts/route")).GET;
  getCrmVariance = (await import("../api/crm/accounts/[id]/variance/route")).GET;
  getCrmOppVariance = (await import("../api/crm/opportunities/variance/route")).GET;
  CrmIndexPage = (await import("../crm/page")).default;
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
    allowedProducts: ["bi", "crm"],
    productsByTenant: { [CPG_ID]: ["bi", "crm"], [BF_ID]: ["bi", "crm"] },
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
      return ["bi", "crm"];
    },
  });
  setSessionAuthForTests(async function () {
    return { user: session() };
  });
}

function isRedirect(e: unknown, path: string) {
  const err = e as { message?: string; digest?: string };
  const text = String((err && err.digest) || (err && err.message) || "");
  return text.indexOf("NEXT_REDIRECT") >= 0 && text.indexOf(path) >= 0;
}

beforeEach(function () {
  liveMemberships = [CPG, BF];
  redirects.length = 0;
  homepageLoads = 0;
  clearLiveMembershipCacheForTests();
  installReaders();
});

afterEach(function () {
  setTenantScopeReadersForTests(null);
  setSessionAuthForTests(null);
  resetRequestSalesmanScopeForTests();
  resetRequestTenantScopeForTests();
  clearLiveMembershipCacheForTests();
  redirects.length = 0;
  homepageLoads = 0;
});

test("zz459 M3: requireProductSession crm is 403 after login-tenant revoke", async function () {
  liveMemberships = [BF];
  const gated = await requireProductSession("crm");
  assert.equal(gated.ok, false);
  if (!gated.ok) {
    assert.equal(gated.response.status, 403);
    assert.deepEqual(await gated.response.json(), { error: TENANT_NOT_IN_MEMBERSHIPS });
  }
});

test("zz459 M3: crmAccountsTenantId throws after login-tenant revoke", async function () {
  liveMemberships = [BF];
  await assert.rejects(
    function () {
      return crmAccountsTenantId();
    },
    function (e: unknown) {
      assert.ok(e instanceof TenantAuthError);
      assert.equal((e as InstanceType<typeof TenantAuthError>).status, 403);
      assert.equal((e as InstanceType<typeof TenantAuthError>).message, TENANT_NOT_IN_MEMBERSHIPS);
      return true;
    }
  );
});

test("zz459 M3: CRM accounts API is 403 after revoke and 401 after deactivation", async function () {
  liveMemberships = [BF];
  const revoked = await getCrmAccounts(new Request("http://local.test/api/crm/accounts"));
  assert.equal(revoked.status, 403);
  assert.deepEqual(await revoked.json(), { error: TENANT_NOT_IN_MEMBERSHIPS });

  liveMemberships = [CPG, BF];
  await runWithFindLiveSessionUserForTests(
    async function () {
      return { id: USER_ID, active: false };
    },
    async function () {
      const dead = await getCrmAccounts(new Request("http://local.test/api/crm/accounts"));
      assert.equal(dead.status, 401);
    }
  );
});

test("zz459 M3: CRM account variance is 403 after revoke and 401 after deactivation", async function () {
  liveMemberships = [BF];
  const revoked = await getCrmVariance(new Request("http://local.test/api/crm/accounts/x/variance"), {
    params: { id: "x" },
  });
  assert.equal(revoked.status, 403);
  assert.deepEqual(await revoked.json(), { error: TENANT_NOT_IN_MEMBERSHIPS });

  liveMemberships = [CPG, BF];
  await runWithFindLiveSessionUserForTests(
    async function () {
      return { id: USER_ID, active: false };
    },
    async function () {
      const dead = await getCrmVariance(new Request("http://local.test/api/crm/accounts/x/variance"), {
        params: { id: "x" },
      });
      assert.equal(dead.status, 401);
    }
  );
});

test("zz459 M3: CRM opportunities variance is 403 after revoke and 401 after deactivation", async function () {
  liveMemberships = [BF];
  const revoked = await getCrmOppVariance(new Request("http://local.test/api/crm/opportunities/variance"));
  assert.equal(revoked.status, 403);

  liveMemberships = [CPG, BF];
  await runWithFindLiveSessionUserForTests(
    async function () {
      return null;
    },
    async function () {
      const dead = await getCrmOppVariance(new Request("http://local.test/api/crm/opportunities/variance"));
      assert.equal(dead.status, 401);
    }
  );
});

test("zz459 M3: CRM activity server actions are 403 after revoke and 401 after deactivation", async function () {
  liveMemberships = [BF];
  const listRevoked = await listAccountFollowUpsAction("C100");
  assert.equal(listRevoked.ok, false);
  if (!listRevoked.ok) {
    assert.equal(listRevoked.status, 403);
    assert.equal(listRevoked.error, TENANT_NOT_IN_MEMBERSHIPS);
  }
  const createRevoked = await createAccountFollowUpAction("C100", { body: "note" });
  assert.equal(createRevoked.ok, false);
  if (!createRevoked.ok) assert.equal(createRevoked.status, 403);

  liveMemberships = [CPG, BF];
  await runWithFindLiveSessionUserForTests(
    async function () {
      return { id: USER_ID, active: false };
    },
    async function () {
      const listDead = await listAccountFollowUpsAction("C100");
      assert.equal(listDead.ok, false);
      if (!listDead.ok) assert.equal(listDead.status, 401);
      const createDead = await createAccountFollowUpAction("C100", { body: "note" });
      assert.equal(createDead.ok, false);
      if (!createDead.ok) assert.equal(createDead.status, 401);
    }
  );
});

test("zz459 M3: requireProductPage redirects after revoke and after deactivation", async function () {
  liveMemberships = [BF];
  await assert.rejects(
    function () {
      return requireProductPage("crm");
    },
    function (e: unknown) {
      return isRedirect(e, "/login/select-tenant");
    }
  );
  assert.ok(redirects.indexOf("/login/select-tenant") >= 0);

  redirects.length = 0;
  liveMemberships = [CPG, BF];
  await runWithFindLiveSessionUserForTests(
    async function () {
      return { id: USER_ID, active: false };
    },
    async function () {
      await assert.rejects(
        function () {
          return requireProductPage("crm");
        },
        function (e: unknown) {
          return isRedirect(e, "/login");
        }
      );
    }
  );
  assert.ok(redirects.indexOf("/login") >= 0);
});

test("zz459 M3: CRM page redirects after revoke and after deactivation", async function () {
  liveMemberships = [BF];
  await assert.rejects(
    function () {
      return CrmIndexPage();
    },
    function (e: unknown) {
      return isRedirect(e, "/login/select-tenant");
    }
  );
  assert.equal(homepageLoads, 0, "revoked login tenant must not load CPG CRM KPIs");

  homepageLoads = 0;
  liveMemberships = [CPG, BF];
  await runWithFindLiveSessionUserForTests(
    async function () {
      return { id: USER_ID, active: false };
    },
    async function () {
      await assert.rejects(
        function () {
          return CrmIndexPage();
        },
        function (e: unknown) {
          return isRedirect(e, "/login");
        }
      );
    }
  );
  assert.equal(homepageLoads, 0);
});

test("zz459 M3: live CRM tenant still resolves when memberships are unchanged", async function () {
  const id = await crmAccountsTenantId();
  assert.equal(id, CPG_ID);
  const gated = await requireProductSession("crm");
  assert.equal(gated.ok, true);
});

test("zz459 M3: requireLiveSessionOrRedirect allows an empty-tenant session", async function () {
  setSessionAuthForTests(async function () {
    return {
      user: session({
        tenantId: "",
        tenantCompanyTag: "",
        tenantName: "",
        tenantSelection: null,
        allowedTenantIds: [],
      }),
    };
  });
  const sess = await requireLiveSessionOrRedirect();
  assert.ok(sess && sess.user);
  assert.equal(redirects.length, 0);
});

test("zz459 M3: CRM page and product page call the live session check", function () {
  const page = readFileSync(new URL("../crm/page.tsx", import.meta.url), "utf8");
  const gate = readFileSync(new URL("./auth/requireProductPage.ts", import.meta.url), "utf8");
  const auth = readFileSync(new URL("./crm/accountsAuth.ts", import.meta.url), "utf8");
  assert.match(page, /requireLiveSessionOrRedirect/);
  assert.match(gate, /assertLiveSessionUser/);
  assert.match(gate, /assertLiveLoginTenantMembership/);
  assert.match(gate, /\/login\/select-tenant/);
  assert.match(auth, /assertLiveLoginTenantMembership/);
  assert.match(auth, /user && user\.tenantId/);
  assert.doesNotMatch(auth, /tenant-scope/);
  assert.doesNotMatch(auth, /primaryMembership/);
});
