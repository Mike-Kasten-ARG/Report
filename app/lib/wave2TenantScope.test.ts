import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { buildGmroi, buildLacking, buildOverview, productRollup, type InventoryBundle, type ProductMeta, type WarehouseCell } from "./inventoryLib";
import { skuInventoryRatios } from "./inventoryRatios";
import { exceptionRows } from "./opsWarehouseCore";
import type { TenantScope } from "./tenant-scope";
import { isCombinedScope, masterKey, withTenantField } from "./tenantScopeQuery";

function scopeOf(tags: string[]): TenantScope {
  const tenants = tags.map(function (tag) {
    return { id: tag, tag: tag, name: tag };
  });
  return {
    mode: tags.length > 1 ? "combined" : "single",
    tenants: tenants,
    tenantIds: tags.slice(),
    tenantTags: tags.slice(),
    salesmanByTenant: Object.fromEntries(tags.map(function (tag) { return [tag, null]; })),
    demo: false,
    cacheKey: "tenants=" + tags.join(","),
    primary: tenants[0],
  };
}

const EMPTY_Q = {
  products: [] as string[],
  ranks: [] as string[],
  warehouses: [] as string[],
  lines: [] as string[],
  priceGroups: [] as string[],
  vendors: [] as string[],
  demand: null as string | null,
  valueAnalysis: null as string | null,
};

function cell(partial: Partial<WarehouseCell> & { prod: string; warehouse: string }): WarehouseCell {
  return {
    tenant: partial.tenant,
    prod: partial.prod,
    warehouse: partial.warehouse,
    oh: partial.oh || 0,
    value: partial.value || 0,
    unitCost: partial.unitCost || 0,
    onPo: partial.onPo || 0,
    inbound: partial.inbound || 0,
    outbound: partial.outbound || 0,
    committed: partial.committed || 0,
    avail: partial.avail || 0,
    whseRank: partial.whseRank || "",
    overallRank: partial.overallRank || "",
  };
}

function product(prod: string, extras?: Partial<ProductMeta>): ProductMeta {
  return {
    tenant: extras && extras.tenant,
    prod: prod,
    productLine: extras && extras.productLine ? extras.productLine : "Unknown",
    priceGroup: extras && extras.priceGroup ? extras.priceGroup : "Unknown",
    vendor: extras && extras.vendor ? extras.vendor : "ACME",
    overallRank: extras && extras.overallRank ? extras.overallRank : "A",
    avgWeekly: extras && extras.avgWeekly != null ? extras.avgWeekly : 2,
    peakWeekly: extras && extras.peakWeekly != null ? extras.peakWeekly : 2,
    weeksSold: extras && extras.weeksSold != null ? extras.weeksSold : 6,
    revenue12w: extras && extras.revenue12w != null ? extras.revenue12w : 100,
    gp12w: extras && extras.gp12w != null ? extras.gp12w : 40,
    units12w: extras && extras.units12w != null ? extras.units12w : 24,
    demandType: extras && extras.demandType ? extras.demandType : "Uniform Demand",
  };
}

function sharedSkuBundle(): InventoryBundle {
  return {
    asOf: "2026-10-01",
    weekly: [],
    cells: [
      cell({ tenant: "cpg", prod: "1001", warehouse: "1", oh: 10, value: 200 }),
      cell({ tenant: "bf", prod: "1001", warehouse: "1", oh: 5, value: 80 }),
    ],
    products: [
      product("1001", { tenant: "cpg", revenue12w: 120, gp12w: 48, vendor: "ACME" }),
      product("1001", { tenant: "bf", revenue12w: 60, gp12w: 18, vendor: "ACME" }),
    ],
  };
}

test("withTenantField is a no-op in single-tenant mode", function () {
  const row = { prod: "1001", value: 10 };
  assert.equal(withTenantField(row, "cpg", false), row);
  assert.equal(Object.prototype.hasOwnProperty.call(withTenantField(row, "cpg", false), "tenant"), false);
  assert.deepEqual(withTenantField(row, "cpg", true), { prod: "1001", value: 10, tenant: "cpg" });
});

function tenantBundle(tag: string): InventoryBundle {
  const all = sharedSkuBundle();
  return {
    asOf: all.asOf,
    weekly: [],
    cells: all.cells.filter(function (row) { return row.tenant === tag; }),
    products: all.products.filter(function (row) { return row.tenant === tag; }),
  };
}

test("inventory combined lists keep shared SKU codes as two rows and omit tenant in single mode", function () {
  const singleCpg = buildOverview(tenantBundle("cpg"), { ...EMPTY_Q, tenantScope: scopeOf(["cpg"]) });
  const singleBf = buildOverview(tenantBundle("bf"), { ...EMPTY_Q, tenantScope: scopeOf(["bf"]) });
  const combined = buildOverview(sharedSkuBundle(), { ...EMPTY_Q, tenantScope: scopeOf(["bf", "cpg"]) });

  assert.equal(singleCpg.kpis.totalValue + singleBf.kpis.totalValue, combined.kpis.totalValue);
  assert.equal(singleCpg.kpis.totalOnHand + singleBf.kpis.totalOnHand, combined.kpis.totalOnHand);
  assert.equal(singleCpg.kpis.productCount + singleBf.kpis.productCount, combined.kpis.productCount);
  assert.equal(combined.topOh.length, 2);
  assert.equal(combined.topOh.filter(function (row) { return row.prod === "1001"; }).length, 2);
  assert.deepEqual(
    combined.topOh.map(function (row) { return row.tenant; }).sort(),
    ["bf", "cpg"]
  );
  assert.equal(Object.prototype.hasOwnProperty.call(singleCpg.topOh[0], "tenant"), false);
});

test("combined GMROI is recomputed from summed GP and inventory, not averaged", function () {
  const cpg = buildGmroi(tenantBundle("cpg"), { ...EMPTY_Q, tenantScope: scopeOf(["cpg"]) });
  const bf = buildGmroi(tenantBundle("bf"), { ...EMPTY_Q, tenantScope: scopeOf(["bf"]) });
  const combined = buildGmroi(sharedSkuBundle(), { ...EMPTY_Q, tenantScope: scopeOf(["bf", "cpg"]) });
  const expected = skuInventoryRatios({
    sales12w: cpg.kpis.sales12w + bf.kpis.sales12w,
    gp12w: cpg.kpis.gp12w + bf.kpis.gp12w,
    inventoryValue: cpg.kpis.inventoryValue + bf.kpis.inventoryValue,
  });
  assert.equal(combined.kpis.gp12w, cpg.kpis.gp12w + bf.kpis.gp12w);
  assert.equal(combined.kpis.inventoryValue, cpg.kpis.inventoryValue + bf.kpis.inventoryValue);
  assert.equal(combined.kpis.gmroi, expected.gmroi);
  const averaged = ((cpg.kpis.gmroi || 0) + (bf.kpis.gmroi || 0)) / 2;
  assert.notEqual(combined.kpis.gmroi, averaged);
  assert.equal(combined.topGmroi.length, 2);
  assert.equal(combined.byVendor.length, 2);
  assert.deepEqual(
    combined.byVendor.map(function (row) { return row.tenant; }).sort(),
    ["bf", "cpg"]
  );
  assert.equal(Object.prototype.hasOwnProperty.call(cpg.topGmroi[0], "tenant"), false);
});

test("inventory rollup and shorts keep (tenant, prod) as the entity key", function () {
  const rolled = productRollup(sharedSkuBundle().cells, sharedSkuBundle().products);
  assert.equal(rolled.length, 2);
  assert.equal(rolled[0].oh + rolled[1].oh, 15);
  const lacking = buildLacking(sharedSkuBundle(), { ...EMPTY_Q, tenantScope: scopeOf(["bf", "cpg"]) });
  const codes = lacking.worst.map(function (row) { return row.prod; }).concat(
    lacking.zeroOh.map(function (row) { return row.prod; })
  );
  const uniqueTenants = new Set(
    lacking.worst.concat(lacking.zeroOh).map(function (row) { return row.tenant; }).filter(Boolean)
  );
  assert.ok(codes.indexOf("1001") >= 0);
  assert.equal(uniqueTenants.size >= 1, true);
});

test("ops warehouse exceptions do not merge the same SKU across tenants", function () {
  const demand = [
    { tenant: "cpg", prod: "1001", warehouse: "1", ordered: 10, shipped: 4, bo: 6 },
    { tenant: "bf", prod: "1001", warehouse: "1", ordered: 8, shipped: 2, bo: 6 },
  ];
  const stock = {
    [masterKey("cpg", "1001") + "\t1"]: { oh: 0, committed: 0, onPo: 0, avail: 0, rank: "A" },
    [masterKey("bf", "1001") + "\t1"]: { oh: 2, committed: 0, onPo: 0, avail: 1, rank: "A" },
  };
  const rows = exceptionRows(demand, stock, true);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map(function (row) { return row.tenant; }).sort(), ["bf", "cpg"]);
  const single = exceptionRows(demand, stock, false);
  assert.equal(Object.prototype.hasOwnProperty.call(single[0], "tenant"), false);
});

test("Wave 2 routes 403 out-of-access tenant and 400 combined writes via scope helpers", function () {
  const predict = fs.readFileSync(path.join(process.cwd(), "app/api/predict/route.ts"), "utf8");
  assert.match(predict, /requireApiTenantScope/);
  assert.match(predict, /requireSingleTenantScope/);
  assert.match(predict, /surface === "crm"/);
  const tenantScope = fs.readFileSync(path.join(process.cwd(), "app/lib/tenant-scope.ts"), "utf8");
  assert.match(tenantScope, /403/);
  assert.match(tenantScope, /Pick one tenant/);
  assert.equal(isCombinedScope(scopeOf(["bf", "cpg"])), true);
  assert.equal(isCombinedScope(scopeOf(["cpg"])), false);
});

test("Wave 2 entity SQL groups by tenant plus the business code", function () {
  const files = [
    "app/lib/returnsLib.ts",
    "app/lib/opsLib.ts",
    "app/lib/opsWarehouseSlices.ts",
    "app/lib/purchasingLib.ts",
    "app/lib/predictive/sales.ts",
    "app/lib/inventoryLib.ts",
  ];
  for (let i = 0; i < files.length; i++) {
    const src = fs.readFileSync(path.join(process.cwd(), files[i]), "utf8");
    assert.match(src, /tenant_tag/, files[i] + " should select tenant_tag");
    assert.match(src, /GROUP BY 1, 2|GROUP BY tenant_tag/, files[i] + " should group by tenant plus code");
  }
});
