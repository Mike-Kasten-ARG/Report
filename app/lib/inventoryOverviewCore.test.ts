import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { INV_CORE_MONEY_SQL, INV_CORE_QUERY_CONTRACT, INV_VALUE_DEDUP_SQL } from "./inventoryOverviewCore";
import { NTE_INVENTORY_VALUE_COLUMNS } from "./inventoryPresent";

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

test("inventory core first paint does not publish GMROI or turns", function () {
  const src = readRepo("app/lib/inventoryOverviewCore.ts");
  assert.equal(src.indexOf("skuInventoryRatios"), -1);
  assert.match(src, /gmroi:\s*null/);
  assert.match(src, /turns:\s*null/);
});

test("inventory bundle demand no longer groups all-time invoice_d attributes", function () {
  const src = readRepo("app/lib/inventoryLib.ts");
  assert.equal(src.indexOf("REGEXP_REPLACE("), -1);
  assert.equal(src.indexOf('MAX(NULLIF(TRIM(d."PROD.LINE"), \'\')) as product_line') >= 0, true);
  assert.equal(src.indexOf("AND h.inv_date::date >= ((now() AT TIME ZONE 'America/New_York')::date - make_interval") >= 0, true);
  assert.equal(src.indexOf("AND NULLIF(TRIM(d.\"PROD\"), '') IS NOT NULL"), -1);
  assert.equal(src.indexOf("ORDER BY 3") >= 0, true);
  assert.equal(src.indexOf('as tenant') >= 0, true);
  assert.equal(src.indexOf("GROUP BY 1, 2, 3") >= 0, true);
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

test("inventory and brief core SUMs DISTINCT ON latest nte_inventory_value row per tenant+product", function () {
  const inv = readRepo("app/lib/inventoryOverviewCore.ts");
  const brief = readRepo("app/lib/executiveOverviewCore.ts");
  const slices = readRepo("app/lib/inventoryLib.ts");
  assert.equal(inv.indexOf(INV_VALUE_DEDUP_SQL.distinctOn) >= 0, true);
  assert.equal(inv.indexOf(INV_VALUE_DEDUP_SQL.orderBy) >= 0, true);
  assert.equal(brief.indexOf(INV_VALUE_DEDUP_SQL.distinctOn) >= 0, true);
  assert.equal(brief.indexOf(INV_VALUE_DEDUP_SQL.orderBy) >= 0, true);
  assert.equal(slices.indexOf(INV_VALUE_DEDUP_SQL.distinctOn) >= 0, true);
  assert.equal(inv.indexOf("COUNT(DISTINCT"), -1);
  assert.equal(brief.indexOf("COUNT(DISTINCT CASE WHEN") >= 0, true);
  assert.equal(brief.indexOf("COUNT(DISTINCT h."), -1);
});

test("inventory overview SQL is read-only NTE and matches invoice headers to the same tenant", function () {
  const files = ["app/lib/inventoryOverviewCore.ts", "app/lib/inventoryLib.ts"];
  for (let f = 0; f < files.length; f++) {
    const src = readRepo(files[f]);
    assert.equal(src.indexOf("ALTER"), -1);
    assert.equal(src.indexOf("UPDATE "), -1);
    assert.equal(src.indexOf("INSERT "), -1);
    assert.equal(src.indexOf("DELETE "), -1);
    assert.equal(src.indexOf("CREATE INDEX"), -1);
    assert.match(src, /TRIM\(h\.tenant_id::text\) = TRIM\(d\.tenant_id::text\)/);
    assert.match(src, /TRIM\(v\.tenant_id::text\) = ANY\(\$\{tenantTags\}::text\[\]\)/);
    assert.equal(src.indexOf("MAX(v.loaded_at) FROM"), -1);
    assert.doesNotMatch(src, /loaded_at\s*=\s*\(/);
  }
  const slices = readRepo("app/lib/inventoryLib.ts");
  assert.match(slices, /as tenant/);
  assert.match(slices, /cellKey\(tenant, prod, warehouse\)/);
});

test("nte_inventory_value dedupe SQL never references a nonexistent id column", function () {
  assert.equal(/\bid\b/.test(INV_VALUE_DEDUP_SQL.distinctOn), false);
  assert.equal(/\bid\b/.test(INV_VALUE_DEDUP_SQL.orderBy), false);
  const files = [
    "app/lib/inventoryOverviewCore.ts",
    "app/lib/executiveOverviewCore.ts",
    "app/lib/inventoryLib.ts",
    "app/lib/inventoryPresent.ts",
  ];
  const allowed = new Set<string>(NTE_INVENTORY_VALUE_COLUMNS);
  allowed.add("*");
  const colRe = /\bv\.(?:"([^"]+)"|([A-Za-z_][A-Za-z0-9_]*))/g;
  const blockRe = /SELECT DISTINCT ON \([\s\S]*?ORDER BY[\s\S]*?(?=\) v\s*$|\n\s*\) v)/gm;
  for (let f = 0; f < files.length; f++) {
    const src = readRepo(files[f]);
    assert.doesNotMatch(src, /\bv\.id\b/);
    assert.doesNotMatch(src, /v\.id DESC/);
    const blocks = src.match(blockRe) || (files[f].indexOf("inventoryPresent") >= 0 ? [INV_VALUE_DEDUP_SQL.distinctOn + " " + INV_VALUE_DEDUP_SQL.orderBy] : []);
    assert.ok(blocks.length > 0, files[f] + " should contain the dedupe SQL");
    for (let b = 0; b < blocks.length; b++) {
      let m: RegExpExecArray | null;
      colRe.lastIndex = 0;
      while ((m = colRe.exec(blocks[b]))) {
        const col = m[1] || m[2];
        assert.ok(allowed.has(col), files[f] + " dedupe SQL references unknown column " + col);
      }
    }
  }
});
