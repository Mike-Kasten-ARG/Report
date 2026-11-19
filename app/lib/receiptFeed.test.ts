import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import {
  ASK_RECEIPT_FEED_UNLOADED,
  NO_RECEIPT_DATA_DETAIL,
  NO_RECEIPT_DATA_LOADED,
  NO_RECEIPT_DATA_NOTE,
  RECEIPT_FEED_CHECK_ID,
  RECEIPTS_MISSING_FOR_PREFIX,
  askPurchasingReceiptPayload,
  askVendor360ReceiptPayload,
  classifyReceiptFeedScope,
  collectVendorOwningTags,
  isReceiptFeedLoaded,
  owningTenantReceiptLoaded,
  packReceiptDrilldown,
  receiptFeedFlagLoaded,
  poBookRowCount,
  receiptFeedCoveragePartial,
  receiptsMissingNote,
  sqlTouchesReceipts,
  unloadedAskReceiptSqlResult,
  unloadedReceiptKpis,
} from "./receiptFeed";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

test("this tenant 0 receipt rows with a populated PO book is a coverage gap, not Healthy", function () {
  const tables = [
    { table: "nte_po_h", present: true, rows: 12116 },
    { table: "nte_po_d", present: true, rows: 51055 },
    { table: "nte_po_receipts", present: true, rows: 0 },
  ];
  assert.equal(poBookRowCount(tables), 63171);
  assert.equal(receiptFeedCoveragePartial(tables), true);
  assert.equal(isReceiptFeedLoaded(0, true), false);
  assert.equal(isReceiptFeedLoaded(12, true), true);
  assert.equal(isReceiptFeedLoaded(0, false), false);
  assert.equal(unloadedReceiptKpis().ytdCount, null);
  assert.equal(unloadedReceiptKpis().ytdValue, null);
});

test("empty state uses this companyTag COUNT, not schema presence or the global table count", function () {
  // Prod 2026-11-10: nte_po_receipts has 240,828 rows (ws/cpg/afe/aa/sup/bf) and 0 for yb.
  // hasReceipts is true because the table exists. Decision must use yb's 0, not 240828.
  const hasTable = true;
  const ybTenantRows = 0;
  const otherTenantsGlobalRows = 240828;
  assert.equal(isReceiptFeedLoaded(ybTenantRows, hasTable), false);
  assert.equal(isReceiptFeedLoaded(otherTenantsGlobalRows, hasTable), true);
  const kpis = unloadedReceiptKpis();
  assert.equal(kpis.ytdCount, null);
  assert.equal(kpis.ytdValue, null);
  assert.equal(kpis.mtdCount, null);
  assert.equal(kpis.mtdValue, null);
  assert.notEqual(kpis.ytdCount, 0);
  assert.notEqual(kpis.ytdValue, 0);
  assert.equal(
    receiptFeedCoveragePartial([
      { table: "nte_po_h", present: true, rows: 12116 },
      { table: "nte_po_d", present: true, rows: 51055 },
      { table: "nte_po_receipts", present: true, rows: ybTenantRows },
    ]),
    true
  );
  assert.equal(
    receiptFeedCoveragePartial([
      { table: "nte_po_h", present: true, rows: 8000 },
      { table: "nte_po_d", present: true, rows: 20000 },
      { table: "nte_po_receipts", present: true, rows: 81968 },
    ]),
    false
  );
});

test("missing receipt extract while PO headers landed is also a coverage gap", function () {
  assert.equal(
    receiptFeedCoveragePartial([
      { table: "nte_po_h", present: true, rows: 100 },
      { table: "nte_po_d", present: true, rows: 400 },
    ]),
    true
  );
  assert.equal(
    receiptFeedCoveragePartial([
      { table: "nte_po_h", present: true, rows: 100 },
      { table: "nte_po_d", present: true, rows: 400 },
      { table: "nte_po_receipts", present: false, rows: null },
    ]),
    true
  );
});

test("receipt rows present, or an empty PO book, are not a receipt-feed coverage gap", function () {
  assert.equal(
    receiptFeedCoveragePartial([
      { table: "nte_po_h", present: true, rows: 12116 },
      { table: "nte_po_d", present: true, rows: 51055 },
      { table: "nte_po_receipts", present: true, rows: 80 },
    ]),
    false
  );
  assert.equal(
    receiptFeedCoveragePartial([
      { table: "nte_po_h", present: true, rows: 0 },
      { table: "nte_po_d", present: true, rows: 0 },
      { table: "nte_po_receipts", present: true, rows: 0 },
    ]),
    false
  );
});

test("coach copy is No receipt data loaded and never names warehouse tables", function () {
  assert.equal(NO_RECEIPT_DATA_LOADED, "No receipt data loaded");
  assert.match(NO_RECEIPT_DATA_DETAIL, /vendor reliability/);
  assert.match(NO_RECEIPT_DATA_NOTE, /receipt feed is empty/);
  assert.doesNotMatch(NO_RECEIPT_DATA_LOADED, /nte_/i);
  assert.doesNotMatch(NO_RECEIPT_DATA_DETAIL, /nte_/i);
  assert.doesNotMatch(NO_RECEIPT_DATA_NOTE, /nte_/i);
  assert.equal(RECEIPT_FEED_CHECK_ID, "po-receipt-feed");
});

test("receipts, overview, vendors, and Import Health surface No receipt data loaded", function () {
  const files = [
    "app/purchasing-dash/receipts/page.tsx",
    "app/purchasing-dash/overview/page.tsx",
    "app/purchasing-dash/vendors/page.tsx",
    "app/purchasing-dash/open-pos/page.tsx",
    "app/mikes-360/vendor/page.tsx",
    "app/lib/purchasingLib.ts",
    "app/lib/importHealth.ts",
    "app/lib/importRecon.ts",
    "app/lib/help/bi/purchasingDash.ts",
  ];
  for (let i = 0; i < files.length; i++) {
    const src = readFileSync(join(root, files[i]), "utf8");
    assert.match(src, /No receipt data loaded|NO_RECEIPT_DATA_LOADED|NO_RECEIPT_DATA_NOTE/, files[i]);
  }
  const health = readFileSync(join(root, "app/lib/importHealth.ts"), "utf8");
  assert.match(health, /nte_po_receipts", required: true/);
  assert.match(health, /coveragePartial/);
  const lib = readFileSync(join(root, "app/lib/purchasingLib.ts"), "utf8");
  assert.match(lib, /receiptFeedLoaded/);
  assert.match(lib, /countTenantReceiptRows/);
  assert.match(lib, /No recent receipts/);
});

test("combined scope keeps loaded-tenant totals and lists Receipts missing for tags", function () {
  const mixed = classifyReceiptFeedScope({
    hasTable: true,
    scopedTags: ["ws", "yb"],
    loadedTags: ["ws"],
  });
  assert.equal(mixed.receiptFeedLoaded, true);
  assert.deepEqual(mixed.loadedTags, ["ws"]);
  assert.deepEqual(mixed.missingTags, ["yb"]);
  assert.equal(mixed.note.indexOf(RECEIPTS_MISSING_FOR_PREFIX + "yb") >= 0, true);
  assert.match(mixed.note, /Totals exclude those tenants/);
  const none = classifyReceiptFeedScope({
    hasTable: true,
    scopedTags: ["yb"],
    loadedTags: [],
  });
  assert.equal(none.receiptFeedLoaded, false);
  assert.deepEqual(none.missingTags, ["yb"]);
  assert.equal(none.note.indexOf(NO_RECEIPT_DATA_LOADED) >= 0, true);
  const all = classifyReceiptFeedScope({
    hasTable: true,
    scopedTags: ["ws", "aa"],
    loadedTags: ["aa", "ws"],
  });
  assert.equal(all.allLoaded, true);
  assert.equal(all.note, "");
  assert.equal(receiptsMissingNote(["yb", "afe"]), "Receipts missing for: yb, afe. Totals exclude those tenants.");
});

test("receipts drilldown pack does not emit revenue 0 when the tenant feed is unloaded", function () {
  const unloaded = packReceiptDrilldown(
    {
      receiptFeedLoaded: false,
      rows: [],
      totals: { matching: 0, loaded: 0, totalValue: null, poCount: 0 },
      ruleNote: NO_RECEIPT_DATA_LOADED,
    },
    { total: 0, lineCount: 0, poCount: 0 }
  );
  assert.equal(unloaded.revenue, null);
  assert.equal(unloaded.lineCount, null);
  assert.equal(unloaded.poCount, null);
  assert.equal(unloaded.feed_loaded, false);
  assert.equal(unloaded.note, NO_RECEIPT_DATA_LOADED);
  assert.notEqual(unloaded.revenue, 0);
  const windowZero = packReceiptDrilldown(
    {
      receiptFeedLoaded: true,
      rows: [],
      totals: { matching: 0, loaded: 0, totalValue: 0, poCount: 0 },
    },
    { total: 0, lineCount: 0, poCount: 0 }
  );
  assert.equal(windowZero.revenue, 0);
  assert.equal(windowZero.feed_loaded, true);
  const partial = packReceiptDrilldown(
    {
      receiptFeedLoaded: true,
      receiptFeedMissingTags: ["yb"],
      totals: { matching: 12, totalValue: 4400, poCount: 4 },
    },
    { total: 0, lineCount: 0, poCount: 0 }
  );
  assert.equal(partial.revenue, 4400);
  assert.match(String(partial.note), /Receipts missing for: yb/);
});

test("Ask purchasing payload tells the model the receipt feed is not loaded", function () {
  assert.equal(receiptFeedFlagLoaded(undefined), false);
  assert.equal(receiptFeedFlagLoaded(true), true);
  const unknown = askPurchasingReceiptPayload(undefined);
  assert.equal(unknown.feed_loaded, false);
  assert.equal(unknown.receivedValueYtd, null);
  assert.equal(unknown.receiptNote, ASK_RECEIPT_FEED_UNLOADED);
  const omitted = packReceiptDrilldown(undefined, { total: 0, lineCount: 0, poCount: 0 });
  assert.equal(omitted.feed_loaded, false);
  assert.equal(omitted.revenue, null);
  const yb = askPurchasingReceiptPayload({
    receiptFeedLoaded: false,
    receiptFeedMissingTags: ["yb"],
    kpis: { receivedValueYtd: 0 },
  });
  assert.equal(yb.feed_loaded, false);
  assert.equal(yb.receivedValueYtd, null);
  assert.equal(yb.receiptNote, ASK_RECEIPT_FEED_UNLOADED);
  assert.match(yb.receiptNote || "", /Do not answer 0/);
  const mixed = askPurchasingReceiptPayload({
    receiptFeedLoaded: true,
    receiptFeedMissingTags: ["yb"],
    kpis: { receivedValueYtd: 12500 },
  });
  assert.equal(mixed.feed_loaded, true);
  assert.equal(mixed.receivedValueYtd, 12500);
  assert.match(String(mixed.receiptNote), /Receipts missing for: yb/);
  const sql = unloadedAskReceiptSqlResult(["yb"]);
  assert.equal(sql.feed_loaded, false);
  assert.deepEqual(sql.rows, []);
  assert.match(sql.note, /yb/);
  assert.equal(sql.receiptNote, sql.note);
  assert.match(sql.receiptNote, /Do not answer 0/);
  assert.equal(sqlTouchesReceipts("SELECT COUNT(*) FROM nte_po_receipts r"), true);
  assert.equal(sqlTouchesReceipts("SELECT COUNT(*) FROM nte_po_h h"), false);
});

test("combined-mode vendor rows and POs gate on the owning tenant feed, not the sibling", function () {
  const mixed = classifyReceiptFeedScope({
    hasTable: true,
    scopedTags: ["ws", "yb"],
    loadedTags: ["ws"],
  });
  assert.equal(mixed.receiptFeedLoaded, true);
  assert.equal(owningTenantReceiptLoaded(mixed, "yb"), false);
  assert.equal(owningTenantReceiptLoaded(mixed, ["yb"]), false);
  assert.equal(owningTenantReceiptLoaded(mixed, "ws"), true);
  assert.equal(owningTenantReceiptLoaded(mixed, ["ws", "yb"]), true);
  const none = classifyReceiptFeedScope({
    hasTable: true,
    scopedTags: ["yb"],
    loadedTags: [],
  });
  assert.equal(owningTenantReceiptLoaded(none, "yb"), false);
  assert.equal(owningTenantReceiptLoaded(none, []), false);
  const all = classifyReceiptFeedScope({
    hasTable: true,
    scopedTags: ["ws", "aa"],
    loadedTags: ["aa", "ws"],
  });
  assert.equal(owningTenantReceiptLoaded(all, "aa"), true);
});

test("receipt-only rows from a loaded tag stay loaded", function () {
  const mixed = classifyReceiptFeedScope({
    hasTable: true,
    scopedTags: ["ws", "yb"],
    loadedTags: ["ws"],
  });
  const owning = collectVendorOwningTags([], [{ vendor: "Acme Receipts", tenant_id: "ws" }]);
  assert.deepEqual(owning["Acme Receipts"], ["ws"]);
  assert.equal(owningTenantReceiptLoaded(mixed, owning["Acme Receipts"]), true);
  const receivedYtd = owningTenantReceiptLoaded(mixed, owning["Acme Receipts"]) ? 4400 : null;
  assert.equal(receivedYtd, 4400);
  assert.notEqual(receivedYtd, null);
  const lib = readFileSync(join(root, "app/lib/purchasingLib.ts"), "utf8");
  const loadVendors = lib.slice(lib.indexOf("export async function loadVendors"), lib.indexOf("export async function loadLateInbound"));
  assert.match(loadVendors, /collectVendorOwningTags\(vendorTagRows,\s*receivedRows\)/);
  assert.match(loadVendors, /TRIM\(r\.tenant_id::text\) as tenant_id/);
  assert.match(loadVendors, /GROUP BY 1, 2/);
  const feed = readFileSync(join(root, "app/lib/receiptFeed.ts"), "utf8");
  const collect = feed.slice(feed.indexOf("export function collectVendorOwningTags"), feed.indexOf("export function receiptsMissingTitle"));
  assert.match(collect, /add\(headerRows\)/);
  assert.match(collect, /add\(receiptRows\)/);
});

test("an unknown owner fails closed", function () {
  const mixed = classifyReceiptFeedScope({
    hasTable: true,
    scopedTags: ["ws", "yb"],
    loadedTags: ["ws"],
  });
  assert.equal(mixed.receiptFeedLoaded, true);
  assert.equal(owningTenantReceiptLoaded(mixed, []), false);
  assert.equal(owningTenantReceiptLoaded(mixed, ""), false);
  assert.equal(owningTenantReceiptLoaded(mixed, "   "), false);
  assert.equal(owningTenantReceiptLoaded(mixed, ["", "  "]), false);
  assert.equal(owningTenantReceiptLoaded(mixed, null), false);
  assert.equal(owningTenantReceiptLoaded(mixed, undefined), false);
  const blankHeader = collectVendorOwningTags([{ vendor: "Blank Co", tenant_id: "" }, { vendor: "Blank Co", tenant_id: null }], []);
  assert.deepEqual(blankHeader["Blank Co"] || [], []);
  assert.equal(owningTenantReceiptLoaded(mixed, blankHeader["Blank Co"]), false);
  const receivedYtd = owningTenantReceiptLoaded(mixed, blankHeader["Blank Co"]) ? 0 : null;
  assert.equal(receivedYtd, null);
});

test("blank header owner plus a receipt from a loaded tenant counts as loaded", function () {
  const mixed = classifyReceiptFeedScope({
    hasTable: true,
    scopedTags: ["ws", "yb"],
    loadedTags: ["ws"],
  });
  const owning = collectVendorOwningTags(
    [{ vendor: "Mixed Co", tenant_id: "" }, { vendor: "Mixed Co", tenant_id: "   " }],
    [{ vendor: "Mixed Co", tenant_id: "ws" }]
  );
  assert.deepEqual(owning["Mixed Co"], ["ws"]);
  assert.equal(owningTenantReceiptLoaded(mixed, owning["Mixed Co"]), true);
  const receivedYtd = owningTenantReceiptLoaded(mixed, owning["Mixed Co"]) ? 12500 : null;
  assert.equal(receivedYtd, 12500);
});

test("Ask get_vendor_360 payload is feed_loaded false with null dollars for an unloaded tenant", function () {
  const unknown = askVendor360ReceiptPayload(undefined);
  assert.equal(unknown.feed_loaded, false);
  assert.equal(unknown.receiptsYtd, null);
  assert.equal(unknown.receiptsYtdCount, null);
  assert.equal(unknown.receiptNote, ASK_RECEIPT_FEED_UNLOADED);
  const yb = askVendor360ReceiptPayload({
    receiptFeedLoaded: false,
    kpis: { receiptsYtd: 0, receiptsYtdCount: 0 },
  });
  assert.equal(yb.feed_loaded, false);
  assert.equal(yb.receiptsYtd, null);
  assert.equal(yb.receiptsYtdCount, null);
  assert.notEqual(yb.receiptsYtd, 0);
  const loaded = askVendor360ReceiptPayload({
    receiptFeedLoaded: true,
    kpis: { receiptsYtd: 4400, receiptsYtdCount: 12 },
  });
  assert.equal(loaded.feed_loaded, true);
  assert.equal(loaded.receiptsYtd, 4400);
  assert.equal(loaded.receiptsYtdCount, 12);
});

test("loaders count nte_po_receipts for this companyTag and never use po_receipts or line_comp dollars", function () {
  const schema = readFileSync(join(root, "app/lib/purchasingSchema.ts"), "utf8");
  assert.match(schema, /hasReceipts:\s*rCols\.length\s*>\s*0/);
  const lib = readFileSync(join(root, "app/lib/purchasingLib.ts"), "utf8");
  assert.match(lib, /loadReceiptFeedScope/);
  assert.match(lib, /EXISTS \(SELECT 1 FROM public\.nte_po_receipts r WHERE TRIM\(r\.tenant_id::text\) = TRIM\(t\.tag\) LIMIT 1\)/);
  assert.match(lib, /receiptFeedMissingTags/);
  assert.match(lib, /TRIM\(" \+ alias \+ "\.tenant_id::text\) = ANY\(/);
  assert.doesNotMatch(lib, /FROM\s+(public\.)?po_receipts\b/);
  assert.doesNotMatch(lib, /\bline_comp\b/);
  assert.doesNotMatch(lib, /\bactbal_due\b/);
  const health = readFileSync(join(root, "app/lib/importHealth.ts"), "utf8");
  assert.match(health, /WHERE TRIM\(" \+ alias \+ "\." \+ quoteIdent\(tenantCol\) \+ "::text\) = \$/);
  assert.doesNotMatch(health, /FROM\s+(public\.)?po_receipts\b/);
  const recon = readFileSync(join(root, "app/lib/importRecon.ts"), "utf8");
  assert.doesNotMatch(recon, /FROM\s+(public\.)?po_receipts\b/);
  const dash = readFileSync(join(root, "app/lib/receiptFeed.ts"), "utf8");
  assert.doesNotMatch(dash, /FROM\s+(public\.)?po_receipts\b/);
  const drill = readFileSync(join(root, "app/lib/loadPurchasingDrilldown.ts"), "utf8");
  assert.match(drill, /packReceiptDrilldown/);
  const askTools = readFileSync(join(root, "app/lib/askTools.ts"), "utf8");
  assert.match(askTools, /askPurchasingReceiptPayload/);
  assert.match(askTools, /askVendor360ReceiptPayload/);
  assert.match(askTools, /receiptNote/);
  assert.match(lib, /owningTenantReceiptLoaded/);
  const vendorsPage = readFileSync(join(root, "app/purchasing-dash/vendors/page.tsx"), "utf8");
  assert.match(vendorsPage, /row\.receiptFeedLoaded === true/);
  const openPos = readFileSync(join(root, "app/purchasing-dash/open-pos/page.tsx"), "utf8");
  assert.match(openPos, /detail\.receiptFeedLoaded !== true/);
  const vendor360 = readFileSync(join(root, "app/mikes-360/vendor/page.tsx"), "utf8");
  assert.match(vendor360, /receiptFeedLoaded === true/);
  assert.doesNotMatch(vendor360, /receiptFeedLoaded === false/);
  const askSql = readFileSync(join(root, "app/lib/askSql.ts"), "utf8");
  assert.match(askSql, /runAskSelect/);
  assert.match(askSql, /sqlTouchesReceipts/);
  assert.match(askSql, /TRIM\(r\.tenant_id::text\) = ANY\(\$1::text\[\]\) LIMIT 1/);
  const predict = readFileSync(join(root, "app/lib/predictive/purchasing.ts"), "utf8");
  assert.match(predict, /receiptFeedFlagLoaded/);
  assert.doesNotMatch(predict, /receiptFeedLoaded !== false/);
  const receiptsPage = readFileSync(join(root, "app/purchasing-dash/receipts/page.tsx"), "utf8");
  assert.match(receiptsPage, /receiptFeedLoaded \? \(/);
  assert.match(receiptsPage, /Showing \{Number\(totals\.loaded/);
  const overview = readFileSync(join(root, "app/purchasing-dash/overview/page.tsx"), "utf8");
  assert.match(overview, /Number\(v\) === 0 && !receiptFeedLoaded \? ""/);
});
