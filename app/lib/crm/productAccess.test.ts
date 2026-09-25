import test from "node:test";
import assert from "node:assert/strict";
import { canAccessCrmProduct, readAllowedProducts, readTenantProductFlags } from "./productAccess";

test("master CRM access matches current LIVE gate", function () {
  assert.equal(canAccessCrmProduct({ isMaster: true }), true);
  assert.equal(canAccessCrmProduct({ is_master: true }), true);
  assert.equal(canAccessCrmProduct({ isMaster: true, tenantFlags: { crm: false } }), true);
  assert.equal(canAccessCrmProduct({ isMaster: false }), false);
  assert.equal(canAccessCrmProduct({ isMaster: false, forceDemo: true }), true);
  assert.equal(canAccessCrmProduct({}), false);
});

test("tenant CRM flag is a hook — only explicit true unlocks non-master", function () {
  assert.equal(canAccessCrmProduct({ isMaster: false, tenantFlags: { crm: true } }), true);
  assert.equal(canAccessCrmProduct({ isMaster: false, tenantFlags: { crm: false } }), false);
  assert.equal(canAccessCrmProduct({ isMaster: false, tenantFlags: { crm: null } }), false);
  assert.equal(canAccessCrmProduct({ isMaster: false, tenantFlags: {} }), false);
});

test("readTenantProductFlags stays null until tenant auth lands a field", function () {
  assert.equal(readTenantProductFlags(undefined), null);
  assert.equal(readTenantProductFlags(null), null);
  assert.equal(readTenantProductFlags({ tenantId: "t1", isMaster: true }), null);
  assert.deepEqual(readTenantProductFlags({ productFlags: { crm: true } }), {
    crm: true,
    collections: null,
  });
  assert.deepEqual(readTenantProductFlags({ tenantProductFlags: { crm: false, collections: true } }), {
    crm: false,
    collections: true,
  });
  assert.deepEqual(readTenantProductFlags({ crmEnabled: true }), { crm: true, collections: null });
});

test("CRM User Master revoke blocks tenant CRM unless Master or Demo", function () {
  assert.equal(
    canAccessCrmProduct({ isMaster: false, tenantFlags: { crm: true }, crmUserEnabled: false }),
    false
  );
  assert.equal(
    canAccessCrmProduct({ isMaster: false, allowedProducts: ["bi", "crm"], crmUserEnabled: false }),
    false
  );
  assert.equal(
    canAccessCrmProduct({ isMaster: true, tenantFlags: { crm: true }, crmUserEnabled: false }),
    true
  );
  assert.equal(
    canAccessCrmProduct({ forceDemo: true, allowedProducts: ["bi"], crmUserEnabled: false }),
    true
  );
  assert.equal(
    canAccessCrmProduct({ username: "Demo", allowedProducts: ["bi"], crmUserEnabled: false }),
    true
  );
});

test("allowedProducts from tenant-auth #201 unlocks CRM for non-master", function () {
  assert.deepEqual(readAllowedProducts({ allowedProducts: ["bi", "crm"] }), ["bi", "crm"]);
  assert.deepEqual(readTenantProductFlags({ allowedProducts: ["bi", "crm"] }), {
    crm: true,
    collections: false,
  });
  assert.deepEqual(readTenantProductFlags({ allowedProducts: ["bi"] }), {
    crm: false,
    collections: false,
  });
  assert.equal(canAccessCrmProduct({ isMaster: false, allowedProducts: ["bi", "crm"] }), true);
  assert.equal(canAccessCrmProduct({ isMaster: false, allowedProducts: ["bi"] }), false);
  assert.equal(canAccessCrmProduct({ isMaster: true, allowedProducts: ["bi"] }), true);
  assert.equal(canAccessCrmProduct({ isMaster: false, forceDemo: true, allowedProducts: ["bi"] }), true);
  assert.equal(canAccessCrmProduct({ isMaster: false, username: "demo" }), true);
});
