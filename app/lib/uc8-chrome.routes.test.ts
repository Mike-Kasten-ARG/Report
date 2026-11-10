/**
 * Chrome on every page: Sidebar /api/nav + /api/filters, ThemeProvider
 * /api/settings/theme, DataStaleBadge /api/freshness. Combined must not 400
 * Pick one tenant. Admin User as temp_master (Master, no tenant) must not 403.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, test } from "node:test";
import {
  requireApiSessionTenant,
  requireApiSessionUser,
  setSessionAuthForTests,
} from "./auth/sessionTenant";
import { PICK_ONE_TENANT } from "./tenantScopeConstants";
import {
  resetGroupDefaultReportProbeForTests,
  setGroupDefaultReportSqlForTests,
} from "./groupDefaultReport/store";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const BF_ID = "22222222-2222-2222-2222-222222222222";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

function combinedUser() {
  return {
    userId: USER_ID,
    username: "mt_cpg_bf",
    isMaster: false,
    forceDemo: false,
    tenantId: CPG_ID,
    tenantCompanyTag: "cpg",
    tenantName: "CPG",
    tenantSelection: "all",
    allowedTenantIds: [CPG_ID, BF_ID],
    allowedTabs: null as string[] | null,
    allowedProducts: ["bi"],
    userType: "tenant_admin",
    slsmanCodes: [],
  };
}

function tempMasterUser() {
  return {
    userId: USER_ID,
    username: "temp_master",
    isMaster: true,
    forceDemo: false,
    tenantId: "",
    tenantCompanyTag: "",
    tenantName: "",
    tenantSelection: "",
    allowedTenantIds: [] as string[],
    allowedTabs: null as string[] | null,
    allowedProducts: ["bi"],
    userType: "tenant_admin",
    slsmanCodes: [],
  };
}

function authAs(user: ReturnType<typeof combinedUser> | ReturnType<typeof tempMasterUser>) {
  setSessionAuthForTests(async function () {
    return { user: user };
  });
}

afterEach(function () {
  setSessionAuthForTests(null);
  setGroupDefaultReportSqlForTests(null);
  resetGroupDefaultReportProbeForTests();
});

test("chrome routes skip the combined Pick-one-tenant gate and Master-without-tenant 403", function () {
  const nav = readFileSync("app/api/nav/group-default-report/route.ts", "utf8");
  const theme = readFileSync("app/api/settings/theme/route.ts", "utf8");
  const freshness = readFileSync("app/api/freshness/route.ts", "utf8");
  const filters = readFileSync("app/api/filters/route.ts", "utf8");
  assert.match(nav, /requireApiSessionUser/);
  assert.doesNotMatch(nav, /requireApiSessionTenant|getSessionTenant/);
  assert.match(theme, /requireApiSessionUser/);
  assert.doesNotMatch(theme, /requireApiSessionTenant|getSessionTenant/);
  assert.match(freshness, /requireApiSessionUser/);
  assert.doesNotMatch(freshness, /requireApiSessionTenant|getSessionTenant/);
  assert.match(filters, /requireApiTenantScope/);
  assert.match(filters, /masterWithoutTenant/);
  assert.match(filters, /emptyFilters\(\)/);
  assert.doesNotMatch(filters, /return NextResponse\.json\(payload\)/);
});

test("requireApiSessionUser allows combined and Master-without-tenant; legacy tenant gate still 400s combined", async function () {
  authAs(combinedUser());
  const combined = await requireApiSessionUser();
  assert.equal(combined.ok, true);
  if (!combined.ok) throw new Error("combined session user");
  assert.equal(combined.tenant && combined.tenant.tenantId, CPG_ID);

  const blocked = await requireApiSessionTenant();
  assert.equal(blocked.ok, false);
  if (!blocked.ok) {
    assert.equal(blocked.response.status, 400);
    assert.equal((await blocked.response.json()).error, PICK_ONE_TENANT);
  }

  authAs(tempMasterUser());
  const master = await requireApiSessionUser();
  assert.equal(master.ok, true);
  if (!master.ok) throw new Error("temp_master session user");
  assert.equal(master.tenant, null);
  assert.equal(master.isMaster, true);
});

test("Admin User as temp_master: GET /api/nav and GET /api/filters are 200, not 403", async function () {
  authAs(tempMasterUser());
  setGroupDefaultReportSqlForTests(function () {
    return Promise.resolve([]);
  } as any);
  const nav = await import("../api/nav/group-default-report/route.ts");
  const filters = await import("../api/filters/route.ts");
  const navRes = await nav.GET(new Request("http://local.test/api/nav/group-default-report"));
  assert.equal(navRes.status, 200, "temp_master /api/nav " + navRes.status);
  assert.notEqual(navRes.status, 403);
  const navBody = await navRes.json();
  assert.deepEqual(navBody.defaults, []);

  const filtersRes = await filters.GET(new Request("http://local.test/api/filters"));
  assert.equal(filtersRes.status, 200, "temp_master /api/filters " + filtersRes.status);
  assert.notEqual(filtersRes.status, 403);
  const filtersBody = await filtersRes.json();
  assert.deepEqual(filtersBody.salesmen, []);
  assert.deepEqual(filtersBody.salesmanOptions, []);
  assert.equal(filtersBody.error, undefined);
});

test("combined chrome GET /api/nav and GET /api/settings/theme are 200, not 400", async function () {
  authAs(combinedUser());
  setGroupDefaultReportSqlForTests(function () {
    return Promise.resolve([]);
  } as any);
  const nav = await import("../api/nav/group-default-report/route.ts");
  const theme = await import("../api/settings/theme/route.ts");
  const navRes = await nav.GET(new Request("http://local.test/api/nav/group-default-report"));
  assert.equal(navRes.status, 200, "combined /api/nav " + navRes.status);
  assert.notEqual(navRes.status, 400);
  const themeRes = await theme.GET();
  assert.equal(themeRes.status, 200, "combined /api/settings/theme " + themeRes.status);
  assert.notEqual(themeRes.status, 400);
  const themeBody = await themeRes.json();
  assert.ok(Array.isArray(themeBody.schemes));
});

test("temp_master GET /api/settings/theme and GET /api/freshness are 200, not 403", async function () {
  authAs(tempMasterUser());
  const theme = await import("../api/settings/theme/route.ts");
  const freshness = await import("../api/freshness/route.ts");
  const themeRes = await theme.GET();
  assert.equal(themeRes.status, 200, "temp_master /api/settings/theme " + themeRes.status);
  assert.notEqual(themeRes.status, 403);
  const freshnessRes = await freshness.GET();
  assert.equal(freshnessRes.status, 200, "temp_master /api/freshness " + freshnessRes.status);
  assert.notEqual(freshnessRes.status, 403);
  const badge = await freshnessRes.json();
  assert.equal(badge.stale, false);
});
