import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  attachTenantScope,
  isCombinedScope,
  masterKey,
  nteTenantAnyLiteral,
  pushNteTenantAny,
  tenantCacheKeyFrom,
  tenantTagOf,
  tenantTagsFrom,
  withTenantField,
} from "./tenantScopeQuery";
import type { TenantScope } from "./tenant-scope";

function readRepo(rel: string) {
  return fs.readFileSync(path.join(process.cwd(), rel), "utf8");
}

const WAVE2_LIBS = [
  "app/lib/opsLib.ts",
  "app/lib/opsOverviewCore.ts",
  "app/lib/opsOverviewSlices.ts",
  "app/lib/opsWarehouseCore.ts",
  "app/lib/opsWarehouseSlices.ts",
  "app/lib/inventoryLib.ts",
  "app/lib/inventoryOverviewCore.ts",
  "app/lib/purchasingLib.ts",
  "app/lib/returnsLib.ts",
  "app/lib/returnsOverviewCore.ts",
  "app/lib/predictive/sales.ts",
  "app/lib/predictive/purchasing.ts",
  "app/lib/predictive/cash.ts",
];

const WAVE2_ROUTES = [
  "app/api/ops/backorders/route.ts",
  "app/api/ops/cycle-times/route.ts",
  "app/api/ops/overview/core/route.ts",
  "app/api/ops/overview/route.ts",
  "app/api/ops/warehouse/core/route.ts",
  "app/api/ops/warehouse/route.ts",
  "app/api/ops/writers/route.ts",
  "app/api/purchasing/late-inbound/route.ts",
  "app/api/purchasing/open-pos/route.ts",
  "app/api/purchasing/overview/core/route.ts",
  "app/api/purchasing/overview/route.ts",
  "app/api/purchasing/receipts/route.ts",
  "app/api/purchasing/vendors/route.ts",
  "app/api/returns/customers/route.ts",
  "app/api/returns/lines/route.ts",
  "app/api/returns/overview/core/route.ts",
  "app/api/returns/overview/route.ts",
  "app/api/returns/products/route.ts",
  "app/api/inventory/gmroi/route.ts",
  "app/api/inventory/lacking/route.ts",
  "app/api/inventory/overview/core/route.ts",
  "app/api/inventory/overview/route.ts",
  "app/api/inventory/value/route.ts",
  "app/api/predict/route.ts",
];

function scopeOf(tags: string[], salesmanByTenant: Record<string, string[] | null>, cacheKey: string): TenantScope {
  const tenants = tags.map(function (tag) {
    return { id: tag, tag: tag, name: tag };
  });
  return {
    mode: tags.length > 1 ? "combined" : "single",
    tenants: tenants,
    tenantIds: tags.slice(),
    tenantTags: tags.slice(),
    salesmanByTenant: salesmanByTenant,
    demo: false,
    cacheKey: cacheKey,
    primary: tenants[0],
  };
}

function combinedScope() {
  return scopeOf(["bf", "cpg"], { bf: null, cpg: ["AL"] }, "tenants=bf,cpg|s=combo|d=0");
}

test("tenantTagsFrom accepts a tag, a query, or a TenantScope", function () {
  assert.deepEqual(tenantTagsFrom("yb"), ["yb"]);
  assert.deepEqual(tenantTagsFrom({ companyTag: "cpg" }), ["cpg"]);
  assert.deepEqual(tenantTagsFrom(combinedScope()), ["bf", "cpg"]);
  assert.deepEqual(tenantTagsFrom({ tenantScope: combinedScope(), companyTag: "ignored" }), ["bf", "cpg"]);
});

test("tenantTagsFrom throws on an empty set instead of matching all tenants", function () {
  assert.throws(function () {
    tenantTagsFrom(null);
  }, /Tenant scope is empty/);
  assert.throws(function () {
    tenantTagsFrom({ companyTag: "   " });
  }, /Tenant scope is empty/);
});

test("cache keys prefer TenantScope.cacheKey so salesman maps cannot collide", function () {
  const open = scopeOf(["bf"], { bf: null }, "tenants=bf|s=null|d=0");
  const none = scopeOf(["bf"], { bf: [] }, "tenants=bf|s=empty|d=0");
  assert.notEqual(tenantCacheKeyFrom(open), tenantCacheKeyFrom(none));
  assert.equal(tenantCacheKeyFrom(open), "tenants=bf|s=null|d=0");
});

test("attachTenantScope keeps primary.tag for legacy companyTag readers", function () {
  const scope = combinedScope();
  const q = attachTenantScope({ branch: "10" }, scope);
  assert.equal(q.companyTag, "bf");
  assert.equal(q.tenantScope, scope);
  assert.equal(q.branch, "10");
});

test("SQL helpers are fail-closed ANY(tags) fragments", function () {
  const parts: string[] = [];
  const params: unknown[] = ["already"];
  const n = pushNteTenantAny("h", parts, params, { companyTag: "yb" }, 2);
  assert.equal(n, 2);
  assert.equal(parts[0], "TRIM(h.tenant_id::text) = ANY($2::text[])");
  assert.deepEqual(params[1], ["yb"]);
  assert.equal(nteTenantAnyLiteral("d", combinedScope()), "TRIM(d.tenant_id::text) = ANY(ARRAY['bf','cpg']::text[])");
  assert.equal(masterKey("cpg", "1001"), "cpg|1001");
  assert.equal(isCombinedScope(combinedScope()), true);
  assert.equal(tenantTagOf({ tenant_tag: "bf" }), "bf");
  assert.deepEqual(withTenantField({ prod: "1" }, "cpg", false), { prod: "1" });
  assert.deepEqual(withTenantField({ prod: "1" }, "cpg", true), { prod: "1", tenant: "cpg" });
});

test("CRM predict route uses the server-side 400 Pick one tenant guard", function () {
  const src = readRepo("app/api/predict/route.ts");
  assert.match(src, /requireSingleTenantScope/);
  assert.match(src, /surface === "crm"/);
});

test("Wave 2 loaders no longer NULL-escape tenant filters", function () {
  const escape = /::text IS NULL OR TRIM\([A-Za-z0-9_]+\.tenant_id::text\)/;
  for (let i = 0; i < WAVE2_LIBS.length; i++) {
    const src = readRepo(WAVE2_LIBS[i]);
    assert.equal(escape.test(src), false, WAVE2_LIBS[i] + " still has a NULL-escape tenant filter");
    assert.match(src, /tenantTagsFrom|nteTenantAnyLiteral|pushNteTenantAny/);
    assert.doesNotMatch(src, /scopeFromCompanyTag/, WAVE2_LIBS[i] + " must not use the removed helper");
  }
});

test("Wave 2 routes resolve TenantScope instead of requireApiTenant", function () {
  for (let i = 0; i < WAVE2_ROUTES.length; i++) {
    const src = readRepo(WAVE2_ROUTES[i]);
    assert.match(src, /requireApiTenantScope/, WAVE2_ROUTES[i]);
    assert.equal(src.indexOf("requireApiTenant("), -1, WAVE2_ROUTES[i]);
  }
});

test("predictive buy-gap joins customers with tenant in the key", function () {
  const src = readRepo("app/lib/predictive/sales.ts");
  assert.match(src, /TRIM\(h\.tenant_id::text\) as tenant_tag/);
  assert.match(src, /r ON r\.cust = l\.cust AND r\.tenant_tag = l\.tenant_tag/);
  assert.match(src, /GROUP BY 1, 2, 4/);
});
