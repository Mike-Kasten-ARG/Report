import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { exceptionRows, fillFromStockRate, OPS_WAREHOUSE_CORE_QUERY_CONTRACT, OPS_WAREHOUSE_QTY_SQL } from "./opsWarehouseCore";
import { mergeWarehouse, progressiveWarehouseUrls, warehouseLoadMode } from "./opsWarehouseMode";

function readRepo(rel: string) {
  return fs.readFileSync(path.join(process.cwd(), rel), "utf8");
}

test("warehouse core contract stays chrome-first and cheap", function () {
  assert.equal(OPS_WAREHOUSE_CORE_QUERY_CONTRACT.usesRegexpReplace, false);
  assert.equal(OPS_WAREHOUSE_CORE_QUERY_CONTRACT.usesCountDistinct, false);
  assert.equal(OPS_WAREHOUSE_CORE_QUERY_CONTRACT.usesCreateIndex, false);
  assert.equal(OPS_WAREHOUSE_CORE_QUERY_CONTRACT.driveFromInvoiceHeader, true);
  assert.equal(OPS_WAREHOUSE_CORE_QUERY_CONTRACT.skipSkuInventoryJoin, true);
  assert.equal(OPS_WAREHOUSE_CORE_QUERY_CONTRACT.noSalesOrders, true);
  assert.equal(OPS_WAREHOUSE_CORE_QUERY_CONTRACT.warehouseGrainOnly, true);
  assert.equal(OPS_WAREHOUSE_CORE_QUERY_CONTRACT.invDatePredicate, "h.inv_date::date");
  assert.equal(OPS_WAREHOUSE_QTY_SQL.indexOf("REGEXP"), -1);
});

test("warehouse core drives heat from invoice headers and skips SKU inventory / SO", function () {
  const src = readRepo("app/lib/opsWarehouseCore.ts");
  assert.equal(src.indexOf("REGEXP_REPLACE("), -1);
  assert.equal(src.indexOf("COUNT(DISTINCT"), -1);
  assert.equal(src.indexOf("CREATE INDEX"), -1);
  assert.equal(src.indexOf("ensureNteReadIndexes"), -1);
  assert.equal(src.indexOf("FROM public.nte_so_h"), -1);
  assert.equal(src.indexOf("FROM public.nte_so_d"), -1);
  assert.equal(src.indexOf("loadOpsCatalogs"), -1);
  assert.equal(src.indexOf("FROM public.nte_invoice_h h") >= 0, true);
  assert.equal(src.indexOf("INNER JOIN public.nte_invoice_d d") >= 0, true);
  assert.equal(src.indexOf("h.inv_date::date >=") >= 0, true);
  assert.equal(/\bh\.inv_date\s*>=/.test(src), false);
  assert.equal(src.indexOf("LEFT JOIN public.nte_inventory_status"), -1);
});

test("warehouse core route stays a thin lambda on the slim loader", function () {
  const src = readRepo("app/api/ops/warehouse/core/route.ts");
  assert.equal(src.indexOf("loadWarehouseCore") >= 0, true);
  assert.equal(src.indexOf("from \"../../../../lib/opsLib\""), -1);
  assert.equal(src.indexOf("loadWarehouseSlices"), -1);
  assert.equal(src.indexOf("ensureNteReadIndexes"), -1);
  assert.equal(src.indexOf("maxDuration = 15") >= 0, true);
});

test("warehouse slices use a MATERIALIZED BO demand CTE and do not REGEXP qty", function () {
  const src = readRepo("app/lib/opsWarehouseSlices.ts");
  assert.equal(src.indexOf("REGEXP_REPLACE("), -1);
  assert.equal(src.indexOf("CREATE INDEX"), -1);
  assert.equal(src.indexOf("ensureNteReadIndexes"), -1);
  assert.equal(src.indexOf("AS MATERIALIZED") >= 0, true);
  assert.equal(src.indexOf("FROM public.nte_invoice_h h") >= 0, true);
  assert.equal(src.indexOf("h.inv_date::date >=") >= 0, true);
  assert.equal(src.indexOf('NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO")') >= 0, true);
  assert.equal(/SELECT\s+\*\s+FROM/i.test(src), false);
});

test("warehouse GET is chrome-first and does not CREATE INDEX", function () {
  const src = readRepo("app/api/ops/warehouse/route.ts");
  assert.equal(src.indexOf("warehouseLoadMode") >= 0, true);
  assert.equal(src.indexOf("loadWarehouseSlices") >= 0, true);
  assert.equal(src.indexOf("from \"../../../lib/opsLib\""), -1);
  assert.equal(src.indexOf("ensureNteReadIndexes"), -1);
  assert.equal(src.indexOf("CREATE INDEX"), -1);
  assert.equal(src.indexOf("maxDuration = 60") >= 0, true);
});

test("warehouse page paints chrome via core then slices, not one blocking fetch", function () {
  const src = readRepo("app/operations-dash/warehouse/page.tsx");
  assert.equal(src.indexOf("useWarehouseLoad") >= 0, true);
  assert.equal(src.indexOf('fetch("/api/ops/warehouse"'), -1);
  assert.equal(/Hermes/i.test(src), false);
});

test("warehouse load mode and progressive URLs match Fill & Rates", function () {
  assert.equal(warehouseLoadMode(new URLSearchParams("core=1")), "core");
  assert.equal(warehouseLoadMode(new URLSearchParams("slices=1")), "slices");
  assert.equal(warehouseLoadMode(new URLSearchParams("")), "full");
  assert.deepEqual(progressiveWarehouseUrls("?warehouse=01"), {
    core: "/api/ops/warehouse/core?warehouse=01",
    slices: "/api/ops/warehouse?warehouse=01&slices=1",
  });
});

test("mergeWarehouse keeps core stock KPIs and overlays exception slices", function () {
  const merged = mergeWarehouse(
    {
      partial: "core",
      kpis: { totalOh: 10, fillFromStock: null, exceptionSkus: null },
      heat: [{ warehouse: "1", fillPct: 80, boQty: 2, oh: 10, committed: 1, onPo: 0, avail: 9 }],
      catalogs: { warehouses: ["1"], writers: [], yearMonths: [] },
    },
    {
      partial: "slices",
      kpis: { fillFromStock: 0.5, exceptionSkus: 3, agedShort: 1 },
      exceptions: [{ prod: "A" }],
      catalogs: { warehouses: [], writers: ["Lee"], yearMonths: ["2026-09"] },
    }
  );
  assert.equal(merged.partial, "full");
  assert.equal(merged.kpis.totalOh, 10);
  assert.equal(merged.kpis.fillFromStock, 0.5);
  assert.equal(merged.kpis.exceptionSkus, 3);
  assert.equal(merged.heat[0].warehouse, "1");
  assert.equal(merged.heat[0].fillPct, 80);
  assert.equal("fill" in merged.heat[0], false);
  assert.equal(merged.exceptions[0].prod, "A");
  assert.equal(merged.catalogs.warehouses[0], "1");
  assert.equal(merged.catalogs.writers[0], "Lee");
});

test("opsLib no longer seq-joins inventory_status inside warehouse demand", function () {
  const src = readRepo("app/lib/opsLib.ts");
  assert.equal(src.indexOf("export async function loadWarehouse"), -1);
  assert.equal(src.indexOf("LEFT JOIN public.nte_inventory_status"), -1);
});

test("exceptionRows and fillFromStock still key off backordered SKUs", function () {
  const demand = [
    { prod: "A", warehouse: "1", ordered: 10, shipped: 4, bo: 6 },
    { prod: "B", warehouse: "1", ordered: 5, shipped: 5, bo: 0 },
  ];
  const stock = {
    "A\t1": { oh: 0, committed: 0, onPo: 2, avail: 0, rank: "A" },
    "B\t1": { oh: 8, committed: 0, onPo: 0, avail: 8, rank: "B" },
  };
  const rows = exceptionRows(demand, stock);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].prod, "A");
  assert.equal(rows[0].reason.indexOf("OH=0") >= 0, true);
  assert.equal(fillFromStockRate(demand, stock), 0);
});
