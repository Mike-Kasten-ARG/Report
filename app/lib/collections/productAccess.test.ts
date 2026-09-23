import test from "node:test";
import assert from "node:assert/strict";
import { canAccessCollectionsProduct, readAllowedProducts, readTenantProductFlags } from "./productAccess";

test("master Collections access matches current LIVE gate", function () {
  assert.equal(canAccessCollectionsProduct({ isMaster: true }), true);
  assert.equal(canAccessCollectionsProduct({ is_master: true }), true);
  assert.equal(canAccessCollectionsProduct({ isMaster: true, tenantFlags: { collections: false } }), true);
  assert.equal(canAccessCollectionsProduct({ isMaster: false }), false);
  assert.equal(canAccessCollectionsProduct({ isMaster: false, forceDemo: true }), true);
  assert.equal(canAccessCollectionsProduct({}), false);
});

test("tenant Collections flag is a hook — only explicit true unlocks non-master", function () {
  assert.equal(canAccessCollectionsProduct({ isMaster: false, tenantFlags: { collections: true } }), true);
  assert.equal(canAccessCollectionsProduct({ isMaster: false, tenantFlags: { collections: false } }), false);
  assert.equal(canAccessCollectionsProduct({ isMaster: false, tenantFlags: { collections: null } }), false);
  assert.equal(canAccessCollectionsProduct({ isMaster: false, tenantFlags: {} }), false);
});

test("readTenantProductFlags stays null until tenant auth lands a field", function () {
  assert.equal(readTenantProductFlags(undefined), null);
  assert.equal(readTenantProductFlags(null), null);
  assert.equal(readTenantProductFlags({ tenantId: "t1", isMaster: true }), null);
  assert.deepEqual(readTenantProductFlags({ productFlags: { collections: true } }), {
    crm: null,
    collections: true,
  });
  assert.deepEqual(readTenantProductFlags({ tenantProductFlags: { crm: true, collections: false } }), {
    crm: true,
    collections: false,
  });
  assert.deepEqual(readTenantProductFlags({ collectionsEnabled: true }), { crm: null, collections: true });
});

test("allowedProducts from tenant-auth #201 unlocks Collections for non-master", function () {
  assert.deepEqual(readAllowedProducts({ allowedProducts: ["bi", "collections"] }), ["bi", "collections"]);
  assert.deepEqual(readTenantProductFlags({ allowedProducts: ["bi", "collections"] }), {
    crm: false,
    collections: true,
  });
  assert.deepEqual(readTenantProductFlags({ allowedProducts: ["bi"] }), {
    crm: false,
    collections: false,
  });
  assert.equal(canAccessCollectionsProduct({ isMaster: false, allowedProducts: ["bi", "collections"] }), true);
  assert.equal(canAccessCollectionsProduct({ isMaster: false, allowedProducts: ["bi"] }), false);
  assert.equal(canAccessCollectionsProduct({ isMaster: true, allowedProducts: ["bi"] }), true);
  assert.equal(canAccessCollectionsProduct({ isMaster: false, forceDemo: true, allowedProducts: ["bi"] }), true);
  assert.equal(canAccessCollectionsProduct({ isMaster: false, username: "demo" }), true);
});
