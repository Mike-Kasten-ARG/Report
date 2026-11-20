/**
 * Combined All inventory tenant+SKU follow-ups from #618 / #620:
 * topProducts tenant, deterministic sorts, single-tenant numbers unchanged.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildGmroi, buildLacking, buildOverview, productRollup } from "./inventoryLib";
import type { InventoryBundle, WarehouseCell } from "./inventoryLib";

const EMPTY_Q = {
  products: [] as string[],
  ranks: [] as string[],
  warehouses: [] as string[],
  lines: [] as string[],
  priceGroups: [] as string[],
  vendors: [] as string[],
  demand: null,
  valueAnalysis: null,
};

function cell(partial: Partial<WarehouseCell> & { prod: string; warehouse: string }): WarehouseCell {
  return {
    tenant: partial.tenant || "",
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

function product(prod: string, extras?: Partial<InventoryBundle["products"][number]>) {
  return {
    tenant: extras && extras.tenant ? extras.tenant : "",
    prod: prod,
    productLine: extras && extras.productLine ? extras.productLine : "Unknown",
    priceGroup: extras && extras.priceGroup ? extras.priceGroup : "Unknown",
    vendor: extras && extras.vendor ? extras.vendor : "Unknown",
    overallRank: extras && extras.overallRank ? extras.overallRank : "Unranked",
    avgWeekly: extras && extras.avgWeekly != null ? extras.avgWeekly : 1,
    peakWeekly: extras && extras.peakWeekly != null ? extras.peakWeekly : 1,
    weeksSold: extras && extras.weeksSold != null ? extras.weeksSold : 4,
    revenue12w: extras && extras.revenue12w != null ? extras.revenue12w : 0,
    gp12w: extras && extras.gp12w != null ? extras.gp12w : 0,
    units12w: extras && extras.units12w != null ? extras.units12w : 0,
    demandType: extras && extras.demandType ? extras.demandType : "Uniform Demand",
  };
}

const SINGLE_BUNDLE: InventoryBundle = {
  asOf: "2026-10-18",
  cells: [
    cell({ tenant: "bf", prod: "SKU-A", warehouse: "1", oh: 10, value: 2000, unitCost: 200, overallRank: "A" }),
    cell({ tenant: "bf", prod: "SKU-B", warehouse: "1", oh: 4, value: 800, unitCost: 200, overallRank: "B" }),
  ],
  products: [
    product("SKU-A", { tenant: "bf", overallRank: "A", revenue12w: 400, gp12w: 80, avgWeekly: 2, peakWeekly: 2 }),
    product("SKU-B", { tenant: "bf", overallRank: "B", revenue12w: 100, gp12w: 20, avgWeekly: 1, peakWeekly: 1 }),
  ],
  weekly: [],
};

test("single-tenant overview / GMROI / shorts numbers stay on the tenant+SKU grain", function () {
  const overview = buildOverview(SINGLE_BUNDLE, EMPTY_Q);
  assert.equal(overview.kpis.totalValue, 2800);
  assert.equal(overview.kpis.totalOnHand, 14);
  assert.equal(overview.kpis.productCount, 2);
  assert.equal(overview.topOh.length, 2);
  assert.equal(overview.topOh[0].prod, "SKU-A");
  assert.equal(overview.topOh[0].value, 10);
  assert.equal(overview.topOh[0].tenant, "bf");
  assert.equal(overview.topValue[0].prod, "SKU-A");
  assert.equal(overview.topValue[0].value, 2000);
  assert.equal(overview.topValue[1].prod, "SKU-B");
  assert.equal(overview.topValue[1].value, 800);

  const gmroi = buildGmroi(SINGLE_BUNDLE, EMPTY_Q);
  assert.equal(gmroi.kpis.inventoryValue, 2800);
  assert.equal(gmroi.kpis.sales12w, 500);
  assert.equal(gmroi.kpis.gp12w, 100);
  assert.equal(gmroi.kpis.skuCount, 2);
  assert.equal(gmroi.topGmroi[0].prod, "SKU-A");
  assert.equal(gmroi.topGmroi[0].tenant, "bf");

  const lacking = buildLacking(SINGLE_BUNDLE, EMPTY_Q);
  assert.equal(lacking.kpis.atRiskSkus, 2);
  assert.equal(lacking.kpis.zeroOhWithDemand, 0);
  assert.equal(lacking.kpis.shortQty, 0);
  assert.equal(lacking.worst[0].prod, "SKU-A");
  assert.equal(lacking.worst[0].tenant, "bf");
  assert.equal(lacking.worst[1].prod, "SKU-B");
  assert.equal(lacking.worst[1].tenant, "bf");
});

test("topProducts keeps tenant and tie-breaks by prod then tenant", function () {
  const bundle: InventoryBundle = {
    asOf: "2026-10-18",
    cells: [
      cell({ tenant: "cpg", prod: "SKU-A", warehouse: "1", oh: 10, value: 100, overallRank: "A" }),
      cell({ tenant: "bf", prod: "SKU-A", warehouse: "1", oh: 10, value: 100, overallRank: "A" }),
      cell({ tenant: "bf", prod: "SKU-B", warehouse: "1", oh: 10, value: 100, overallRank: "A" }),
    ],
    products: [
      product("SKU-A", { tenant: "cpg" }),
      product("SKU-A", { tenant: "bf" }),
      product("SKU-B", { tenant: "bf" }),
    ],
    weekly: [],
  };
  const overview = buildOverview(bundle, EMPTY_Q);
  assert.deepEqual(
    overview.topOh.map(function (row) {
      return { tenant: row.tenant, prod: row.prod, value: row.value };
    }),
    [
      { tenant: "bf", prod: "SKU-A", value: 10 },
      { tenant: "cpg", prod: "SKU-A", value: 10 },
      { tenant: "bf", prod: "SKU-B", value: 10 },
    ]
  );
  assert.deepEqual(
    overview.topValue.map(function (row) {
      return { tenant: row.tenant, prod: row.prod, value: row.value };
    }),
    [
      { tenant: "bf", prod: "SKU-A", value: 100 },
      { tenant: "cpg", prod: "SKU-A", value: 100 },
      { tenant: "bf", prod: "SKU-B", value: 100 },
    ]
  );
});

test("GMROI SKU sorts tie-break by prod then tenant", function () {
  const bundle: InventoryBundle = {
    asOf: "2026-10-18",
    cells: [
      cell({ tenant: "cpg", prod: "SKU-A", warehouse: "1", oh: 10, value: 100 }),
      cell({ tenant: "bf", prod: "SKU-A", warehouse: "1", oh: 10, value: 100 }),
      cell({ tenant: "bf", prod: "SKU-B", warehouse: "1", oh: 10, value: 100 }),
    ],
    products: [
      product("SKU-A", { tenant: "cpg", revenue12w: 50, gp12w: 10 }),
      product("SKU-A", { tenant: "bf", revenue12w: 50, gp12w: 10 }),
      product("SKU-B", { tenant: "bf", revenue12w: 50, gp12w: 10 }),
    ],
    weekly: [],
  };
  const gmroi = buildGmroi(bundle, EMPTY_Q);
  assert.deepEqual(
    gmroi.topGmroi.map(function (row) {
      return row.tenant + ":" + row.prod;
    }),
    ["bf:SKU-A", "cpg:SKU-A", "bf:SKU-B"]
  );
  assert.deepEqual(
    gmroi.lowGmroi.map(function (row) {
      return row.tenant + ":" + row.prod;
    }),
    ["bf:SKU-A", "cpg:SKU-A", "bf:SKU-B"]
  );
});

test("lacking sorts tie-break by prod then tenant when short qty and $ match", function () {
  const bundle: InventoryBundle = {
    asOf: "2026-10-18",
    cells: [
      cell({ tenant: "cpg", prod: "SKU-A", warehouse: "1", oh: 0, value: 0, onPo: 0, inbound: 0 }),
      cell({ tenant: "bf", prod: "SKU-A", warehouse: "1", oh: 0, value: 0, onPo: 0, inbound: 0 }),
      cell({ tenant: "bf", prod: "SKU-B", warehouse: "1", oh: 0, value: 0, onPo: 0, inbound: 0 }),
    ],
    products: [
      product("SKU-A", { tenant: "cpg", avgWeekly: 1, peakWeekly: 1 }),
      product("SKU-A", { tenant: "bf", avgWeekly: 1, peakWeekly: 1 }),
      product("SKU-B", { tenant: "bf", avgWeekly: 1, peakWeekly: 1 }),
    ],
    weekly: [],
  };
  const lacking = buildLacking(bundle, EMPTY_Q);
  assert.equal(lacking.kpis.atRiskSkus, 3);
  assert.equal(lacking.kpis.zeroOhWithDemand, 3);
  assert.deepEqual(
    lacking.worst.map(function (row) {
      return row.tenant + ":" + row.prod;
    }),
    ["bf:SKU-A", "cpg:SKU-A", "bf:SKU-B"]
  );
  assert.deepEqual(
    lacking.zeroOh.map(function (row) {
      return row.tenant + ":" + row.prod;
    }),
    ["bf:SKU-A", "cpg:SKU-A", "bf:SKU-B"]
  );
  assert.deepEqual(
    lacking.incoming.map(function (row) {
      return row.tenant + ":" + row.prod;
    }),
    ["bf:SKU-A", "cpg:SKU-A", "bf:SKU-B"]
  );
  assert.deepEqual(
    lacking.belowCover.map(function (row) {
      return row.tenant + ":" + row.prod;
    }),
    ["bf:SKU-A", "cpg:SKU-A", "bf:SKU-B"]
  );
});

test("productRollup folds mixed-case tenant+SKU cells onto one row", function () {
  const rolled = productRollup(
    [
      cell({ tenant: "BF", prod: "Sku-Share", warehouse: "1", oh: 5, value: 50 }),
      cell({ tenant: "bf", prod: "SKU-SHARE", warehouse: "1", oh: 7, value: 70 }),
    ],
    [product("SKU-SHARE", { tenant: "bf" })]
  );
  assert.equal(rolled.length, 1);
  assert.equal(rolled[0].oh, 12);
  assert.equal(rolled[0].value, 120);
});

test("combined All still equals the sum of per-tenant totals after the tenant+SKU follow-ups", function () {
  const bf: InventoryBundle = {
    asOf: "2026-10-18",
    cells: [
      cell({ tenant: "bf", prod: "SKU-SHARE", warehouse: "1", oh: 10, value: 2000000 }),
      cell({ tenant: "bf", prod: "SKU-BF", warehouse: "1", oh: 4, value: 890000 }),
    ],
    products: [product("SKU-SHARE", { tenant: "bf" }), product("SKU-BF", { tenant: "bf" })],
    weekly: [],
  };
  const cpg: InventoryBundle = {
    asOf: "2026-10-17",
    cells: [cell({ tenant: "cpg", prod: "SKU-SHARE", warehouse: "1", oh: 3, value: 240000 })],
    products: [product("SKU-SHARE", { tenant: "cpg" })],
    weekly: [],
  };
  const all: InventoryBundle = {
    asOf: "2026-10-18",
    cells: bf.cells.concat(cpg.cells),
    products: bf.products.concat(cpg.products),
    weekly: [],
  };
  const bfView = buildOverview(bf, EMPTY_Q);
  const cpgView = buildOverview(cpg, EMPTY_Q);
  const allView = buildOverview(all, EMPTY_Q);
  assert.equal(bfView.kpis.totalValue, 2890000);
  assert.equal(cpgView.kpis.totalValue, 240000);
  assert.equal(allView.kpis.totalValue, bfView.kpis.totalValue + cpgView.kpis.totalValue);
  assert.equal(allView.kpis.totalOnHand, bfView.kpis.totalOnHand + cpgView.kpis.totalOnHand);
  assert.equal(allView.kpis.productCount, bfView.kpis.productCount + cpgView.kpis.productCount);
  assert.equal(allView.kpis.productCount, 3);
  const share = allView.topValue.filter(function (row) {
    return row.prod === "SKU-SHARE";
  });
  assert.equal(share.length, 2);
  assert.deepEqual(
    share.map(function (row) {
      return row.tenant;
    }).sort(),
    ["bf", "cpg"]
  );
});
