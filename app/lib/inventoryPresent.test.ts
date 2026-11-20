import assert from "node:assert/strict";
import { test } from "node:test";
import { applyDemoOverlay } from "./demo/overlay";
import {
  compareInventorySku,
  compareNullableNumber,
  coreWarehouseTotalsFromValueRows,
  fillAndSortDemandSeries,
  groupWarehouseDonut,
  inventorySkuKey,
  lastDemandWeekStarts,
  normalizeWarehouseKey,
  normalizeWeekIso,
  pickLatestInventoryValueRows,
  slicesWarehouseTotalsFromValueRows,
  toDemandChartSeries,
  warehouseMatches,
} from "./inventoryPresent";
import { buildOverview, filterCells, gmroiExportRows, productRollup } from "./inventoryLib";
import { fmtTurns, ratioOrInfinite, skuInventoryRatios } from "./inventoryRatios";
import { mergeCoreSlices } from "./useCoreThenSlices";
import type { InventoryBundle, WarehouseCell } from "./inventoryLib";

const NOW = new Date("2026-10-18T16:00:00.000Z");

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

test("inventorySkuKey case-folds tenant and SKU and keeps an empty-tenant key", function () {
  assert.equal(inventorySkuKey("BF", "Sku-Share"), inventorySkuKey("bf", "SKU-SHARE"));
  assert.equal(inventorySkuKey(" bf ", " SKU-SHARE "), "bf\tsku-share");
  assert.equal(inventorySkuKey("", "SKU-SHARE"), "\tsku-share");
  assert.equal(inventorySkuKey(null, "SKU-SHARE"), "\tsku-share");
  assert.notEqual(inventorySkuKey("", "SKU-SHARE"), inventorySkuKey("bf", "SKU-SHARE"));
  assert.notEqual(inventorySkuKey("", "SKU-SHARE"), "SKU-SHARE");
  assert.notEqual(inventorySkuKey("", "SKU-SHARE"), "sku-share");
});

test("compareInventorySku tie-breaks by prod then tenant", function () {
  assert.ok(compareInventorySku({ prod: "A", tenant: "cpg" }, { prod: "B", tenant: "bf" }) < 0);
  assert.ok(compareInventorySku({ prod: "A", tenant: "bf" }, { prod: "A", tenant: "cpg" }) < 0);
  assert.equal(compareInventorySku({ prod: "A", tenant: "bf" }, { prod: "A", tenant: "bf" }), 0);
});

test("compareInventorySku pins mixed-case and digit ties in UTF-16 order", function () {
  function sku(prod: string, tenant: string) {
    return { prod: prod, tenant: tenant };
  }
  const sameTenant = [sku("abc10", "bf"), sku("ABC2", "bf"), sku("Abc2", "bf"), sku("abc1", "bf")];
  assert.deepEqual(
    sameTenant
      .slice()
      .sort(compareInventorySku)
      .map(function (row) {
        return row.prod;
      }),
    ["ABC2", "Abc2", "abc1", "abc10"]
  );

  const sameProd = [sku("abc1", "cpg"), sku("abc1", "BF"), sku("abc1", "bf")];
  assert.deepEqual(
    sameProd
      .slice()
      .sort(compareInventorySku)
      .map(function (row) {
        return row.tenant;
      }),
    ["BF", "bf", "cpg"]
  );

  const mixed = [
    sku("abc10", "cpg"),
    sku("Abc2", "bf"),
    sku("abc1", "cpg"),
    sku("ABC2", "bf"),
    sku("abc1", "bf"),
    sku("Abc2", "cpg"),
    sku("abc10", "bf"),
    sku("ABC2", "cpg"),
  ];
  assert.deepEqual(
    mixed
      .slice()
      .sort(compareInventorySku)
      .map(function (row) {
        return row.prod + "\t" + row.tenant;
      }),
    ["ABC2\tbf", "ABC2\tcpg", "Abc2\tbf", "Abc2\tcpg", "abc1\tbf", "abc1\tcpg", "abc10\tbf", "abc10\tcpg"]
  );
});

test("normalizeWeekIso prefers the calendar date, not a month label or weekday dump", function () {
  assert.equal(normalizeWeekIso(new Date("2026-08-31T00:00:00.000Z")), "2026-08-31");
  assert.equal(normalizeWeekIso("2026-07-27"), "2026-07-27");
  assert.equal(normalizeWeekIso("Mon Aug 03 2026 00:00:00 GMT+0000 (Coordinated Universal Time)"), "2026-08-03");
  assert.equal(normalizeWeekIso("2026-10-05T00:00:00.000Z"), "2026-10-05");
});

test("fillAndSortDemandSeries orders by week date and fills the missing Sep 28 slot", function () {
  const rows = [
    { week: new Date("2026-08-31T00:00:00.000Z"), units: 8, sales: 80 },
    { week: "Mon Jul 27 2026 00:00:00 GMT+0000 (Coordinated Universal Time)", units: 1, sales: 10 },
    { week: "2026-10-05", units: 11, sales: 110 },
    { week: "2026-10-12T00:00:00.000Z", units: 12, sales: 120 },
    { week: "2026-09-07", units: 9, sales: 90 },
    { week: "2026-08-03", units: 3, sales: 30 },
    { week: "2026-08-10", units: 4, sales: 40 },
    { week: "2026-08-17", units: 5, sales: 50 },
    { week: "2026-08-24", units: 6, sales: 60 },
    { week: "2026-09-14", units: 10, sales: 100 },
    { week: "2026-09-21", units: 7, sales: 70 },
  ];
  const series = fillAndSortDemandSeries(rows, NOW);
  const weeks = series.map((row) => row.week);
  assert.deepEqual(weeks, lastDemandWeekStarts(NOW));
  assert.equal(weeks.length, 12);
  assert.deepEqual(weeks, [
    "2026-07-27",
    "2026-08-03",
    "2026-08-10",
    "2026-08-17",
    "2026-08-24",
    "2026-08-31",
    "2026-09-07",
    "2026-09-14",
    "2026-09-21",
    "2026-09-28",
    "2026-10-05",
    "2026-10-12",
  ]);
  const sep28 = series.find((row) => row.week === "2026-09-28");
  assert.ok(sep28);
  assert.equal(sep28.units, 0);
  assert.equal(sep28.sales, 0);
  const labels = toDemandChartSeries(rows, function (iso) {
    const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const parts = iso.split("-");
    return month[Number(parts[1]) - 1] + " " + Number(parts[2]);
  }, NOW).map((row) => row.label);
  assert.deepEqual(labels, [
    "Jul 27",
    "Aug 3",
    "Aug 10",
    "Aug 17",
    "Aug 24",
    "Aug 31",
    "Sep 7",
    "Sep 14",
    "Sep 21",
    "Sep 28",
    "Oct 5",
    "Oct 12",
  ]);
  assert.notDeepEqual(labels, [
    "Aug 3",
    "Aug 10",
    "Aug 17",
    "Aug 24",
    "Aug 31",
    "Jul 27",
    "Oct 5",
    "Oct 12",
    "Sep 7",
    "Sep 14",
    "Sep 21",
  ]);
});

test("old label/Date-dump sort is the after-load week order from prod", function () {
  const dumps = [
    "Mon Aug 03 2026 00:00:00 GMT+0000 (Coordinated Universal Time)",
    "Mon Aug 10 2026 00:00:00 GMT+0000 (Coordinated Universal Time)",
    "Mon Aug 17 2026 00:00:00 GMT+0000 (Coordinated Universal Time)",
    "Mon Aug 24 2026 00:00:00 GMT+0000 (Coordinated Universal Time)",
    "Mon Aug 31 2026 00:00:00 GMT+0000 (Coordinated Universal Time)",
    "Mon Jul 27 2026 00:00:00 GMT+0000 (Coordinated Universal Time)",
    "Mon Oct 05 2026 00:00:00 GMT+0000 (Coordinated Universal Time)",
    "Mon Oct 12 2026 00:00:00 GMT+0000 (Coordinated Universal Time)",
    "Mon Sep 07 2026 00:00:00 GMT+0000 (Coordinated Universal Time)",
    "Mon Sep 14 2026 00:00:00 GMT+0000 (Coordinated Universal Time)",
    "Mon Sep 21 2026 00:00:00 GMT+0000 (Coordinated Universal Time)",
  ];
  const byDump = dumps.slice().sort();
  assert.deepEqual(
    byDump.map((d) => d.slice(4, 10)),
    ["Aug 03", "Aug 10", "Aug 17", "Aug 24", "Aug 31", "Jul 27", "Oct 05", "Oct 12", "Sep 07", "Sep 14", "Sep 21"]
  );
  const fixed = fillAndSortDemandSeries(
    dumps.map((week, i) => ({ week: week, units: i + 1, sales: 0 })),
    NOW
  ).map((row) => row.week);
  assert.equal(fixed[0], "2026-07-27");
  assert.equal(fixed[5], "2026-08-31");
  assert.equal(fixed[9], "2026-09-28");
  assert.equal(fixed[11], "2026-10-12");
});

test("warehouse CHAR/padding and 02 vs 2 collapse to one slice", function () {
  assert.equal(normalizeWarehouseKey("02"), "2");
  assert.equal(normalizeWarehouseKey("2 "), "2");
  assert.equal(normalizeWarehouseKey(" 2"), "2");
  assert.equal(normalizeWarehouseKey(2), "2");
  assert.equal(normalizeWarehouseKey("01"), "1");
  assert.ok(warehouseMatches("02", ["2"]));
  assert.ok(warehouseMatches("2", ["02"]));
  const rows = groupWarehouseDonut(
    [
      { warehouse: "02", value: 21000, oh: 0 },
      { warehouse: "2", value: 21000, oh: 0 },
      { warehouse: "2  ", value: 0, oh: 0 },
      { warehouse: "01", value: 3730000, oh: 10 },
      { warehouse: "3", value: 31000, oh: 4 },
    ],
    "value"
  );
  const twos = rows.filter((row) => row.label === "2");
  assert.equal(twos.length, 1);
  assert.equal(twos[0].value, 42000);
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  assert.ok(Math.abs(twos[0].value / total - 42000 / total) < 1e-12);
});

test("zero-value cells must not re-push Warehouse 2 (the after-load duplicate)", function () {
  const rows = groupWarehouseDonut(
    [
      { warehouse: "2", value: 0, oh: -40 },
      { warehouse: "2", value: 0, oh: -45 },
      { warehouse: "2", value: 21000, oh: 0 },
      { warehouse: "1", value: 3730000, oh: 100 },
      { warehouse: "3", value: 31000, oh: 8 },
    ],
    "value"
  );
  assert.deepEqual(
    rows.filter((row) => row.label === "2").map((row) => row.value),
    [21000]
  );
  const oh = groupWarehouseDonut(
    [
      { warehouse: "2", value: 21000, oh: -85 },
      { warehouse: "1", value: 3730000, oh: 100 },
      { warehouse: "3", value: 31000, oh: 8 },
    ],
    "oh"
  );
  const wh2 = oh.find((row) => row.label === "2");
  assert.ok(wh2);
  assert.equal(wh2.value, -85);
});

test("slices buildOverview path: Date dumps sort, warehouse 2 merges, Rank D is a dash", function () {
  const bundle: InventoryBundle = {
    asOf: "2026-10-18",
    cells: [
      cell({ prod: "WH2A", warehouse: "02", value: 21000, oh: -40, overallRank: "C" }),
      cell({ prod: "WH2B", warehouse: "2", value: 0, oh: -45, overallRank: "C" }),
      cell({ prod: "WH1", warehouse: "01", value: 3730000, oh: 100, overallRank: "A" }),
      cell({ prod: "WH3", warehouse: "3", value: 31000, oh: 8, overallRank: "B" }),
      cell({ prod: "RANKD", warehouse: "1", value: 0, oh: 0, overallRank: "D" }),
    ],
    products: [
      product("WH2A", { overallRank: "C", demandType: "Uniform Demand", revenue12w: 100, gp12w: 20 }),
      product("WH2B", { overallRank: "C", demandType: "Uniform Demand", revenue12w: 50, gp12w: 10 }),
      product("WH1", { overallRank: "A", demandType: "Uniform Demand", revenue12w: 8000, gp12w: 2000 }),
      product("WH3", { overallRank: "B", demandType: "Uniform Demand", revenue12w: 400, gp12w: 80 }),
      product("RANKD", {
        overallRank: "D",
        demandType: "Variable Demand",
        revenue12w: 4470.09,
        gp12w: 900,
        avgWeekly: 2,
      }),
    ],
    weekly: [
      { prod: "WH1", week: "Mon Aug 31 2026 00:00:00 GMT+0000 (Coordinated Universal Time)", units: 5, sales: 50, gp: 10 },
      { prod: "WH1", week: new Date("2026-07-27T00:00:00.000Z"), units: 4, sales: 40, gp: 8 },
      { prod: "WH1", week: "2026-10-05", units: 3, sales: 30, gp: 6 },
      { prod: "WH1", week: "2026-10-12", units: 2, sales: 20, gp: 4 },
      { prod: "WH1", week: "2026-09-07", units: 1, sales: 10, gp: 2 },
    ],
  };
  const slices = buildOverview(bundle, EMPTY_Q, { now: NOW });
  const weeks = slices.demandSeries.map((row: { week: string }) => row.week);
  assert.deepEqual(weeks, lastDemandWeekStarts(NOW));
  assert.equal(slices.demandSeries.find((row: { week: string }) => row.week === "2026-09-28").units, 0);

  const valueTwos = slices.valueByWarehouse.filter((row: { label: string }) => row.label === "2");
  assert.equal(valueTwos.length, 1);
  assert.equal(valueTwos[0].value, 21000);
  const ohTwos = slices.onHandByWarehouse.filter((row: { label: string }) => row.label === "2");
  assert.equal(ohTwos.length, 1);
  assert.equal(ohTwos[0].value, -85);

  const rankD = slices.turnoverByRank.find((row: { rank: string }) => row.rank === "D");
  assert.ok(rankD);
  assert.equal(rankD.variable, null);
  assert.equal(rankD.variableInfinite, false);
  assert.equal(fmtTurns(rankD.variable, rankD.variableInfinite), "—");
  assert.equal(String(fmtTurns(rankD.variable, rankD.variableInfinite)).indexOf("Infinity"), -1);

  assert.ok(warehouseMatches("02", ["2"]));
  const filtered = buildOverview(bundle, Object.assign({}, EMPTY_Q, { warehouses: ["2"] }), { now: NOW });
  assert.equal(filtered.valueByWarehouse.length, 1);
  assert.equal(filtered.valueByWarehouse[0].label, "2");
});

test("after-load merge + Demo overlay keep week order and a single warehouse 2", function () {
  const core = {
    partial: "core",
    demandSeries: [
      { week: "2026-07-27", units: 1, sales: 10 },
      { week: "2026-08-31", units: 2, sales: 20 },
      { week: "2026-09-21", units: 3, sales: 30 },
      { week: "2026-10-05", units: 4, sales: 40 },
      { week: "2026-10-12", units: 5, sales: 50 },
    ],
    valueByWarehouse: [
      { label: "1", value: 3910000 },
      { label: "2", value: 37000 },
      { label: "3", value: 37000 },
    ],
    onHandByWarehouse: [
      { label: "1", value: 100 },
      { label: "2", value: -85 },
      { label: "3", value: 8 },
    ],
  };
  const slicesRaw = {
    partial: "slices",
    demandSeries: fillAndSortDemandSeries(
      [
        { week: "Mon Aug 31 2026 00:00:00 GMT+0000 (Coordinated Universal Time)", units: 2, sales: 20 },
        { week: new Date("2026-07-27T00:00:00.000Z"), units: 1, sales: 10 },
        { week: "2026-10-05", units: 4, sales: 40 },
        { week: "2026-10-12", units: 5, sales: 50 },
        { week: "2026-09-21", units: 3, sales: 30 },
      ],
      NOW
    ),
    valueByWarehouse: groupWarehouseDonut(
      [
        { warehouse: "1", value: 3730000 },
        { warehouse: "02", value: 21000 },
        { warehouse: "2", value: 0 },
        { warehouse: "3", value: 31000 },
      ],
      "value"
    ),
    onHandByWarehouse: groupWarehouseDonut(
      [
        { warehouse: "1", oh: 100 },
        { warehouse: "2", oh: -85 },
        { warehouse: "3", oh: 8 },
      ],
      "oh"
    ),
  };
  const merged = mergeCoreSlices(core, slicesRaw);
  const demo = applyDemoOverlay(merged);
  const real = merged;

  for (const payload of [real, demo]) {
    const weeks = payload.demandSeries.map((row: { week: string }) => normalizeWeekIso(row.week));
    assert.deepEqual(weeks, lastDemandWeekStarts(NOW));
    assert.equal(
      payload.valueByWarehouse.filter((row: { label: string }) => normalizeWarehouseKey(row.label) === "2").length,
      1
    );
    assert.equal(payload.onHandByWarehouse.find((row: { label: string }) => row.label === "2").value, -85);
  }
});

test("zero stock turnover is null / em dash, never Infinity, and sorts last", function () {
  assert.deepEqual(ratioOrInfinite(4470.09, 0), { value: null, infinite: false });
  assert.deepEqual(ratioOrInfinite(0, 0), { value: null, infinite: false });
  assert.deepEqual(ratioOrInfinite(100, null as unknown as number), { value: null, infinite: false });
  const sku = skuInventoryRatios({ sales12w: 4470.09, gp12w: 900, inventoryValue: 0 });
  assert.equal(sku.turns, null);
  assert.equal(sku.turnsInfinite, false);
  assert.equal(sku.dio, null);
  assert.equal(fmtTurns(sku.turns, sku.turnsInfinite), "—");
  assert.equal(fmtTurns(null, true), "—");
  const rows = [
    { rank: "A", turns: 4.2 },
    { rank: "D", turns: null },
    { rank: "B", turns: 1.1 },
  ];
  const desc = rows.slice().sort((a, b) => compareNullableNumber(a.turns, b.turns, "desc"));
  const asc = rows.slice().sort((a, b) => compareNullableNumber(a.turns, b.turns, "asc"));
  assert.deepEqual(
    desc.map((row) => row.rank),
    ["A", "B", "D"]
  );
  assert.deepEqual(
    asc.map((row) => row.rank),
    ["B", "A", "D"]
  );
});

test("core and slices warehouse totals match when nte_inventory_value has whole-row duplicates", function () {
  const rows = [
    {
      tenant_id: "demo",
      prod_num: "SKU-A",
      loaded_at: "2026-10-01T00:00:00.000Z",
      "01_stock_value": 3913006.96,
      "02_stock_value": 36860.84,
      "03_stock_value": 37482.51,
      "01_oh": 10,
      "02_oh": -85,
      "03_oh": 8,
    },
    {
      tenant_id: "demo",
      prod_num: " SKU-A ",
      loaded_at: "2026-10-18T06:00:00.000Z",
      "01_stock_value": 3913006.96,
      "02_stock_value": 36860.84,
      "03_stock_value": 37482.51,
      "01_oh": 10,
      "02_oh": -85,
      "03_oh": 8,
    },
    {
      tenant_id: "demo",
      prod_num: "SKU-B",
      loaded_at: "2026-10-18T06:00:00.000Z",
      "01_stock_value": 100,
      "02_stock_value": 0,
      "03_stock_value": 0,
      "01_oh": 1,
      "02_oh": 0,
      "03_oh": 0,
    },
  ];
  const naiveWh2 = rows.reduce((sum, row) => sum + Number(row["02_stock_value"] || 0), 0);
  assert.ok(naiveWh2 > 36860.84, "summing every load inflates warehouse 2");
  assert.equal(pickLatestInventoryValueRows(rows).length, 2);
  const core = coreWarehouseTotalsFromValueRows(rows);
  const slices = slicesWarehouseTotalsFromValueRows(rows);
  assert.deepEqual(core, slices);
  assert.equal(core.find((row) => row.label === "2")?.value, 36860.84);
  assert.equal(core.find((row) => row.label === "1")?.value, 3913006.96 + 100);
});

test("pickLatestInventoryValueRows folds tenant+SKU case so mixed-case loads do not double-count", function () {
  const rows = [
    {
      tenant_id: "BF",
      prod_num: "sku-a",
      loaded_at: "2026-10-01T00:00:00.000Z",
      "01_stock_value": 10,
      "01_oh": 1,
    },
    {
      tenant_id: "bf",
      prod_num: "SKU-A",
      loaded_at: "2026-10-18T06:00:00.000Z",
      "01_stock_value": 20,
      "01_oh": 2,
    },
  ];
  const picked = pickLatestInventoryValueRows(rows);
  assert.equal(picked.length, 1);
  assert.equal(picked[0]["01_stock_value"], 20);
  const core = coreWarehouseTotalsFromValueRows(rows);
  const slices = slicesWarehouseTotalsFromValueRows(rows);
  assert.deepEqual(core, slices);
  assert.equal(core.find((row) => row.label === "1")?.value, 20);
});

test("combined inventory All warehouse totals equal the sum of per-tenant totals", function () {
  const shared = {
    "01_stock_value": 2000000,
    "02_stock_value": 0,
    "01_oh": 10,
    "02_oh": 0,
  };
  const bfOnly = {
    tenant_id: "bf",
    prod_num: "SKU-BF",
    loaded_at: "2026-10-18T06:00:00.000Z",
    "01_stock_value": 890000,
    "02_stock_value": 0,
    "01_oh": 4,
    "02_oh": 0,
  };
  const bfShare = Object.assign({ tenant_id: "bf", prod_num: "SKU-SHARE", loaded_at: "2026-10-18T06:00:00.000Z" }, shared);
  const cpgShare = {
    tenant_id: "cpg",
    prod_num: "SKU-SHARE",
    loaded_at: "2026-10-17T06:00:00.000Z",
    "01_stock_value": 240000,
    "02_stock_value": 0,
    "01_oh": 3,
    "02_oh": 0,
  };
  const bf = slicesWarehouseTotalsFromValueRows([bfShare, bfOnly]);
  const cpg = slicesWarehouseTotalsFromValueRows([cpgShare]);
  const all = slicesWarehouseTotalsFromValueRows([bfShare, bfOnly, cpgShare]);
  const sumOf = function (rows: { value: number }[]) {
    return rows.reduce(function (sum, row) {
      return sum + row.value;
    }, 0);
  };
  assert.equal(sumOf(bf), 2890000);
  assert.equal(sumOf(cpg), 240000);
  assert.equal(sumOf(all), sumOf(bf) + sumOf(cpg));
  assert.equal(sumOf(all), 3130000);
  const lastWriteWithoutTenant = 890000 + 240000;
  assert.notEqual(sumOf(all), lastWriteWithoutTenant);
});

test("combined buildOverview All equals the sum of per-tenant totals", function () {
  const bfBundle: InventoryBundle = {
    asOf: "2026-10-18",
    cells: [
      cell({ prod: "SKU-SHARE", warehouse: "1", value: 2000000, oh: 10 }),
      cell({ prod: "SKU-BF", warehouse: "1", value: 890000, oh: 4 }),
    ],
    products: [product("SKU-SHARE"), product("SKU-BF")],
    weekly: [],
  };
  const cpgBundle: InventoryBundle = {
    asOf: "2026-10-17",
    cells: [cell({ prod: "SKU-SHARE", warehouse: "1", value: 240000, oh: 3 })],
    products: [product("SKU-SHARE")],
    weekly: [],
  };
  const allBundle: InventoryBundle = {
    asOf: "2026-10-18",
    cells: bfBundle.cells.concat(cpgBundle.cells),
    products: [product("SKU-SHARE"), product("SKU-BF")],
    weekly: [],
  };
  const bf = buildOverview(bfBundle, EMPTY_Q, { now: NOW });
  const cpg = buildOverview(cpgBundle, EMPTY_Q, { now: NOW });
  const all = buildOverview(allBundle, EMPTY_Q, { now: NOW });
  assert.equal(all.kpis.totalValue, bf.kpis.totalValue + cpg.kpis.totalValue);
  assert.equal(all.kpis.totalOnHand, bf.kpis.totalOnHand + cpg.kpis.totalOnHand);
  assert.equal(all.kpis.totalValue, 3130000);
});

test("gmroiExportRows keeps turns and GMROI numeric or null, not an em dash", function () {
  const bundle: InventoryBundle = {
    asOf: "2026-10-18",
    cells: [
      cell({ prod: "OK", warehouse: "1", value: 400, oh: 4, overallRank: "A" }),
      cell({ prod: "ZERO", warehouse: "1", value: 0, oh: 0, overallRank: "D" }),
    ],
    products: [
      product("OK", { overallRank: "A", demandType: "Uniform Demand", revenue12w: 1200, gp12w: 300 }),
      product("ZERO", { overallRank: "D", demandType: "Variable Demand", revenue12w: 4470.09, gp12w: 900 }),
    ],
    weekly: [],
  };
  const exported = gmroiExportRows(bundle, EMPTY_Q);
  const ok = exported.find((row: { prod: string }) => row.prod === "OK");
  const zero = exported.find((row: { prod: string }) => row.prod === "ZERO");
  assert.ok(ok);
  assert.ok(zero);
  assert.equal(typeof ok.turns, "number");
  assert.equal(typeof ok.gmroi, "number");
  assert.equal(zero.turns, null);
  assert.equal(zero.gmroi, null);
  assert.notEqual(zero.turns, "—");
  assert.notEqual(zero.gmroi, "Infinity");
});

test("All inventory rollup keeps each tenant's shared SKU rank, attributes, and unit cost", function () {
  const bfShare = cell({
    tenant: "bf",
    prod: "SKU-SHARE",
    warehouse: "1",
    oh: 10,
    value: 2000000,
    unitCost: 200000,
    overallRank: "A",
  });
  const cpgShare = cell({
    tenant: "cpg",
    prod: "SKU-SHARE",
    warehouse: "1",
    oh: 3,
    value: 240000,
    unitCost: 80000,
    overallRank: "D",
  });
  const bfOnly = cell({
    tenant: "bf",
    prod: "SKU-BF",
    warehouse: "1",
    oh: 4,
    value: 890000,
    unitCost: 222500,
    overallRank: "B",
  });
  const products = [
    product("SKU-SHARE", {
      tenant: "bf",
      overallRank: "A",
      vendor: "BF Vendor",
      productLine: "BF Line",
      revenue12w: 100,
      gp12w: 20,
    }),
    product("SKU-SHARE", {
      tenant: "cpg",
      overallRank: "D",
      vendor: "CPG Vendor",
      productLine: "CPG Line",
      revenue12w: 50,
      gp12w: 10,
    }),
    product("SKU-BF", { tenant: "bf", overallRank: "B", vendor: "BF Vendor" }),
  ];
  const allCells = [bfShare, cpgShare, bfOnly];
  const all = productRollup(allCells, products);
  const shareRows = all.filter((row) => row.prod === "SKU-SHARE");
  assert.equal(shareRows.length, 2);
  const bfRow = shareRows.find((row) => row.tenant === "bf");
  const cpgRow = shareRows.find((row) => row.tenant === "cpg");
  assert.ok(bfRow);
  assert.ok(cpgRow);
  assert.equal(bfRow.overallRank, "A");
  assert.equal(cpgRow.overallRank, "D");
  assert.equal(bfRow.vendor, "BF Vendor");
  assert.equal(cpgRow.vendor, "CPG Vendor");
  assert.equal(bfRow.productLine, "BF Line");
  assert.equal(cpgRow.productLine, "CPG Line");
  assert.equal(bfRow.value, 2000000);
  assert.equal(cpgRow.value, 240000);
  assert.equal(bfRow.unitCost, 200000);
  assert.equal(cpgRow.unitCost, 80000);
  assert.notEqual(bfRow.unitCost, cpgRow.unitCost);
  assert.notEqual(bfRow.overallRank, cpgRow.overallRank);

  const bfOnlyRollup = productRollup([bfShare, bfOnly], products.filter((p) => p.tenant === "bf"));
  const cpgOnlyRollup = productRollup([cpgShare], products.filter((p) => p.tenant === "cpg"));
  assert.equal(bfOnlyRollup.length, 2);
  assert.equal(cpgOnlyRollup.length, 1);
  assert.equal(bfOnlyRollup.find((row) => row.prod === "SKU-SHARE")?.value, 2000000);
  assert.equal(cpgOnlyRollup[0].value, 240000);
  assert.equal(bfOnlyRollup.find((row) => row.prod === "SKU-SHARE")?.overallRank, "A");
  assert.equal(cpgOnlyRollup[0].overallRank, "D");

  const rankA = filterCells(
    { asOf: "2026-10-18", cells: allCells, products: products, weekly: [] },
    Object.assign({}, EMPTY_Q, { ranks: ["A"] })
  );
  assert.equal(rankA.products.length, 1);
  assert.equal(rankA.products[0].tenant, "bf");
  assert.equal(rankA.products[0].overallRank, "A");
  assert.equal(rankA.cells.length, 1);
  assert.equal(rankA.cells[0].tenant, "bf");
});
