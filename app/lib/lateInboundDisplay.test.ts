import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  aggregateLateLinesByPo,
  buildLateInboundLineSql,
  listedPoNums,
  overlayLateLineDisplay,
} from "./lateInboundDisplay";
import { pickPoDetailFields, poDetailOpenExtSql, poDetailQtyOpenSql } from "./purchasingSchema";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

/** Live nte_po_d names from the warehouse extract (same as poLineMap.test). */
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
  { poNum: "037557", headerOpen: 38.3, qtyOpen: 2, lineExt: 38.3 },
  { poNum: "037540", headerOpen: 709.85, qtyOpen: 11, lineExt: 709.85 },
  { poNum: "423177A", headerOpen: 1206, qtyOpen: 150, lineExt: 1206 },
  { poNum: "423180A", headerOpen: 402, qtyOpen: 50, lineExt: 402 },
  { poNum: "423326A", headerOpen: 434.16, qtyOpen: 54, lineExt: 434.16 },
  { poNum: "423921A", headerOpen: 798.24, qtyOpen: 48, lineExt: 798.24 },
];

function paint(headerOpen, lineRows) {
  const agg = aggregateLateLinesByPo(lineRows);
  const po = lineRows && lineRows[0] ? lineRows[0].po_num : "";
  return overlayLateLineDisplay(headerOpen, po ? agg[po] || null : null);
}

test("live nte_po_d aliases map qty open, product, and line ext as actbal_due * net_price", function () {
  const fields = pickPoDetailFields(LIVE_DETAIL_COLS);
  assert.equal(fields.qtyOpen, "actbal_due");
  assert.equal(fields.prod, "product");
  assert.equal(fields.price, "net_price");
  assert.equal(fields.ext, null);
  assert.equal(fields.lineNum, "line_cnt");
  const qtySql = poDetailQtyOpenSql('d."actbal_due"');
  const extSql = poDetailOpenExtSql('d."actbal_due"', 'd."net_price"', null);
  assert.match(qtySql, /actbal_due/);
  assert.doesNotMatch(qtySql, /COALESCE/);
  assert.match(extSql, /actbal_due/);
  assert.match(extSql, /net_price/);
  assert.doesNotMatch(extSql, /COALESCE/);
});

test("Eclipse QTY.OPEN / PROD / LINE.EXT aliases still win when those columns exist", function () {
  const fields = pickPoDetailFields([
    "tenant_id",
    "PO#",
    "PROD",
    "QTY.OPEN",
    "PRICE",
    "LINE.EXT",
    "LINE#",
  ]);
  assert.equal(fields.qtyOpen, "QTY.OPEN");
  assert.equal(fields.prod, "PROD");
  assert.equal(fields.ext, "LINE.EXT");
  assert.equal(fields.lineNum, "LINE#");
  const extSql = poDetailOpenExtSql('d."QTY.OPEN"', 'd."PRICE"', 'd."LINE.EXT"');
  assert.match(extSql, /LINE\.EXT/);
  assert.doesNotMatch(extSql, /QTY\.OPEN/);
});

test("example late POs keep header open $ and mapped line qty", function () {
  for (let i = 0; i < EXAMPLE_POS.length; i++) {
    const row = EXAMPLE_POS[i];
    const painted = overlayLateLineDisplay(row.headerOpen, {
      qtyOpen: row.qtyOpen,
      ext: row.lineExt,
      prods: ["SKU-" + row.poNum],
    });
    assert.equal(painted.qtyOpen, row.qtyOpen, row.poNum + " qty");
    assert.equal(painted.openLineValue, row.headerOpen, row.poNum + " open $");
    assert.equal(painted.products, "SKU-" + row.poNum);
  }
});

test("a 0 or NULL line ext never replaces a positive header open $", function () {
  const header = 38.3;
  assert.equal(overlayLateLineDisplay(header, { qtyOpen: 2, ext: 0, prods: [] }).openLineValue, header);
  assert.equal(overlayLateLineDisplay(header, { qtyOpen: 2, ext: null as any, prods: [] }).openLineValue, header);
  assert.equal(overlayLateLineDisplay(header, null).openLineValue, header);
  const fromNullRows = paint(header, [{ po_num: "037557", qty_open: null, ext: null, prod: null }]);
  assert.equal(fromNullRows.openLineValue, header);
  assert.equal(fromNullRows.qtyOpen, null);
});

test("unmapped or NULL line qty paints as dash, not 0", function () {
  assert.equal(overlayLateLineDisplay(38.3, null).qtyOpen, null);
  assert.equal(overlayLateLineDisplay(38.3, { qtyOpen: 0, ext: 38.3, prods: [] }).qtyOpen, null);
  const unmapped = paint(709.85, [{ po_num: "037540", qty_open: null, ext: null, prod: "X" }]);
  assert.equal(unmapped.qtyOpen, null);
  assert.equal(unmapped.openLineValue, 709.85);
});

test("13-PO grain case: header open $ stays, Qty Open is dash, never $0", function () {
  const header = 10863.82 / 13;
  const painted = overlayLateLineDisplay(header, { qtyOpen: 0, ext: 0, prods: ["CLOSED-LINE"] });
  assert.equal(painted.qtyOpen, null);
  assert.equal(painted.openLineValue, header);
  assert.notEqual(painted.openLineValue, 0);
  const summed = paint(header, [
    { po_num: "H-ONLY", qty_open: 0, ext: 0, prod: "A" },
    { po_num: "H-ONLY", qty_open: 0, ext: 0, prod: "B" },
  ]);
  assert.equal(summed.qtyOpen, null);
  assert.equal(summed.openLineValue, header);
});

test("line SQL is ordered by PO and line, scoped to listed POs, and has no row cap", function () {
  const sql = buildLateInboundLineSql({
    dPo: 'd."po_num"',
    prod: 'd."product"',
    qtySql: poDetailQtyOpenSql('d."actbal_due"'),
    extSql: poDetailOpenExtSql('d."actbal_due"', 'd."net_price"', null),
    lineNum: 'd."line_cnt"',
  });
  assert.match(sql, /ANY\(\$1::text\[\]\)/);
  assert.match(sql, /TRIM\(d\.tenant_id::text\) = ANY\(\$2::text\[\]\)/);
  assert.match(sql, /ORDER BY TRIM\(\(d\."po_num"\)::text\), d\."line_cnt" ASC NULLS LAST/);
  assert.doesNotMatch(sql, /\bLIMIT\b/i);
  assert.doesNotMatch(sql, /nte_po_h/);
  assert.deepEqual(listedPoNums(EXAMPLE_POS.concat(EXAMPLE_POS)), EXAMPLE_POS.map(function (row) {
    return row.poNum;
  }));
});

test("Late Inbound loader uses the overlay helpers and does not cap lines without order", function () {
  const lib = read("app/lib/purchasingLib.ts");
  const lateFn = lib.slice(lib.indexOf("export async function loadLateInbound"), lib.indexOf("export function buildOrderedPosListSql"));
  assert.match(lateFn, /listedPoNums\(out\)/);
  assert.match(lateFn, /buildLateInboundLineSql\(/);
  assert.match(lateFn, /overlayLateLineDisplay\(/);
  assert.match(lateFn, /poDetailOpenExtSql\(/);
  assert.match(lateFn, /poDetailQtyOpenSql\(/);
  assert.match(lateFn, /const lineParams = \[listedPos\]/);
  assert.match(lateFn, /tenantAnd\("d", q, lineParams\)/);
  assert.doesNotMatch(lateFn, /extraWhere:/);
  assert.match(lateFn, /limit: LATE_ROW_MAX/);
  assert.doesNotMatch(lateFn, /LIMIT " \+/);
  assert.doesNotMatch(lateFn, /INNER JOIN public\.nte_po_h h ON/);
  assert.match(lateFn, /stillDuePredicate\(/);
  assert.match(lateFn, /lateOpenPredicateSql\(/);
  assert.match(lateFn, /lateOpenSplitSelectSql\(/);
  assert.match(lateFn, /\$0 header open dollars/);
  assert.equal(lateFn.indexOf("classifyLateOpenRow"), -1);

  const schema = read("app/lib/purchasingSchema.ts");
  assert.match(schema, /actbal_due/);
  assert.match(schema, /prod: \[[\s\S]*"product"/);
  assert.match(schema, /pickPoDetailFields/);

  const page = read("app/purchasing-dash/late-inbound/page.tsx");
  assert.match(page, /\$0 header open/);
  assert.match(page, /qtyOpenCell/);
  assert.match(page, /openDollarsOf/);
  assert.equal(page.indexOf("$0 open is left off this list"), -1);
  assert.equal(page.indexOf("$0 open is not included"), -1);
});
