/**
 * Combined All inventory drilldown: shared SKUs must keep a tenant column
 * and per-tenant rank / attributes / unit cost (#465 / #466).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { attachDrillTenant, withTenantColumn } from "./tenantScopeQuery";

function read(rel: string) {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

const COMBINED = {
  mode: "combined" as const,
  tenants: [
    { id: "t-bf", tag: "bf", name: "Brown & Foltz" },
    { id: "t-cpg", tag: "cpg", name: "CPG" },
  ],
};

const SINGLE = {
  mode: "single" as const,
  tenants: [{ id: "t-bf", tag: "bf", name: "Brown & Foltz" }],
};

const PRODUCT_COLS = [
  { key: "prod", label: "Product" },
  { key: "rank", label: "Overall rank" },
  { key: "unitCost", label: "Unit cost" },
];

test("inventory drilldown All prepends a tenant column and labels each shared SKU row", function () {
  const columns = withTenantColumn(COMBINED, PRODUCT_COLS);
  assert.equal(columns[0].key, "tenantLabel");
  assert.equal(columns[0].label, "Tenant");
  assert.equal(columns.length, PRODUCT_COLS.length + 1);

  const bf = attachDrillTenant(
    COMBINED,
    { prod: "SKU-SHARE", rank: "A", unitCost: 200000, value: 2000000 },
    "bf"
  );
  const cpg = attachDrillTenant(
    COMBINED,
    { prod: "SKU-SHARE", rank: "D", unitCost: 80000, value: 240000 },
    "cpg"
  );
  const unknown = attachDrillTenant(
    COMBINED,
    { prod: "SKU-SHARE", rank: "C", unitCost: 1, value: 1 },
    "yb"
  );
  const unnamed = attachDrillTenant(
    { mode: "combined" as const, tenants: [{ id: "t-x", tag: "x", name: "" }] },
    { prod: "SKU-SHARE", rank: "C", unitCost: 1, value: 1 },
    "x"
  );
  assert.equal(bf.tenant, "bf");
  assert.equal(bf.tenantLabel, "Brown & Foltz");
  assert.equal(cpg.tenant, "cpg");
  assert.equal(cpg.tenantLabel, "CPG");
  assert.equal(unknown.tenant, "yb");
  assert.equal(unknown.tenantLabel, "yb");
  assert.equal(unnamed.tenant, "x");
  assert.equal(unnamed.tenantLabel, "x");
  assert.equal(bf.prod, cpg.prod);
  assert.notEqual(bf.rank, cpg.rank);
  assert.notEqual(bf.unitCost, cpg.unitCost);
  assert.notEqual(bf.value, cpg.value);
});

test("single-tenant inventory drilldown does not add a tenant column or overwrite rows", function () {
  const columns = withTenantColumn(SINGLE, PRODUCT_COLS);
  assert.deepEqual(columns, PRODUCT_COLS);
  const row = { prod: "SKU-SHARE", rank: "A", unitCost: 200000, value: 2000000 };
  assert.deepEqual(attachDrillTenant(SINGLE, row, "bf"), row);
});

test("DRILL_TENANT_COLUMN is the shared combined-drill Tenant column, including AR", function () {
  const scope = read("app/lib/tenantScopeQuery.ts");
  const drills = [
    "app/lib/loadArDrilldown.ts",
    "app/lib/loadApDrilldown.ts",
    "app/lib/loadInvoiceDrilldown.ts",
    "app/lib/loadOpenOrderDrilldown.ts",
    "app/lib/loadInventoryDrilldown.ts",
  ];
  assert.match(scope, /export const DRILL_TENANT_COLUMN = \{ key: "tenantLabel", label: "Tenant" \}/);
  assert.match(scope, /return \[DRILL_TENANT_COLUMN as T\]\.concat\(columns\)/);
  for (let i = 0; i < drills.length; i++) {
    const src = read(drills[i]);
    assert.match(src, /withTenantColumn/, drills[i] + " should prepend the shared Tenant column in combined mode");
    assert.match(src, /attachDrillTenant/, drills[i] + " should stamp tenantLabel from the book scope");
    assert.doesNotMatch(src, /key:\s*"tenant"/, drills[i] + " should not invent a second Tenant column key");
  }
});

test("inventory drilldown All uses tenant-scoped bundle grain and combined tenant helpers", function () {
  const drill = read("app/lib/loadInventoryDrilldown.ts");
  const lib = read("app/lib/inventoryLib.ts");
  const scope = read("app/lib/tenantScopeQuery.ts");
  assert.match(drill, /withTenantColumn/);
  assert.match(drill, /attachDrillTenant/);
  assert.match(scope, /export const DRILL_TENANT_COLUMN = \{ key: "tenantLabel", label: "Tenant" \}/);
  assert.match(scope, /tenantLabel: labels\[tenant\] \|\| tenant/);
  assert.match(drill, /requireScopeForRequest/);
  assert.match(drill, /inventorySkuKey/);
  assert.equal(drill.indexOf("app/lib/tenant-scope"), -1);
  assert.equal(drill.indexOf("resolveCompanyTag"), -1);
  assert.match(lib, /inventorySkuKey\(tenant, prod\)/);
  assert.match(lib, /inventorySkuKey\(tenant, prod\) \+ "\\t" \+ warehouse/);
  assert.match(lib, /compareInventorySku/);
  assert.match(lib, /addProduct\(demandAcc\[key\]\.tenant, demandAcc\[key\]\.prod\)/);
  assert.doesNotMatch(lib, /addProduct\(tab >= 0/);
  assert.doesNotMatch(lib, /key\.slice\(tab/);
  assert.match(lib, /GROUP BY 1, 2, 3/);
  assert.doesNotMatch(lib, /if \(cell\.overallRank && !rankByProd\[prod\]\)/);
  assert.doesNotMatch(lib, /if \(!attrByProd\[prod\]\)/);
  assert.equal(lib.indexOf("ALTER"), -1);
  assert.equal(lib.indexOf("UPDATE "), -1);
  assert.equal(lib.indexOf("INSERT "), -1);
  assert.equal(lib.indexOf("DELETE "), -1);
});
