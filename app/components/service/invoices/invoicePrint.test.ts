import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const here = dirname(fileURLToPath(import.meta.url));

function src(rel: string): string {
  return readFileSync(join(here, rel), "utf8");
}

test("Pending sync chip is screen-only: print prop, no-print class, print-media hide", function () {
  const chips = src("../chips.tsx");
  assert.match(chips, /pendingSync && !print/);
  assert.match(chips, /data-testid="invoice-pending-sync"/);
  assert.match(chips, /className="service-pending-sync service-no-print /);
  assert.match(chips, /className="service-print-only /);
  const printCss = src("../print.css");
  assert.match(printCss, /\.service-print-only \{\s*display: none !important;/);
  assert.match(
    printCss,
    /@media print \{[\s\S]*\.service-pending-sync,[\s\S]*display: none !important;/
  );
  assert.match(
    printCss,
    /@media print \{[\s\S]*\.service-print-only \{\s*display: inline-flex !important;/
  );
  const doc = src("InvoiceDoc.tsx");
  assert.match(doc, /<InvoiceStatusChip status=\{invoice\.status\} pendingSync=\{invoice\.pendingSync\} print=\{print\} \/>/);
  const printPage = readFileSync(join(here, "../../../service/invoices/[id]/print/page.tsx"), "utf8");
  assert.match(printPage, /<InvoiceDoc invoice=\{invoice\} print \/>/);
  assert.doesNotMatch(printPage, /Pending sync/);
});
