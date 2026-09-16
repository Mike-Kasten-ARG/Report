import test from "node:test";
import assert from "node:assert/strict";
import {
  TENANT_DISPLAY_YB,
  TENANT_SLUG_YB,
  isYbSlug,
  parseTenantList,
  selectedTenantId,
  tenantDisplayLabel,
  tenantLabelFromSession,
  tenantsForFilterSelect,
  tenantsFromSession,
  toFilterTenant,
  querySuffix,
  sessionTenantOpts,
  parseAuthTenantsPayload,
  authTenantsPayload,
} from "./tenantFilter";

test("YB slug maps to Y&B and never Hermes or raw YB", function () {
  assert.equal(TENANT_SLUG_YB, "yb");
  assert.equal(TENANT_DISPLAY_YB, "Y&B");
  assert.equal(isYbSlug("YB"), true);
  assert.equal(isYbSlug("yb"), true);
  assert.equal(isYbSlug(" yb "), true);
  assert.equal(tenantDisplayLabel({ companyTag: "yb", name: "Hermes" }), "Y&B");
  assert.equal(tenantDisplayLabel({ companyTag: "YB", name: "YB" }), "Y&B");
  assert.equal(tenantDisplayLabel({ slug: "yb", name: "Hermes" }), "Y&B");
  assert.equal(tenantDisplayLabel({ name: "YB" }), "Y&B");
  assert.equal(tenantDisplayLabel({ companyTag: "yb" }), "Y&B");
  assert.notEqual(tenantDisplayLabel({ companyTag: "yb", name: "Hermes" }), "Hermes");
  assert.notEqual(tenantDisplayLabel({ companyTag: "yb" }), "YB");
  assert.notEqual(tenantDisplayLabel({ companyTag: "yb" }), "yb");
});

test("non-YB tenants use the company name and skip Hermes", function () {
  assert.equal(tenantDisplayLabel({ companyTag: "acme", name: "Acme Lighting" }), "Acme Lighting");
  assert.equal(tenantDisplayLabel({ companyTag: "nte", name: "Hermes" }), "NTE");
  assert.equal(tenantDisplayLabel({ name: "Hermes" }), "Tenant");
  assert.equal(tenantDisplayLabel({}), "Tenant");
});

test("toFilterTenant stamps displayLabel Y&B on yb company_tag", function () {
  const row = toFilterTenant({
    id: "57baba9b-11f3-4fb2-af43-a0354a48421b",
    name: "Hermes",
    company_tag: "yb",
  });
  assert.equal(row.id, "57baba9b-11f3-4fb2-af43-a0354a48421b");
  assert.equal(row.companyTag, "yb");
  assert.equal(row.name, "Hermes");
  assert.equal(row.displayLabel, "Y&B");
});

test("selectedTenantId reads session.user.tenantId", function () {
  assert.equal(selectedTenantId(null), "");
  assert.equal(selectedTenantId({ tenantId: "  abc  " }), "abc");
  assert.equal(selectedTenantId({ tenantId: null }), "");
});

test("tenantLabelFromSession uses Y&B for the yb session tag", function () {
  assert.equal(
    tenantLabelFromSession({
      tenantId: "t1",
      tenantName: "Hermes",
      tenantCompanyTag: "yb",
    }),
    "Y&B"
  );
  assert.equal(tenantLabelFromSession({}), "");
});

test("parseTenantList and tenantsFromSession accept Coder 3 session/API shapes", function () {
  const fromApi = parseTenantList([
    { id: "t-yb", name: "Hermes", companyTag: "yb" },
    { tenantId: "t2", tenantName: "Acme", tenantCompanyTag: "acme" },
  ]);
  assert.equal(fromApi.length, 2);
  assert.equal(fromApi[0].displayLabel, "Y&B");
  assert.equal(fromApi[1].displayLabel, "Acme");
  assert.deepEqual(tenantsFromSession({ tenants: [] }), []);
  const fromSession = tenantsFromSession({
    tenantId: "t-yb",
    tenants: [{ id: "t-yb", companyTag: "YB", name: "Hermes" }],
  });
  assert.equal(fromSession.length, 1);
  assert.equal(fromSession[0].displayLabel, "Y&B");
});

test("sessionTenantOpts keeps a 3-tenant membership payload without extras", function () {
  const opts = sessionTenantOpts([
    { id: "t-yb", name: "Hermes", companyTag: "yb" },
    { tenantId: "t-a", tenantName: "Acme Lighting", tenantCompanyTag: "acme" },
    { id: "t-b", name: "Beta Supply", company_tag: "beta" },
    { name: "missing-id" },
  ]);
  assert.equal(opts.length, 3);
  assert.deepEqual(opts, [
    { id: "t-yb", name: "Hermes", companyTag: "yb" },
    { id: "t-a", name: "Acme Lighting", companyTag: "acme" },
    { id: "t-b", name: "Beta Supply", companyTag: "beta" },
  ]);
});

test("querySuffix stamps _tenant so dashboard fetches refetch on tenant switch", function () {
  const params = new URLSearchParams("year=2024&month=3");
  assert.equal(querySuffix(params, ""), "?year=2024&month=3");
  assert.equal(querySuffix(params, "t-yb"), "?year=2024&month=3&_tenant=t-yb");
  const withOld = new URLSearchParams("year=2024&_tenant=old");
  assert.equal(querySuffix(withOld, "t-new"), "?year=2024&_tenant=t-new");
});

test("GET /api/auth/tenants 3-tenant membership payload is membership-only with Y&B", function () {
  const payload = {
    tenants: [
      { id: "t-yb", name: "Hermes", companyTag: "yb" },
      { id: "t-a", name: "Acme Lighting", companyTag: "acme" },
      { id: "t-b", name: "Beta Supply", companyTag: "beta" },
    ],
    tenantIds: ["t-yb", "t-a", "t-b"],
    activeTenantId: "t-yb",
    activeTenant: { id: "t-yb", name: "Hermes", companyTag: "yb" },
    isMaster: false,
  };
  const listed = parseAuthTenantsPayload(payload);
  assert.equal(listed.length, 3);
  assert.equal(listed[0].displayLabel, "Y&B");
  assert.deepEqual(
    listed.map(function (t) {
      return t.id;
    }),
    ["t-yb", "t-a", "t-b"]
  );
  const serialized = authTenantsPayload({
    tenants: listed,
    selectedTenantId: "t-yb",
    isMaster: false,
  });
  assert.deepEqual(serialized.tenantIds, ["t-yb", "t-a", "t-b"]);
  assert.equal(serialized.activeTenantId, "t-yb");
  assert.equal(serialized.selectedTenantId, "t-yb");
  assert.equal(serialized.activeTenant && serialized.activeTenant.displayLabel, "Y&B");
  assert.equal(serialized.isMaster, false);
  assert.equal(
    listed.some(function (t) {
      return t.id === "t-all";
    }),
    false
  );
});

test("tenantsForFilterSelect is membership-only once listed; session is a loading placeholder", function () {
  const session = { tenantId: "t-yb", tenantName: "Hermes", tenantCompanyTag: "yb" };
  const loading = tenantsForFilterSelect([], session);
  assert.equal(loading.length, 1);
  assert.equal(loading[0].id, "t-yb");
  assert.equal(loading[0].displayLabel, "Y&B");

  const memberships = parseTenantList([
    { id: "t-yb", name: "Hermes", companyTag: "yb" },
    { id: "t-a", name: "Acme Lighting", companyTag: "acme" },
    { id: "t-b", name: "Beta Supply", companyTag: "beta" },
  ]);
  assert.equal(memberships.length, 3);
  assert.equal(memberships[0].displayLabel, "Y&B");
  const listed = tenantsForFilterSelect(memberships, session);
  assert.equal(listed.length, 3);
  assert.deepEqual(
    listed.map(function (t) {
      return t.id;
    }),
    ["t-yb", "t-a", "t-b"]
  );

  const foreign = { tenantId: "t-all", tenantName: "Everyone", tenantCompanyTag: "all" };
  const onlyMemberships = tenantsForFilterSelect(memberships, foreign);
  assert.equal(onlyMemberships.length, 3);
  assert.equal(
    onlyMemberships.some(function (t) {
      return t.id === "t-all";
    }),
    false
  );
});
