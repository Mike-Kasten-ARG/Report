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

test("empty receipt rows with a populated PO book is a coverage gap, not Healthy", function () {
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
