import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  aggregateLateLines,
  displayOpenValue,
  displayQtyOpen,
  lateLineOrderSql,
  listedPoInSql,
  listedPoNums,
  overlayLateOpenRow,
} from "./lateInboundDisplay";
import { mapPoDetailFields, poLineOpenExtSql } from "./purchasingSchema";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

/** Live nte_po_d columns from the warehouse extract (poLineMap.test.ts). */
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

/** Issue #566 example POs: header open $ vs line actbal_due * net_price. */
const ISSUE_566_POS = [
  { poNum: "037557", headerOpen: 38.3, qtyOpen: 2, netPrice: 19.15, product: "SKU-037557" },
  { poNum: "037540", headerOpen: 709.85, qtyOpen: 11, netPrice: 64.53181818181818, product: "SKU-037540" },
  { poNum: "423177A", headerOpen: 1206, qtyOpen: 150, netPrice: 8.04, product: "SKU-423177A" },
  { poNum: "423180A", headerOpen: 402, qtyOpen: 50, netPrice: 8.04, product: "SKU-423180A" },
  { poNum: "423326A", headerOpen: 434.16, qtyOpen: 54, netPrice: 8.04, product: "SKU-423326A" },
  { poNum: "423921A", headerOpen: 798.24, qtyOpen: 48, netPrice: 16.63, product: "SKU-423921A" },
];

function mappedLine(po: (typeof ISSUE_566_POS)[number]) {
  return {
    po_num: po.poNum,
    prod: po.product,
    qty_open: po.qtyOpen,
    ext: po.qtyOpen * po.netPrice,
  };
}

test("nte_po_d line aliases map actbal_due, product, and net_price", function () {
  const d = mapPoDetailFields(LIVE_DETAIL_COLS);
  assert.equal(d.qtyOpen, "actbal_due");
  assert.equal(d.prod, "product");
  assert.equal(d.price, "net_price");
  assert.equal(d.ext, null);
  assert.equal(d.poNum, "po_num");
  assert.equal(d.lineNum, "line_cnt");
  const schema = read("app/lib/purchasingSchema.ts");
  assert.match(schema, /qtyOpen: \[[\s\S]*actbal_due/);
  assert.match(schema, /prod: \[[\s\S]*"product"/);
  assert.match(schema, /lineNum: \[[\s\S]*line_cnt/);
});

test("line open $ is actbal_due * net_price when nte_po_d has no LINE.EXT", function () {
  const d = mapPoDetailFields(LIVE_DETAIL_COLS);
  const sql = poLineOpenExtSql("d." + JSON.stringify(d.qtyOpen), d.ext, "d." + JSON.stringify(d.price));
  assert.match(sql, /\*/);
  assert.match(sql, /actbal_due/);
  assert.match(sql, /net_price/);
  assert.equal(poLineOpenExtSql("d.qty_open", 'd."LINE.EXT"', "d.net_price").indexOf("*") < 0, true);
  assert.equal(poLineOpenExtSql(null, null, "d.net_price"), "NULL");
});

test("header open $ is never replaced by a 0 or NULL line ext", function () {
  assert.equal(displayOpenValue(38.3, 0), 38.3);
  assert.equal(displayOpenValue(38.3, null), 38.3);
  assert.equal(displayOpenValue(38.3, undefined), 38.3);
  assert.equal(displayOpenValue(709.85, 0), 709.85);
  assert.equal(displayOpenValue(38.3, 38.3), 38.3);
  assert.equal(displayOpenValue(0, 12), 12);
  assert.equal(displayOpenValue(null, 0), 0);
});

test("unmapped or zero line qty shows as null (Qty Open —)", function () {
  assert.equal(displayQtyOpen(null), null);
  assert.equal(displayQtyOpen(undefined), null);
  assert.equal(displayQtyOpen(""), null);
  assert.equal(displayQtyOpen(0), null);
  assert.equal(displayQtyOpen("0"), null);
  assert.equal(displayQtyOpen(2), 2);
  assert.equal(displayQtyOpen(11), 11);
});

test("issue 566 example POs paint line qty and line ext when actbal_due is open", function () {
  const rows = ISSUE_566_POS.map(mappedLine);
  const byPo = aggregateLateLines(rows);
  for (let i = 0; i < ISSUE_566_POS.length; i++) {
    const po = ISSUE_566_POS[i];
    const painted = overlayLateOpenRow(po.headerOpen, byPo[po.poNum]);
    assert.equal(painted.qtyOpen, po.qtyOpen, po.poNum + " qty");
    assert.ok(Math.abs(Number(painted.openLineValue) - po.headerOpen) < 0.02, po.poNum + " open $");
    assert.equal(painted.products, po.product);
  }
  const beforeBug = overlayLateOpenRow(38.3, { qtyOpen: 0, ext: 0, prods: [] });
  assert.equal(beforeBug.qtyOpen, null);
  assert.equal(beforeBug.openLineValue, 38.3);
});

test("13-PO grain: header open $ stays when every line actbal_due is 0", function () {
  const header = 10863.82;
  const noLines = overlayLateOpenRow(header, null);
  assert.equal(noLines.qtyOpen, null);
  assert.equal(noLines.openLineValue, header);
  assert.equal(noLines.products, "");

  const zeroLines = aggregateLateLines([
    { po_num: "H13-1", qty_open: 0, ext: 0, prod: "CLOSED-A" },
    { po_num: "H13-1", qty_open: 0, ext: 0, prod: "CLOSED-B" },
  ]);
  const painted = overlayLateOpenRow(header, zeroLines["H13-1"]);
  assert.equal(painted.qtyOpen, null);
  assert.equal(painted.openLineValue, header);
  assert.notEqual(painted.openLineValue, 0);
});

test("unmapped qty_open/ext (NULL aliases) keep header open $ and Qty Open —", function () {
  const byPo = aggregateLateLines([
    { po_num: "037557", qty_open: null, ext: null, prod: "SKU-037557" },
  ]);
  const painted = overlayLateOpenRow(38.3, byPo["037557"]);
  assert.equal(painted.qtyOpen, null);
  assert.equal(painted.openLineValue, 38.3);
  assert.equal(painted.products, "SKU-037557");
});

test("line query binds listed page POs in order and orders by po/line", function () {
  const listed = listedPoInSql('d."po_num"', ["037557", "423921A", "037557"], 3);
  assert.equal(listed.sql, 'TRIM((d."po_num")::text) IN ($3, $4)');
  assert.deepEqual(listed.params, ["037557", "423921A"]);
  assert.equal(listedPoInSql('d."po_num"', [], 3).sql, "FALSE");
  assert.equal(lateLineOrderSql('d."line_cnt"'), 'po_num ASC, d."line_cnt" ASC NULLS LAST');
  assert.equal(lateLineOrderSql(null), "po_num ASC");
  assert.deepEqual(
    listedPoNums([{ poNum: "037557" }, { poNum: "423921A" }, { poNum: "037557" }, { poNum: "" }]),
    ["037557", "423921A"]
  );
});

test("Late Inbound loader source-locks overlay, listed-PO lines, and header-open copy", function () {
  const lib = read("app/lib/purchasingLib.ts");
  const lateFn = lib.slice(lib.indexOf("export async function loadLateInbound"), lib.indexOf("export function buildOrderedPosListSql"));
  assert.match(lateFn, /listedPoNums\(out\)/);
  assert.match(lateFn, /listedPoInSql\(/);
  assert.match(lateFn, /lateLineOrderSql\(/);
  assert.match(lateFn, /poLineOpenExtSql\(/);
  assert.match(lateFn, /sqlMoneyNull\(qtyOpen\)/);
  assert.match(lateFn, /overlayLateOpenRow\(/);
  assert.match(lateFn, /aggregateLateLines\(/);
  assert.match(lateFn, /ORDER BY " \+\s*lateLineOrderSql/);
  assert.equal(lateFn.indexOf('" LIMIT "'), -1);
  assert.match(lateFn, /stillDuePredicate\(schema\)/);
  assert.match(lateFn, /lateOpenPredicateSql\(/);
  assert.match(lateFn, /lateOpenSplitSelectSql\(/);
  assert.match(lateFn, /POs with \$0 header open dollars are left off this list/);
  assert.equal(lateFn.indexOf("$0 open is left off this list"), -1);

  const page = read("app/purchasing-dash/late-inbound/page.tsx");
  assert.match(page, /displayOpenValue\(row\.openValue, row\.openLineValue\)/);
  assert.match(page, /displayQtyOpen\(row\.qtyOpen\)/);
  assert.match(page, /\$0 header open dollars/);
  assert.equal(page.indexOf("$0 open is not included"), -1);
  assert.equal(page.indexOf('row.openLineValue != null ? row.openLineValue : row.openValue'), -1);
});

test("Open / Ordered POs and PO detail do not share the late list overlay path", function () {
  const lib = read("app/lib/purchasingLib.ts");
  const openFn = lib.slice(lib.indexOf("export async function loadOpenPos"), lib.indexOf("async function loadPoDetail"));
  const detailFn = lib.slice(lib.indexOf("async function loadPoDetail"), lib.indexOf("async function loadReceiptRows"));
  const orderedFn = lib.slice(lib.indexOf("export async function loadOrderedPos"));
  assert.equal(openFn.indexOf("overlayLateOpenRow"), -1);
  assert.equal(openFn.indexOf("openLineValue"), -1);
  assert.match(detailFn, /mapPoDetailLines/);
  assert.equal(detailFn.indexOf("overlayLateOpenRow"), -1);
  assert.equal(orderedFn.indexOf("nte_po_d"), -1);
  const openPage = read("app/purchasing-dash/open-pos/page.tsx");
  assert.match(openPage, /moneyOrDash\(row\.openValue\)/);
  assert.equal(openPage.indexOf("openLineValue"), -1);
});
