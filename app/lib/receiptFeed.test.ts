import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import {
  NO_RECEIPT_DATA_DETAIL,
  NO_RECEIPT_DATA_LOADED,
  NO_RECEIPT_DATA_NOTE,
  RECEIPT_FEED_CHECK_ID,
  isReceiptFeedLoaded,
  poBookRowCount,
  receiptFeedCoveragePartial,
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

test("loaders count nte_po_receipts for this companyTag and never use po_receipts or line_comp dollars", function () {
  const schema = readFileSync(join(root, "app/lib/purchasingSchema.ts"), "utf8");
  assert.match(schema, /hasReceipts:\s*rCols\.length\s*>\s*0/);
  const lib = readFileSync(join(root, "app/lib/purchasingLib.ts"), "utf8");
  assert.match(lib, /isReceiptFeedLoaded\(tenantReceiptRows,\s*schema\.hasReceipts\)/);
  assert.match(
    lib,
    /FROM public\.nte_po_receipts r WHERE 1=1" \+ tenantAnd\("r", q, params\)/
  );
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
});
