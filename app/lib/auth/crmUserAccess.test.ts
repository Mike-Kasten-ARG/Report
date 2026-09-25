import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import {
  CRM_USER_ACCESS_TABLE,
  applyCrmUserAccessToProducts,
  canAccessCrmForTenantUser,
  planCrmUserAccessBackfill,
  sessionKeepsCrmOverride,
  uniqueCrmUserAccessKeys,
  userVisibleOnCrmTenant,
} from "./crmUserAccess";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

test("Master and locked Demo keep CRM even when the tenant grant is off", function () {
  assert.equal(sessionKeepsCrmOverride({ isMaster: true, crmUserEnabled: false }), true);
  assert.equal(canAccessCrmForTenantUser({ isMaster: true, tenantCrm: false, crmUserEnabled: false }), true);
  assert.equal(canAccessCrmForTenantUser({ forceDemo: true, tenantCrm: false, crmUserEnabled: false }), true);
  assert.equal(canAccessCrmForTenantUser({ username: "Demo", tenantCrm: false, crmUserEnabled: false }), true);
  assert.equal(canAccessCrmForTenantUser({ force_demo: true, allowedProducts: ["bi"], crmUserEnabled: false }), true);
});

test("explicit enabled=false revokes CRM for a normal tenant user only", function () {
  assert.equal(
    canAccessCrmForTenantUser({
      isMaster: false,
      tenantCrm: true,
      allowedProducts: ["bi", "crm"],
      crmUserEnabled: false,
    }),
    false
  );
  assert.deepEqual(
    applyCrmUserAccessToProducts(["bi", "crm"], { crmUserEnabled: false, tenantCrm: true }),
    ["bi"]
  );
  assert.deepEqual(
    applyCrmUserAccessToProducts(["bi", "crm"], { crmUserEnabled: true, tenantCrm: true }),
    ["bi", "crm"]
  );
  assert.deepEqual(
    applyCrmUserAccessToProducts(["bi", "crm"], { crmUserEnabled: null, tenantCrm: true }),
    ["bi", "crm"]
  );
});

test("missing grant row is legacy-allow when the tenant already has CRM", function () {
  assert.equal(canAccessCrmForTenantUser({ tenantCrm: true, crmUserEnabled: null }), true);
  assert.equal(canAccessCrmForTenantUser({ allowedProducts: ["bi", "crm"], crmUserEnabled: undefined }), true);
  assert.equal(canAccessCrmForTenantUser({ tenantCrm: false, allowedProducts: ["bi"], crmUserEnabled: null }), false);
});

test("lists stay tenant-scoped — no cross-tenant membership leakage", function () {
  const user = {
    isMaster: false,
    memberships: [{ tenantId: "t-yb" }],
  };
  assert.equal(userVisibleOnCrmTenant(user, "t-yb"), true);
  assert.equal(userVisibleOnCrmTenant(user, "t-mg"), false);
  assert.equal(userVisibleOnCrmTenant({ isMaster: true, memberships: [] }, "t-mg"), true);
  assert.equal(userVisibleOnCrmTenant({ memberships: [{ tenantId: "t-mg" }] }, "t-yb"), false);
});

test("backfill plan is idempotent and never updates existing grants", function () {
  const existing = uniqueCrmUserAccessKeys([
    { userId: "demo", tenantId: "yb" },
    { userId: "pat", tenantId: "yb" },
  ]);
  const first = planCrmUserAccessBackfill({
    existing: existing,
    salesmanPairs: [
      { userId: "pat", tenantId: "yb" },
      { userId: "lee", tenantId: "yb" },
    ],
    demoPairs: [{ userId: "demo", tenantId: "yb" }],
    tenantCrmPairs: [{ userId: "sam", tenantId: "mg" }],
  });
  assert.deepEqual(first.insert, [
    { userId: "lee", tenantId: "yb" },
    { userId: "sam", tenantId: "mg" },
  ]);
  assert.equal(first.skippedExisting, 2);

  const again = planCrmUserAccessBackfill({
    existing: existing.concat(first.insert),
    salesmanPairs: [
      { userId: "pat", tenantId: "yb" },
      { userId: "lee", tenantId: "yb" },
    ],
    demoPairs: [{ userId: "demo", tenantId: "yb" }],
    tenantCrmPairs: [{ userId: "sam", tenantId: "mg" }],
  });
  assert.deepEqual(again.insert, []);
  assert.equal(again.skippedExisting, 4);
});

test("store probes crm_user_access before CREATE and never ALTERs nte_*", function () {
  const store = read("app/lib/auth/crmUserAccessStore.ts");
  const sql = read("app/lib/auth/crmUserAccess.sql");
  const probe = store.indexOf("SELECT 1 FROM public.crm_user_access LIMIT 0");
  const create = store.indexOf("CREATE TABLE IF NOT EXISTS public.crm_user_access");
  assert.ok(probe >= 0, "missing probe");
  assert.ok(create >= 0, "missing CREATE");
  assert.ok(probe < create, "must probe before CREATE");
  assert.equal(store.indexOf("ALTER TABLE"), -1);
  assert.doesNotMatch(store, /ALTER TABLE public\.nte_/i);
  assert.match(store, /Do not use CRM_DATABASE_URL/);
  assert.match(store, /ON CONFLICT \(user_id, tenant_id\) DO NOTHING/);
  assert.match(store, /force_demo IS TRUE/);
  assert.match(store, /NOT EXISTS/);
  assert.equal(CRM_USER_ACCESS_TABLE, "public.crm_user_access");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.crm_user_access/);
  assert.match(sql, /ON CONFLICT \(user_id, tenant_id\) DO NOTHING/);
  assert.doesNotMatch(sql, /ALTER TABLE public\.nte_/i);
  assert.match(sql, /Do NOT run against CRM_DATABASE_URL/);
});

test("Demo seed still writes CRM book and the new grant without NTE ALTER", function () {
  const sql = read("scripts/seed-demo-user.sql");
  const seed = read("scripts/seed-demo-login.mjs");
  assert.match(sql, /crm_user_salesman/);
  assert.match(sql, /crm_user_access/);
  assert.match(sql, /ON CONFLICT \(user_id, tenant_id\) DO NOTHING/);
  assert.match(seed, /crm_user_access/);
  assert.match(seed, /forceDemo/);
  assert.doesNotMatch(sql, /\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:public\.)?nte_/i);
});
