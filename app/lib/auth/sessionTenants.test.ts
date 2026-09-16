import test from "node:test";
import assert from "node:assert/strict";
import {
  collectTenantIds,
  findSessionTenant,
  parseSessionTenants,
  planMembershipReplace,
  serializeAuthTenantsPayload,
  sessionTenantsFromRows,
  uniqueStringIds,
} from "./sessionTenants";

test("uniqueStringIds strips blanks and duplicates in first-seen order", function () {
  assert.deepEqual(uniqueStringIds(["a", " ", "b", "a", "", "c"]), ["a", "b", "c"]);
  assert.deepEqual(uniqueStringIds("solo"), ["solo"]);
  assert.deepEqual(uniqueStringIds(null), []);
});

test("collectTenantIds merges legacy tenantId with tenantIds[]", function () {
  assert.deepEqual(collectTenantIds({ tenantId: "t1" }), ["t1"]);
  assert.deepEqual(collectTenantIds({ tenantIds: ["t2", "t3"] }), ["t2", "t3"]);
  assert.deepEqual(collectTenantIds({ tenantId: "t1", tenantIds: ["t2", "t1"] }), ["t1", "t2"]);
  assert.deepEqual(collectTenantIds({ tenantId: "", tenantIds: [] }), []);
});

test("planMembershipReplace keeps existing roles and applies newRole only to new tenants", function () {
  const plan = planMembershipReplace({
    existing: [
      { tenantId: "a", role: "sales" },
      { tenantId: "b", role: "finance" },
    ],
    nextTenantIds: ["a", "c", "c"],
    newRole: "admin",
  });
  assert.deepEqual(plan, [
    { tenantId: "a", role: "sales", isNew: false },
    { tenantId: "c", role: "admin", isNew: true },
  ]);
});

test("session tenant serialize is the Coder 5 GET /api/auth/tenants contract", function () {
  const tenants = sessionTenantsFromRows([
    { id: "u1", name: "Y&B", company_tag: "yb" },
    { id: "u2", name: "Acme", companyTag: "acme" },
  ]);
  assert.deepEqual(tenants, [
    { id: "u1", name: "Y&B", companyTag: "yb" },
    { id: "u2", name: "Acme", companyTag: "acme" },
  ]);
  const payload = serializeAuthTenantsPayload({
    tenants: tenants,
    activeTenantId: "u1",
    isMaster: false,
  });
  assert.deepEqual(payload, {
    tenants: tenants,
    tenantIds: ["u1", "u2"],
    activeTenantId: "u1",
    activeTenant: tenants[0],
    isMaster: false,
  });
  assert.equal(findSessionTenant(tenants, "missing"), null);
  assert.deepEqual(parseSessionTenants(payload.tenants), tenants);
});
