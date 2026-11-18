import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  LATE_LINE_ROW_MAX,
  aggregateLateLinesByKey,
  buildLateInboundLineSql,
  completeLateLineRows,
  lateLineKey,
  lateLineQtySql,
  listedPoPairs,
  overlayLateLineDisplay,
  pickLateInboundLineColumns,
  trimLateLineTenantBind,
} from "./lateInboundDisplay";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

const LIVE_DETAIL_COLS = [
  "tenant_id",
  "po_num",
  "product",
  "qty",
  "actbal_due",
  "net_price",
  "price_method",
  "line_comp",
  "line_cnt",
  "est_del_date",
  "loaded_at",
];

const EXAMPLE_POS = [
  { poNum: "037557", headerOpen: 38.3, qtyOpen: 2 },
  { poNum: "037540", headerOpen: 709.85, qtyOpen: 11 },
  { poNum: "423177A", headerOpen: 1206, qtyOpen: 150 },
  { poNum: "423180A", headerOpen: 402, qtyOpen: 50 },
  { poNum: "423326A", headerOpen: 434.16, qtyOpen: 54 },
  { poNum: "423921A", headerOpen: 798.24, qtyOpen: 48 },
];

test("Late Inbound overlay maps live nte_po_d qty open and product without global aliases", function () {
  const fields = pickLateInboundLineColumns(LIVE_DETAIL_COLS);
  assert.equal(fields.qtyOpen, "actbal_due");
  assert.equal(fields.prod, "product");
  assert.equal(fields.lineNum, "line_cnt");
  const qtySql = lateLineQtySql(fields.qtyOpen);
  assert.match(qtySql, /actbal_due/);
  assert.doesNotMatch(qtySql, /COALESCE/);
});

test("Eclipse QTY.OPEN / PROD / LINE# still win on Late Inbound overlay when present", function () {
  const fields = pickLateInboundLineColumns(["tenant_id", "PO#", "PROD", "QTY.OPEN", "PRICE", "LINE.EXT", "LINE#"]);
  assert.equal(fields.qtyOpen, "QTY.OPEN");
  assert.equal(fields.prod, "PROD");
  assert.equal(fields.lineNum, "LINE#");
});

test("example late POs show mapped qty", function () {
  for (let i = 0; i < EXAMPLE_POS.length; i++) {
    const row = EXAMPLE_POS[i];
    const painted = overlayLateLineDisplay({
      qtyOpen: row.qtyOpen,
      prods: ["SKU-" + row.poNum],
    });
    assert.equal(painted.qtyOpen, row.qtyOpen, row.poNum + " qty");
    assert.equal(painted.products, "SKU-" + row.poNum);
    assert.equal(painted.openLineValue, undefined, row.poNum + " no leftover Open $ copy");
  }
});

test("overlay does not copy header Open $ onto openLineValue", function () {
  const painted = overlayLateLineDisplay({ qtyOpen: 2, prods: ["X"] });
  assert.equal("openLineValue" in painted, false);
  assert.equal(overlayLateLineDisplay(null).openLineValue, undefined);
  assert.equal(overlayLateLineDisplay({ qtyOpen: 0, prods: [] }).openLineValue, undefined);
});

test("unmapped or NULL or 0 line qty paints as dash, not 0", function () {
  assert.equal(overlayLateLineDisplay(null).qtyOpen, null);
  assert.equal(overlayLateLineDisplay({ qtyOpen: 0, prods: [] }).qtyOpen, null);
  const key = lateLineKey("cpg", "037540");
  const agg = aggregateLateLinesByKey([{ tenant_id: "cpg", po_num: "037540", qty_open: null, prod: "X" }]);
  assert.equal(overlayLateLineDisplay(agg[key] || null).qtyOpen, null);
});

test("PO 037557-shaped: 11 lines, only VSB15L24 open, Products lists that SKU only", function () {
  const lines = [
    { tenant_id: "cpg", po_num: "037557", qty_open: 0, prod: "A1EA61", line_cnt: "1" },
    { tenant_id: "cpg", po_num: "037557", qty_open: 0, prod: "VS-B17N14", line_cnt: "10" },
    { tenant_id: "cpg", po_num: "037557", qty_open: 2, prod: "VSB15L24", line_cnt: "11" },
    { tenant_id: "cpg", po_num: "037557", qty_open: 0, prod: "VS-A16A31", line_cnt: "12" },
    { tenant_id: "cpg", po_num: "037557", qty_open: 0, prod: "CLOSED-5", line_cnt: "13" },
    { tenant_id: "cpg", po_num: "037557", qty_open: 0, prod: "CLOSED-6", line_cnt: "14" },
    { tenant_id: "cpg", po_num: "037557", qty_open: 0, prod: "CLOSED-7", line_cnt: "15" },
    { tenant_id: "cpg", po_num: "037557", qty_open: 0, prod: "CLOSED-8", line_cnt: "16" },
    { tenant_id: "cpg", po_num: "037557", qty_open: 0, prod: "CLOSED-9", line_cnt: "17" },
    { tenant_id: "cpg", po_num: "037557", qty_open: 0, prod: "CLOSED-10", line_cnt: "18" },
    { tenant_id: "cpg", po_num: "037557", qty_open: 0, prod: "CLOSED-11", line_cnt: "19" },
  ];
  assert.equal(lines.length, 11);
  const painted = overlayLateLineDisplay(aggregateLateLinesByKey(lines)[lateLineKey("cpg", "037557")]);
  assert.equal(painted.qtyOpen, 2);
  assert.equal(painted.products, "VSB15L24");
  assert.equal(painted.products.indexOf("A1EA61"), -1);
  assert.equal(painted.products.indexOf("VS-B17N14"), -1);
  assert.equal(painted.products.indexOf("VS-A16A31"), -1);
});

test("all-zero open qty lines keep Qty — and Products —", function () {
  const lines = [
    { tenant_id: "cpg", po_num: "H-ONLY", qty_open: 0, prod: "A" },
    { tenant_id: "cpg", po_num: "H-ONLY", qty_open: 0, prod: "B" },
    { tenant_id: "cpg", po_num: "H-ONLY", qty_open: null, prod: "C" },
  ];
  const painted = overlayLateLineDisplay(aggregateLateLinesByKey(lines)[lateLineKey("cpg", "H-ONLY")]);
  assert.equal(painted.qtyOpen, null);
  assert.equal(painted.products, "");
});

test("13-PO grain case: Qty Open is dash when every line qty is 0", function () {
  const painted = overlayLateLineDisplay({ qtyOpen: 0, prods: ["CLOSED-LINE"] });
  assert.equal(painted.qtyOpen, null);
});

test("Qty sums only q > 0, matching Products gating, including string numerics and negatives", function () {
  const key = lateLineKey("cpg", "MIX");
  const agg = aggregateLateLinesByKey([
    { tenant_id: "cpg", po_num: "MIX", qty_open: "2.000", prod: "OPEN" },
    { tenant_id: "cpg", po_num: "MIX", qty_open: "0.00", prod: "ZERO" },
    { tenant_id: "cpg", po_num: "MIX", qty_open: " 0 ", prod: "SPACED" },
    { tenant_id: "cpg", po_num: "MIX", qty_open: -3, prod: "NEG" },
    { tenant_id: "cpg", po_num: "MIX", qty_open: "-1.5", prod: "NEGSTR" },
  ]);
  assert.equal(agg[key].qtyOpen, 2);
  assert.deepEqual(agg[key].prods, ["OPEN"]);
  const painted = overlayLateLineDisplay(agg[key]);
  assert.equal(painted.qtyOpen, 2);
  assert.equal(painted.products, "OPEN");

  const mixed = aggregateLateLinesByKey([
    { tenant_id: "cpg", po_num: "NEGPO", qty_open: 5, prod: "KEEP" },
    { tenant_id: "cpg", po_num: "NEGPO", qty_open: -4, prod: "OVER" },
  ]);
  assert.equal(mixed[lateLineKey("cpg", "NEGPO")].qtyOpen, 5);
  assert.deepEqual(mixed[lateLineKey("cpg", "NEGPO")].prods, ["KEEP"]);

  const negOnly = aggregateLateLinesByKey([{ tenant_id: "cpg", po_num: "NEGONLY", qty_open: -4, prod: "OVER" }]);
  assert.equal(negOnly[lateLineKey("cpg", "NEGONLY")].qtyOpen, 0);
  assert.equal(overlayLateLineDisplay(negOnly[lateLineKey("cpg", "NEGONLY")]).qtyOpen, null);
});

test("$3 tenant bind array elements are trimmed; SQL stays tenant_id = ANY($3)", function () {
  assert.deepEqual(trimLateLineTenantBind([" cpg ", "\tyb", "  "]), ["cpg", "yb", ""]);
  assert.deepEqual(trimLateLineTenantBind(null), []);
  const sql = buildLateInboundLineSql({
    dPo: 'd."po_num"',
    prod: "product",
    qtySql: "NULL",
    lineNum: "line_cnt",
    limit: LATE_LINE_ROW_MAX,
  });
  assert.match(sql, /TRIM\(d\.tenant_id::text\) = ANY\(\$3::text\[\]\)/);
});

test("line SQL keys listed (tenant, PO) pairs, orders, and uses a deterministic cap", function () {
  const cols = pickLateInboundLineColumns(LIVE_DETAIL_COLS);
  const sql = buildLateInboundLineSql({
    dPo: 'd."po_num"',
    prod: cols.prod,
    qtySql: lateLineQtySql(cols.qtyOpen),
    lineNum: cols.lineNum,
    limit: LATE_LINE_ROW_MAX,
  });
  assert.match(sql, /unnest\(\$1::text\[\], \$2::text\[\]\)/);
  assert.match(sql, /TRIM\(d\.tenant_id::text\) = ANY\(\$3::text\[\]\)/);
  assert.match(sql, /ORDER BY TRIM\(d\.tenant_id::text\), TRIM\(\(d\."po_num"\)::text\), d\."line_cnt" ASC NULLS LAST/);
  assert.match(sql, new RegExp("LIMIT " + (LATE_LINE_ROW_MAX + 1)));
  assert.doesNotMatch(sql, /nte_po_h/);
  assert.doesNotMatch(sql, /\bext\b/);
  const pairs = listedPoPairs(
    EXAMPLE_POS.map(function (row) {
      return { tenantId: "cpg", poNum: row.poNum };
    }).concat([{ tenantId: "cpg", poNum: "037557" }])
  );
  assert.equal(pairs.length, EXAMPLE_POS.length);
  assert.equal(pairs[0].tenant, "cpg");
  assert.equal(pairs[0].poNum, "037557");
});

test("a cap hit drops the incomplete last PO instead of a partial qty sum", function () {
  const rows = [
    { tenant_id: "cpg", po_num: "A", qty_open: 1, prod: "1" },
    { tenant_id: "cpg", po_num: "A", qty_open: 1, prod: "2" },
    { tenant_id: "cpg", po_num: "B", qty_open: 9, prod: "3" },
    { tenant_id: "cpg", po_num: "B", qty_open: 1, prod: "4" },
  ];
  const complete = completeLateLineRows(rows, 3);
  assert.equal(complete.capped, true);
  const agg = aggregateLateLinesByKey(complete.rows);
  assert.equal(agg[lateLineKey("cpg", "A")].qtyOpen, 2);
  assert.equal(agg[lateLineKey("cpg", "B")], undefined);
  assert.equal(overlayLateLineDisplay(agg[lateLineKey("cpg", "B")] || null).qtyOpen, null);
});

test("same PO# in two tenants does not mix line qty in the overlay map", function () {
  const rows = [
    { tenant_id: "cpg", po_num: "037557", qty_open: 2, prod: "CPG-SKU" },
    { tenant_id: "yb", po_num: "037557", qty_open: 99, prod: "YB-SKU" },
  ];
  const agg = aggregateLateLinesByKey(rows);
  assert.equal(agg[lateLineKey("cpg", "037557")].qtyOpen, 2);
  assert.equal(agg[lateLineKey("yb", "037557")].qtyOpen, 99);
  assert.equal(agg["037557"], undefined);
  const cpg = overlayLateLineDisplay(agg[lateLineKey("cpg", "037557")]);
  const yb = overlayLateLineDisplay(agg[lateLineKey("yb", "037557")]);
  assert.equal(cpg.qtyOpen, 2);
  assert.equal(yb.qtyOpen, 99);
  assert.equal(yb.products.indexOf("CPG-SKU"), -1);
});

test("PGlite line SQL for one tenant's listed PO does not pull the other tenant's same PO#", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  const detail = "nte_po_d";
  await db.exec(
    "CREATE SCHEMA IF NOT EXISTS public;" +
      "CREATE TABLE public." +
      detail +
      " (tenant_id text, po_num text, product text, actbal_due text, line_cnt text);" +
      "INSERT INTO public." +
      detail +
      " VALUES" +
      " ('cpg', '037557', 'CPG-SKU', '2', '1')," +
      " ('yb', '037557', 'YB-SKU', '99', '1')," +
      " ('cpg', '037540', 'OTHER', '11', '1');"
  );
  const cols = pickLateInboundLineColumns(LIVE_DETAIL_COLS);
  const sql = buildLateInboundLineSql({
    dPo: 'd."po_num"',
    prod: cols.prod,
    qtySql: lateLineQtySql(cols.qtyOpen),
    lineNum: cols.lineNum,
    limit: LATE_LINE_ROW_MAX,
  });
  const result = await db.query(sql, [["cpg"], ["037557"], trimLateLineTenantBind([" cpg ", " yb "])]);
  const rows = result.rows || [];
  assert.equal(rows.length, 1);
  assert.equal(textish(rows[0].tenant_id), "cpg");
  assert.equal(textish(rows[0].po_num), "037557");
  assert.equal(Number(rows[0].qty_open), 2);
  const mixed = await db.query(sql, [["cpg", "yb"], ["037557", "037557"], ["cpg", "yb"]]);
  const byKey = aggregateLateLinesByKey(mixed.rows || []);
  assert.equal(byKey[lateLineKey("cpg", "037557")].qtyOpen, 2);
  assert.equal(byKey[lateLineKey("yb", "037557")].qtyOpen, 99);
});

function textish(value) {
  return String(value == null ? "" : value).trim();
}

test("Late Inbound loader uses overlay helpers and leaves global aliases unused", function () {
  const lib = read("app/lib/purchasingLib.ts");
  const lateFn = lib.slice(lib.indexOf("export async function loadLateInbound"), lib.indexOf("export function buildOrderedPosListSql"));
  assert.match(lateFn, /listedPoPairs\(out\)/);
  assert.match(lateFn, /pickLateInboundLineColumns\(schema\.dCols/);
  assert.match(lateFn, /buildLateInboundLineSql\(/);
  assert.match(lateFn, /completeLateLineRows\(/);
  assert.match(lateFn, /overlayLateLineDisplay\(/);
  assert.match(lateFn, /lateLineKey\(out\[i\]\.tenantId, out\[i\]\.poNum\)/);
  assert.match(lateFn, /const lineParams = \[pairTags, pairPos\]/);
  assert.match(lateFn, /tenantAnd\("d", q, lineParams\)/);
  assert.match(lateFn, /trimLateLineTenantBind\(lineParams\[2\]\)/);
  assert.doesNotMatch(lateFn, /openLineValue/);
  assert.match(lateFn, /TRIM\(h\.tenant_id::text\) as tenant_id/);
  assert.match(lateFn, /limit: LATE_ROW_MAX/);
  assert.doesNotMatch(lateFn, /poDetailOpenExtSql/);
  assert.doesNotMatch(lateFn, /dIdent\(schema, "qtyOpen"\)/);
  assert.doesNotMatch(lateFn, /INNER JOIN public\.nte_po_h h ON/);
  assert.match(lateFn, /stillDuePredicate\(/);
  assert.match(lateFn, /lateOpenPredicateSql\(/);
  assert.match(lateFn, /lateOpenSplitSelectSql\(/);
  assert.match(lateFn, /\$0 header open dollars/);

  const overlay = read("app/lib/lateInboundDisplay.ts");
  assert.match(overlay, /Fail-safe: LATE_LINE_ROW_MAX=5000/);
  assert.match(overlay, /Later unfetched POs and any\n\/\/ straddling PO/);
  assert.doesNotMatch(overlay, /openLineValue/);
  assert.match(overlay, /q != null && q > 0/);

  const schema = read("app/lib/purchasingSchema.ts");
  assert.doesNotMatch(schema.slice(schema.indexOf("const DETAIL_ALIASES"), schema.indexOf("const RECEIPT_ALIASES")), /actbal_due/);

  const page = read("app/purchasing-dash/late-inbound/page.tsx");
  assert.match(page, /\$0 header open/);
  assert.match(page, /qtyOpenCell/);
  assert.match(page, /row\.openValue/);
  assert.equal(page.indexOf("openDollarsOf"), -1);
  assert.equal(page.indexOf("$0 open is left off this list"), -1);

  const route = read("app/api/purchasing/late-inbound/route.ts");
  assert.match(route, /key: "openValue"/);
  assert.doesNotMatch(route, /openLineValue/);
});
