import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compareTenantTagThenId } from "../tenantScopeConstants";
import { loginContinueGate } from "../homeDashboard/landing";
import { sanitizeJwtTenantSelection } from "./tenantSelection";
import { masterProductIds, setProductsTtlMsForTests } from "./productAccess";
import {
  buildLoginProductClaims,
  loginProductLoadCountForTests,
  primaryMembership,
  productsClaimIsFresh,
  productsForMemberships,
  refreshLoginProductClaims,
  setLoginProductAccessReadersForTests,
} from "./loginProductAccess";

const YB = "11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const SUP = "22222222-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const BF = "33333333-cccc-cccc-cccc-cccccccccccc";
const CPG = "44444444-dddd-dddd-dddd-dddddddddddd";
const FOREIGN = "99999999-9999-9999-9999-999999999999";

const ybSup = [
  { tenantId: YB, tenantName: "Hermes Supply", tenantCompanyTag: "yb", allowedTabs: ["invoice-dash"] },
  { tenantId: SUP, tenantName: "Supply Solutions SS", tenantCompanyTag: "sup", allowedTabs: ["ar-ap-dash", "invoice-dash"] },
];

const bfCpg = [
  { tenantId: BF, tenantName: "BF", tenantCompanyTag: "bf", allowedTabs: ["invoice-dash"] },
  { tenantId: CPG, tenantName: "CPG", tenantCompanyTag: "cpg", allowedTabs: null },
];

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

test.afterEach(function () {
  setLoginProductAccessReadersForTests(null);
  setProductsTtlMsForTests(null);
});

test("primaryMembership uses lowercase company_tag ASC, same as sortTenantRefs", function () {
  const primary = primaryMembership(ybSup);
  assert.ok(primary);
  assert.equal(primary && primary.tenantId, SUP);
  assert.equal(primary && primary.tenantCompanyTag, "sup");
  const refs = [
    { id: YB, tag: "YB", name: "Hermes Supply" },
    { id: SUP, tag: "sup", name: "Supply Solutions SS" },
  ].sort(compareTenantTagThenId);
  assert.equal(refs[0].id, SUP);
  assert.equal(compareTenantTagThenId({ tag: "YB", id: YB }, { tag: "sup", id: SUP }) > 0, true);
  assert.match(read("app/lib/tenant-scope.ts"), /compareTenantTagThenId/);
  assert.equal(primaryMembership([ybSup[0]])?.tenantId, YB);
  assert.equal(primaryMembership([]), null);
});

test("name order differing from tag order picks tag-first primary", function () {
  const nameFirst = ybSup[0];
  assert.equal(nameFirst.tenantName < ybSup[1].tenantName, true);
  assert.equal(primaryMembership(ybSup)?.tenantCompanyTag, "sup");
});

test("All selection unions products/tabs and pins CRM to the JWT tenant", function () {
  const productsByTenant = {
    [YB]: ["crm", "collections"],
    [SUP]: ["bi"],
  };
  const all = buildLoginProductClaims({
    isMaster: false,
    memberships: ybSup,
    productsByTenant: productsByTenant,
    selection: "all",
  });
  assert.equal(all.tenantId, SUP);
  assert.equal(all.tenantSelection, "all");
  assert.deepEqual(all.allowedProducts, ["bi", "collections"]);
  assert.equal(all.allowedProducts.indexOf("crm") < 0, true);
  assert.ok(all.allowedTabs.indexOf("invoice-dash") >= 0);
  assert.ok(all.allowedTabs.indexOf("ar-ap-dash") >= 0);

  const pickedYb = buildLoginProductClaims({
    isMaster: false,
    memberships: ybSup,
    productsByTenant: productsByTenant,
    selection: YB,
  });
  assert.equal(pickedYb.tenantId, YB);
  assert.deepEqual(pickedYb.allowedProducts, ["crm", "collections"]);
  assert.deepEqual(pickedYb.allowedTabs, ["invoice-dash"]);

  const backToAll = buildLoginProductClaims({
    isMaster: false,
    memberships: ybSup,
    productsByTenant: productsByTenant,
    selection: "all",
    activeTenantId: YB,
  });
  assert.equal(backToAll.tenantId, SUP, "All resets JWT tenant to tag-first primary, not last pick");
  assert.deepEqual(backToAll.allowedProducts, ["bi", "collections"]);
  assert.ok(backToAll.allowedTabs.indexOf("ar-ap-dash") >= 0);
});

test("switching All → one tenant is that tenant only", function () {
  const productsByTenant = { [BF]: ["bi"], [CPG]: ["bi", "crm", "collections"] };
  const all = buildLoginProductClaims({
    isMaster: false,
    memberships: bfCpg,
    productsByTenant: productsByTenant,
    selection: "all",
  });
  assert.equal(all.tenantId, BF);
  assert.deepEqual(all.allowedProducts, ["bi", "collections"]);
  const bfOnly = buildLoginProductClaims({
    isMaster: false,
    memberships: bfCpg,
    productsByTenant: productsByTenant,
    selection: BF,
  });
  assert.equal(bfOnly.tenantId, BF);
  assert.deepEqual(bfOnly.allowedProducts, ["bi"]);
  assert.deepEqual(bfOnly.allowedTabs, ["invoice-dash"]);
});

test("single-tenant users keep the same product and tab claims", function () {
  const one = [{ tenantId: CPG, tenantName: "CPG", tenantCompanyTag: "cpg", allowedTabs: ["invoice-dash", "ar-ap-dash"] }];
  const productsByTenant = { [CPG]: ["bi", "crm"] };
  const claims = buildLoginProductClaims({
    isMaster: false,
    memberships: one,
    productsByTenant: productsByTenant,
    selection: CPG,
  });
  assert.equal(claims.tenantId, CPG);
  assert.equal(claims.tenantSelection, CPG);
  assert.deepEqual(claims.allowedProducts, ["bi", "crm"]);
  assert.deepEqual(claims.allowedTabs, ["invoice-dash", "ar-ap-dash"]);
  assert.deepEqual(Object.keys(claims.productsByTenant), [CPG]);
  assert.deepEqual(claims.productsByTenant[CPG], ["bi", "crm"]);
});

test("first-tenant BI-off still gets BI from other tenants under All; all-off is empty", function () {
  const productsByTenant = { [BF]: [], [CPG]: ["bi"] };
  const all = buildLoginProductClaims({
    isMaster: false,
    memberships: bfCpg,
    productsByTenant: productsByTenant,
    selection: "all",
  });
  assert.deepEqual(all.allowedProducts, ["bi"]);
  const none = buildLoginProductClaims({
    isMaster: false,
    memberships: bfCpg,
    productsByTenant: { [BF]: [], [CPG]: [] },
    selection: "all",
  });
  assert.deepEqual(none.allowedProducts, []);
});

test("TTL refresh is time-gated: no DB read within 5 min, one after; revoked products drop", async function () {
  let now = 1_000_000;
  let productMap = { [BF]: ["bi", "crm"], [CPG]: ["bi"] };
  setProductsTtlMsForTests(5 * 60 * 1000);
  setLoginProductAccessReadersForTests({
    now: function () {
      return now;
    },
    memberships: async function () {
      return bfCpg;
    },
    productsByTenant: async function () {
      return productMap;
    },
    crmGrants: async function () {
      return {};
    },
  });
  assert.equal(productsClaimIsFresh(now, now), true);
  assert.equal(loginProductLoadCountForTests(), 0);
  const fresh = await refreshLoginProductClaims({
    userId: "user-1",
    isMaster: false,
    tenantId: BF,
    tenantSelection: "all",
    productsAt: now,
  });
  assert.equal(fresh, null);
  assert.equal(loginProductLoadCountForTests(), 0);

  now += 5 * 60 * 1000 + 1;
  const stale = await refreshLoginProductClaims({
    userId: "user-1",
    isMaster: false,
    tenantId: BF,
    tenantSelection: "all",
    productsAt: 1_000_000,
  });
  assert.ok(stale);
  assert.equal(loginProductLoadCountForTests(), 1);
  assert.deepEqual(stale && stale.claims.allowedProducts.sort(), ["bi", "crm"].sort());

  productMap = { [BF]: ["bi"], [CPG]: ["bi"] };
  now += 5 * 60 * 1000 + 1;
  const revoked = await refreshLoginProductClaims({
    userId: "user-1",
    isMaster: false,
    tenantId: BF,
    tenantSelection: "all",
    productsAt: 1_000_000,
  });
  assert.equal(loginProductLoadCountForTests(), 2);
  assert.deepEqual(revoked && revoked.claims.allowedProducts, ["bi"]);
  assert.equal(revoked && revoked.claims.productsByTenant[BF].indexOf("crm") < 0, true);

  setLoginProductAccessReadersForTests({
    now: function () {
      return now + 5 * 60 * 1000 + 1;
    },
    memberships: async function () {
      throw new Error("db down");
    },
  });
  const failed = await refreshLoginProductClaims({
    userId: "user-1",
    isMaster: false,
    tenantId: BF,
    tenantSelection: "all",
    productsAt: 1,
  });
  assert.equal(failed, null);
});

test("master refresh keeps picked tenant id/tag/name and All tenant id", async function () {
  setProductsTtlMsForTests(0);
  setLoginProductAccessReadersForTests({
    now: function () {
      return Date.now();
    },
    memberships: async function () {
      return [];
    },
    productsByTenant: async function () {
      return {};
    },
    crmGrants: async function () {
      return {};
    },
  });
  const picked = await refreshLoginProductClaims({
    userId: "master-1",
    isMaster: true,
    tenantId: CPG,
    tenantSelection: CPG,
    tenantCompanyTag: "cpg",
    tenantName: "CPG",
    productsAt: 1,
  });
  assert.ok(picked);
  assert.equal(picked && picked.claims.tenantId, CPG);
  assert.equal(picked && picked.claims.tenantCompanyTag, "cpg");
  assert.equal(picked && picked.claims.tenantName, "CPG");
  assert.equal(picked && picked.claims.tenantSelection, CPG);
  assert.deepEqual(picked && picked.claims.allowedProducts, masterProductIds());

  const all = await refreshLoginProductClaims({
    userId: "master-1",
    isMaster: true,
    tenantId: CPG,
    tenantSelection: "all",
    tenantCompanyTag: "cpg",
    tenantName: "CPG",
    productsAt: 1,
  });
  assert.ok(all);
  assert.equal(all && all.claims.tenantId, CPG);
  assert.equal(all && all.claims.tenantCompanyTag, "cpg");
  assert.equal(all && all.claims.tenantName, "CPG");
  assert.equal(all && all.claims.tenantSelection, "all");
  assert.deepEqual(all && all.claims.allowedProducts, masterProductIds());
});

test("master with 2+ memberships still gets empty tenant at login and continues to select-tenant", function () {
  const auth = read("auth.ts");
  assert.match(auth, /const selection = user\.is_master/);
  assert.match(auth, /user\.is_master \? null/);
  assert.match(auth, /activeTenantId: user\.is_master \? null/);
  assert.match(auth, /activeTenantId: primaryMembership\(memberships\)\?\.tenantId \|\| null/);

  const productsByTenant = {
    [YB]: ["crm", "collections"],
    [SUP]: ["bi"],
  };
  const claims = buildLoginProductClaims({
    isMaster: true,
    memberships: ybSup,
    productsByTenant: productsByTenant,
    selection: null,
    activeTenantId: null,
  });
  assert.equal(ybSup.length > 1, true);
  assert.equal(claims.tenantId, null);
  assert.equal(claims.tenantSelection, null);
  assert.equal(claims.tenantCompanyTag, null);
  assert.equal(claims.tenantName, null);
  assert.equal(
    loginContinueGate({
      userId: "master-1",
      tenantId: claims.tenantId,
      tenantSelection: claims.tenantSelection,
    }),
    "/login/select-tenant"
  );
});

test("YB-only master login still gets null tenant id, tag, and name", function () {
  const ybOnly = [ybSup[0]];
  assert.equal(ybOnly[0].tenantCompanyTag, "yb");
  const claims = buildLoginProductClaims({
    isMaster: true,
    memberships: ybOnly,
    productsByTenant: { [YB]: ["crm"] },
    selection: null,
    activeTenantId: null,
  });
  assert.equal(claims.tenantId, null);
  assert.equal(claims.tenantSelection, null);
  assert.equal(claims.tenantCompanyTag, null);
  assert.equal(claims.tenantName, null);
  assert.equal(
    loginContinueGate({
      userId: "master-1",
      tenantId: claims.tenantId,
      tenantSelection: claims.tenantSelection,
    }),
    "/login/select-tenant"
  );
});

test("master refresh keeps an empty selection empty instead of becoming all", async function () {
  setProductsTtlMsForTests(0);
  setLoginProductAccessReadersForTests({
    now: function () {
      return Date.now();
    },
    memberships: async function () {
      return [];
    },
    productsByTenant: async function () {
      return {};
    },
    crmGrants: async function () {
      return {};
    },
  });
  const empty = await refreshLoginProductClaims({
    userId: "master-1",
    isMaster: true,
    tenantId: null,
    tenantSelection: null,
    tenantCompanyTag: null,
    tenantName: null,
    productsAt: 1,
  });
  assert.ok(empty);
  assert.equal(empty && empty.claims.tenantSelection, null);
  assert.equal(empty && empty.claims.tenantId, null);
  assert.notEqual(empty && empty.claims.tenantSelection, "all");

  const emptyString = await refreshLoginProductClaims({
    userId: "master-1",
    isMaster: true,
    tenantId: "",
    tenantSelection: "",
    productsAt: 1,
  });
  assert.ok(emptyString);
  assert.equal(emptyString && emptyString.claims.tenantSelection, null);
  assert.equal(emptyString && emptyString.claims.tenantId, null);
});

test("in-flight refresh is keyed by user plus tenant selection, not user id alone", async function () {
  setProductsTtlMsForTests(0);
  let started = 0;
  let release: (() => void) | undefined;
  const gate = new Promise<void>(function (resolve) {
    release = resolve;
  });
  setLoginProductAccessReadersForTests({
    now: function () {
      return Date.now();
    },
    memberships: async function () {
      started += 1;
      await gate;
      return bfCpg;
    },
    productsByTenant: async function () {
      return { [BF]: ["bi"], [CPG]: ["bi", "crm"] };
    },
    crmGrants: async function () {
      return {};
    },
  });
  const pAll = refreshLoginProductClaims({
    userId: "user-1",
    isMaster: false,
    tenantId: BF,
    tenantSelection: "all",
    productsAt: 1,
  });
  const pCpg = refreshLoginProductClaims({
    userId: "user-1",
    isMaster: false,
    tenantId: CPG,
    tenantSelection: CPG,
    productsAt: 1,
  });
  const deadline = Date.now() + 1000;
  while (started < 2 && Date.now() < deadline) {
    await new Promise(function (resolve) {
      setTimeout(resolve, 1);
    });
  }
  assert.equal(started, 2, "different tenant/session keys must not share one in-flight refresh");
  if (release) release();
  const [all, cpg] = await Promise.all([pAll, pCpg]);
  assert.ok(all);
  assert.ok(cpg);
  assert.equal(all && all.claims.tenantSelection, "all");
  assert.equal(all && all.claims.tenantId, BF);
  assert.equal(cpg && cpg.claims.tenantSelection, CPG);
  assert.equal(cpg && cpg.claims.tenantId, CPG);
  assert.deepEqual(cpg && cpg.claims.allowedProducts, ["bi", "crm"]);
});

test("refresh drops memberships an admin removed", async function () {
  setProductsTtlMsForTests(0);
  setLoginProductAccessReadersForTests({
    now: function () {
      return Date.now();
    },
    memberships: async function () {
      return [bfCpg[0]];
    },
    productsByTenant: async function () {
      return { [BF]: ["bi"] };
    },
    crmGrants: async function () {
      return {};
    },
  });
  const refreshed = await refreshLoginProductClaims({
    userId: "user-1",
    isMaster: false,
    tenantId: CPG,
    tenantSelection: CPG,
    productsAt: 1,
  });
  assert.ok(refreshed);
  assert.deepEqual(refreshed && refreshed.claims.allowedTenantIds, [BF]);
  assert.equal(refreshed && refreshed.claims.productsByTenant[CPG], undefined);
  assert.equal(refreshed && refreshed.claims.tenantId, BF);
});

test("crm_user_access enabled=false strips crm only from that tenant", async function () {
  setLoginProductAccessReadersForTests({
    productsByTenant: async function () {
      return { [BF]: ["bi", "crm"], [CPG]: ["bi", "crm"] };
    },
    crmGrants: async function () {
      return { [BF]: false };
    },
  });
  const loaded = await productsForMemberships({
    isMaster: false,
    memberships: bfCpg,
    userId: "user-1",
    username: "pat",
  });
  assert.deepEqual(loaded[BF], ["bi"]);
  assert.deepEqual(loaded[CPG], ["bi", "crm"]);
});

test("forged productsByTenant on jwt update is ignored; forged tenantSelection still rejected", function () {
  const auth = read("auth.ts");
  assert.match(auth, /sanitizeJwtTenantSelection/);
  assert.doesNotMatch(auth, /rec\.productsByTenant/);
  assert.doesNotMatch(auth, /session\.productsByTenant/);
  assert.equal(sanitizeJwtTenantSelection(FOREIGN, [CPG, BF], CPG), CPG);
  assert.equal(sanitizeJwtTenantSelection("none", [CPG, BF], "all"), "all");
});

test("failed product refresh does not bump productsAt; refresh rebuilds the picker list", function () {
  const auth = read("auth.ts");
  assert.match(auth, /tenantCompanyTag: token\.tenantCompanyTag/);
  assert.match(auth, /token\.tenants = jwtTenantsFromRows\(pickable\)/);
  assert.match(auth, /membershipRows\(refreshed\.memberships\)/);
  assert.doesNotMatch(auth, /else if \(!productsClaimIsFresh\(token\.productsAt\)\)/);
});

test("All does not merge salesman codes across tenants", function () {
  const auth = read("auth.ts");
  assert.match(auth, /salesmanScopeForSession/);
  assert.doesNotMatch(auth, /slsmanCodes\.concat/);
  assert.doesNotMatch(auth, /slsmanCodes\s*=\s*slsmanCodes/);
  const claims = buildLoginProductClaims({
    isMaster: false,
    memberships: bfCpg,
    productsByTenant: { [BF]: ["bi"], [CPG]: ["bi"] },
    selection: "all",
  });
  assert.equal(Object.prototype.hasOwnProperty.call(claims, "slsmanCodes"), false);
});

test("login memberships stay active with deleted_at IS NULL; primary uses the same tag comparator", function () {
  const users = read("app/lib/auth/users.ts");
  assert.match(users, /listMembershipTenants/);
  assert.match(users, /t\.active IS TRUE/);
  assert.match(users, /t\.deleted_at IS NULL/);
  assert.match(users, /ORDER BY t\.name/);
  const constants = read("app/lib/tenantScopeConstants.ts");
  assert.match(constants, /function compareTenantTagThenId/);
  assert.match(constants, /\.toLowerCase\(\)/);
  const login = read("app/lib/auth/loginProductAccess.ts");
  assert.match(login, /compareTenantTagThenId/);
  const scope = read("app/lib/tenant-scope.ts");
  assert.match(scope, /export function sortTenantRefs/);
  assert.match(scope, /compareTenantTagThenId/);
});
