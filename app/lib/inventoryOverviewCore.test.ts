import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { INV_CORE_MONEY_SQL, INV_CORE_QUERY_CONTRACT, INV_VALUE_DEDUP_SQL } from "./inventoryOverviewCore";

function readRepo(rel: string) {
  return fs.readFileSync(path.join(process.cwd(), rel), "utf8");
}

test("inventory core contract stays chrome-first and cheap", function () {
  assert.equal(INV_CORE_QUERY_CONTRACT.usesRegexpReplace, false);
  assert.equal(INV_CORE_QUERY_CONTRACT.usesCountDistinct, false);
  assert.equal(INV_CORE_QUERY_CONTRACT.usesCreateIndex, false);
  assert.equal(INV_CORE_QUERY_CONTRACT.hydratesWarehouseCells, false);
  assert.equal(INV_CORE_QUERY_CONTRACT.dedupesValueByProd, true);
  assert.equal(INV_CORE_QUERY_CONTRACT.scansAllInvoiceDForAttributes, false);
  assert.equal(INV_CORE_QUERY_CONTRACT.invDatePredicate, "h.inv_date::date");
  assert.equal(INV_CORE_MONEY_SQL.indexOf("REGEXP"), -1);
});

test("inventory core module does not hydrate the SKU bundle", function () {
  const src = readRepo("app/lib/inventoryOverviewCore.ts");
  assert.equal(src.indexOf("loadInventoryBundle"), -1);
  assert.equal(src.indexOf("nte_inventory_status"), -1);
  assert.equal(src.indexOf("REGEXP_REPLACE("), -1);
  assert.equal(src.indexOf("COUNT(DISTINCT"), -1);
  assert.equal(src.indexOf("CREATE INDEX"), -1);
  assert.equal(src.indexOf("CROSS JOIN LATERAL"), -1);
  assert.equal(src.indexOf("h.inv_date::date >=") >= 0, true);
  assert.equal(/\bh\.inv_date\s*>=/.test(src), false);
});

test("inventory core route stays a thin lambda on the slim loader", function () {
  const src = readRepo("app/api/inventory/overview/core/route.ts");
  assert.equal(src.indexOf("loadInventoryOverviewCore") >= 0, true);
  assert.equal(/\binventoryLib\b/.test(src), false);
});

test("inventory bundle demand no longer groups all-time invoice_d attributes", function () {
  const src = readRepo("app/lib/inventoryLib.ts");
  assert.equal(src.indexOf("REGEXP_REPLACE("), -1);
  assert.equal(src.indexOf('MAX(NULLIF(TRIM(d."PROD.LINE"), \'\')) as product_line') >= 0, true);
  assert.equal(src.indexOf("AND h.inv_date::date >= (CURRENT_DATE - make_interval") >= 0, true);
  assert.equal(src.indexOf("AND NULLIF(TRIM(d.\"PROD\"), '') IS NOT NULL"), -1);
  assert.equal(src.indexOf("ORDER BY 2") >= 0, true);
  assert.equal(src.indexOf("fillAndSortDemandSeries") >= 0, true);
  assert.equal(src.indexOf("groupWarehouseDonut") >= 0, true);
  assert.equal(src.indexOf("COUNT(DISTINCT"), -1);
});

test("inventory core demand SQL orders by the week date, not a label", function () {
  const src = readRepo("app/lib/inventoryOverviewCore.ts");
  assert.equal(src.indexOf("ORDER BY week") >= 0, true);
  assert.equal(src.indexOf("fillAndSortDemandSeries") >= 0, true);
  assert.equal(src.indexOf("COUNT(DISTINCT"), -1);
});

test("inventory and brief core SUMs DISTINCT ON latest nte_inventory_value row per product", function () {
  const inv = readRepo("app/lib/inventoryOverviewCore.ts");
  const brief = readRepo("app/lib/executiveOverviewCore.ts");
  const slices = readRepo("app/lib/inventoryLib.ts");
  assert.equal(inv.indexOf(INV_VALUE_DEDUP_SQL.distinctOn) >= 0, true);
  assert.equal(inv.indexOf(INV_VALUE_DEDUP_SQL.orderBy) >= 0, true);
  assert.equal(brief.indexOf(INV_VALUE_DEDUP_SQL.distinctOn) >= 0, true);
  assert.equal(brief.indexOf(INV_VALUE_DEDUP_SQL.orderBy) >= 0, true);
  assert.equal(slices.indexOf(INV_VALUE_DEDUP_SQL.distinctOn) >= 0, true);
  assert.equal(inv.indexOf("COUNT(DISTINCT"), -1);
  assert.equal(brief.indexOf("COUNT(DISTINCT"), -1);
});
