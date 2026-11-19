import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { canSelectAllTenants } from "./auth/tenantSelection";
import { runAskSelect } from "./askSql";
import {
  ASK_RECEIPT_FEED_UNLOADED,
  NO_RECEIPT_DATA_LOADED,
  askVendor360ReceiptPayload,
  classifyReceiptFeedScope,
  owningTenantReceiptLoaded,
} from "./receiptFeed";

test("combined view feed_loaded is unit-tested without master select-all", function () {
  assert.equal(canSelectAllTenants({ membershipCount: 2, isMaster: true }), false);
  const mixed = classifyReceiptFeedScope({
    hasTable: true,
    scopedTags: ["ws", "yb"],
    loadedTags: ["ws"],
  });
  assert.equal(mixed.receiptFeedLoaded, true);
  assert.equal(owningTenantReceiptLoaded(mixed, "yb"), false);
  assert.equal(owningTenantReceiptLoaded(mixed, "ws"), true);
  const vendors = readFileSync(join(process.cwd(), "app/purchasing-dash/vendors/page.tsx"), "utf8");
  const openPos = readFileSync(join(process.cwd(), "app/purchasing-dash/open-pos/page.tsx"), "utf8");
  const lib = readFileSync(join(process.cwd(), "app/lib/purchasingLib.ts"), "utf8");
  assert.match(vendors, /row\.receiptFeedLoaded === true/);
  assert.match(openPos, /detail\.receiptFeedLoaded !== true/);
  assert.match(lib, /owningTenantReceiptLoaded\(receiptScope, vendorOwningTags\[v\]\)/);
  assert.match(lib, /owningTenantReceiptLoaded\(receiptScope, tenantId\)/);
});

test("Ask receipt tools return feed_loaded false without an LLM key", async function () {
  const chat = askVendor360ReceiptPayload({
    receiptFeedLoaded: undefined,
    kpis: { receiptsYtd: 0, receiptsYtdCount: 0 },
  });
  assert.equal(chat.feed_loaded, false);
  assert.equal(chat.receiptsYtd, null);
  assert.equal(chat.receiptNote, ASK_RECEIPT_FEED_UNLOADED);
  async function exec(sql: string) {
    if (sql.indexOf("SELECT 1 FROM public.nte_po_receipts") >= 0) return [];
    return [{ n: 0, amt: 0 }];
  }
  const sql = await runAskSelect(
    "SELECT COUNT(*)::int AS n, COALESCE(SUM(gui_extended), 0) AS amt FROM nte_po_receipts r",
    "yb",
    exec
  );
  assert.equal(sql.feed_loaded, false);
  assert.deepEqual(sql.rows, []);
  assert.match(String(sql.receiptNote), new RegExp(NO_RECEIPT_DATA_LOADED));
  const tools = readFileSync(join(process.cwd(), "app/lib/askTools.ts"), "utf8");
  assert.match(tools, /name:\s*"get_vendor_360"/);
  assert.match(tools, /askVendor360ReceiptPayload/);
  assert.match(tools, /feed_loaded:\s*receipt\.feed_loaded/);
});
