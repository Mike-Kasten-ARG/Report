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

test("tenantsForFilterSelect prepends the session tenant when missing from the list", function () {
  const listed = [
    toFilterTenant({ id: "other", name: "Other Co", companyTag: "ot" }),
  ];
  const session = { tenantId: "t-yb", tenantName: "Hermes", tenantCompanyTag: "yb" };
  const mixed = tenantsForFilterSelect(listed, session);
  assert.equal(mixed[0].id, "t-yb");
  assert.equal(mixed[0].displayLabel, "Y&B");
  assert.equal(mixed[1].id, "other");
  assert.equal(tenantsForFilterSelect(mixed, session)[0].id, "t-yb");
});
