import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  agingFlagForInvoice,
  agingInvoicesWithoutExceptions,
  applyExceptionsToEligiblePopulation,
  COLLECTIONS_ELIGIBLE_POPULATION_EXPORT,
  COLLECTIONS_EXCEPTIONS_API,
  COLLECTIONS_EXCEPTIONS_SUMMARY_API,
  openExceptionRows,
} from "./exceptionContract";
import {
  exceptionAppliesToInvoice,
  exceptionCapabilitiesNote,
  exceptionHistoryBody,
  shouldCacheExceptionWorkflowCaps,
  excludeInvoicesByExceptions,
  flagInvoiceForExceptions,
  MISSING_EXCEPTION_TABLE_NOTE,
  requireExceptionReason,
  resolvedTimestampNeeded,
  shouldClearResolvedAt,
  summarizeExceptionsByCustomer,
} from "./exceptionWorkflow";
import type { CollectionException } from "./types";

const here = dirname(fileURLToPath(import.meta.url));

function exception(partial: Partial<CollectionException>): CollectionException {
  return {
    id: "e1",
    tenantId: "11111111-1111-4111-8111-111111111111",
    customerId: "C1",
    customerName: "Acme",
    invoiceNum: "INV-1",
    invoiceIds: ["INV-1"],
    exceptionType: "invoice_dispute",
    status: "open",
    reason: "Short shipped",
    notes: "",
    amount: null,
    excludeFromAging: true,
    excludeFromChase: true,
    createdBy: "pat",
    createdAt: "2026-09-18T00:00:00.000Z",
    updatedAt: "2026-09-18T00:00:00.000Z",
    resolvedAt: null,
    resolvedBy: null,
    ...partial,
  };
}

test("history bodies cover create and status changes", function () {
  assert.match(
    exceptionHistoryBody("created", {
      exceptionType: "short_pay",
      status: "open",
      reason: "Paid 80 of 100",
      invoiceIds: ["INV-9"],
    }),
    /Exception opened: Short pay · Open · INV-9\. Paid 80 of 100/
  );
  assert.match(
    exceptionHistoryBody("status", {
      exceptionType: "missing_pod",
      status: "resolved",
      previousStatus: "in_review",
    }),
    /Exception marked In review → Resolved: Missing POD/
  );
  assert.equal(requireExceptionReason(" missing POD "), "missing POD");
  assert.throws(function () {
    requireExceptionReason("  ");
  }, /reason is required/);
});

test("resolve timestamps flip only when leaving or entering a closed status", function () {
  assert.equal(resolvedTimestampNeeded("resolved", "open"), true);
  assert.equal(resolvedTimestampNeeded("cancelled", "in_review"), true);
  assert.equal(resolvedTimestampNeeded("resolved", "resolved"), false);
  assert.equal(shouldClearResolvedAt("open", "resolved"), true);
  assert.equal(shouldClearResolvedAt("resolved", "open"), false);
});

test("invoice-level exceptions flag that invoice; customer-level flags the account", function () {
  const invoice = { invoiceNum: "INV-1", customerKey: "C1" };
  const other = { invoiceNum: "INV-2", customerKey: "C1" };
  const hold = exception({ exceptionType: "account_hold", invoiceIds: [], invoiceNum: null });
  const dispute = exception({ exceptionType: "invoice_dispute" });
  assert.equal(exceptionAppliesToInvoice(dispute, invoice), true);
  assert.equal(exceptionAppliesToInvoice(dispute, other), false);
  assert.equal(exceptionAppliesToInvoice(hold, other), true);
  assert.equal(exceptionAppliesToInvoice({ ...dispute, status: "resolved" }, invoice), false);

  const flagged = flagInvoiceForExceptions(invoice, [dispute, hold]);
  assert.equal(flagged.excludeFromAging, true);
  assert.equal(flagged.excludeFromChase, true);
  assert.equal(flagged.openExceptionCount, 2);
  assert.deepEqual(flagged.exceptionTypes, ["invoice_dispute", "account_hold"]);

  const kept = excludeInvoicesByExceptions([invoice, other], [dispute]);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].invoiceNum, "INV-2");
});

test("Coder 1 contract helpers exclude or flag without writing aging loaders", function () {
  assert.equal(COLLECTIONS_EXCEPTIONS_API, "/api/collections/exceptions");
  assert.equal(COLLECTIONS_EXCEPTIONS_SUMMARY_API, "/api/collections/exceptions/summary");
  assert.equal(COLLECTIONS_ELIGIBLE_POPULATION_EXPORT, "loadEligibleInvoicePopulation");
  const invoices = [
    { invoiceNum: "INV-1", customerKey: "C1" },
    { invoiceNum: "INV-2", customerKey: "C1" },
  ];
  const rows = [
    exception({ status: "open" }),
    exception({
      id: "e2",
      invoiceIds: ["INV-2"],
      invoiceNum: "INV-2",
      status: "resolved",
      excludeFromAging: false,
      excludeFromChase: false,
    }),
  ];
  const flagged = agingFlagForInvoice(invoices[0], rows);
  assert.equal(flagged.excludeFromAging, true);
  const remaining = agingInvoicesWithoutExceptions(invoices, rows);
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].invoiceNum, "INV-2");
  assert.equal(openExceptionRows(rows).length, 1);
  const book = applyExceptionsToEligiblePopulation(
    { source: "eligible-open-ar", invoices: invoices.map(function (row) { return { ...row, balance: 10 }; }) },
    rows
  );
  assert.equal(book.remaining[0].invoiceNum, "INV-2");
  assert.equal(book.excluded[0].invoiceNum, "INV-1");
});

test("C5 summary counts open + in-review as the aging-exclude worklist", function () {
  const summaryRoute = readFileSync(join(here, "../../api/collections/exceptions/summary/route.ts"), "utf8");
  assert.match(summaryRoute, /customers: data\.customers/);
  assert.match(summaryRoute, /byCustomerId: data\.byCustomerId/);
  assert.match(summaryRoute, /openExceptions: openExceptionRows\(data\.openExceptions\)/);
  assert.match(summaryRoute, /counts: data\.counts/);
  const summaries = summarizeExceptionsByCustomer([
    { customerId: "C1", customerName: "Acme", status: "open", exceptionType: "tax", updatedAt: "2026-09-18T01:00:00.000Z" },
    { customerId: "C1", customerName: "Acme", status: "in_review", exceptionType: "pricing", updatedAt: "2026-09-18T02:00:00.000Z" },
    { customerId: "C1", customerName: "Acme", status: "resolved", exceptionType: "short_pay" },
    { customerId: "C2", customerName: "Beta", status: "cancelled", exceptionType: "missing_pod" },
  ]);
  assert.equal(summaries.length, 2);
  assert.equal(summaries[0].openExceptionCount, 2);
  assert.equal(summaries[0].inReviewCount, 1);
  assert.equal(summaries[0].resolvedCount, 1);
  assert.equal(summaries[0].excludeFromAging, true);
  assert.equal(summaries[0].excludeFromChase, true);
  assert.deepEqual(summaries[0].types, ["tax", "pricing", "short_pay"]);
  assert.equal(summaries[1].excludeFromAging, false);
  assert.equal(summaries[1].openExceptionCount, 0);
});

test("setup notes degrade when the owner table is missing", function () {
  assert.equal(exceptionCapabilitiesNote({ notes: true, amount: true, resolvedAt: true }, false), MISSING_EXCEPTION_TABLE_NOTE);
  assert.match(exceptionCapabilitiesNote({ notes: false, amount: true, resolvedAt: true }), /owner-setup\.sql/);
  assert.equal(exceptionCapabilitiesNote({ notes: true, amount: true, resolvedAt: true }), null);
  assert.equal(shouldCacheExceptionWorkflowCaps({ notes: true, amount: true, resolvedAt: true }), true);
  assert.equal(shouldCacheExceptionWorkflowCaps({ notes: false, amount: true, resolvedAt: true }), false);
});

test("this lane does not write aging population or collector assignment", function () {
  const contract = readFileSync(join(here, "exceptionContract.ts"), "utf8");
  const store = readFileSync(join(here, "exceptionStore.ts"), "utf8");
  const aging = readFileSync(join(here, "aging.ts"), "utf8");
  const loadAging = readFileSync(join(here, "loadAging.ts"), "utf8");
  const eligible = readFileSync(join(here, "eligibleInvoices.ts"), "utf8");
  const loadEligible = readFileSync(join(here, "loadEligibleInvoices.ts"), "utf8");
  assert.match(contract, /Do not dual-write aging loaders/);
  assert.match(contract, /Do not write collection_exceptions, assignment tables/);
  assert.match(contract, /loadEligibleInvoicePopulation\(\{ companyTag \}\)/);
  assert.equal(store.indexOf("collection_assignments"), -1);
  assert.equal(store.indexOf("createPromise("), -1);
  assert.equal(aging.indexOf("collection_exceptions"), -1);
  assert.equal(loadAging.indexOf("collection_exceptions"), -1);
  assert.equal(eligible.indexOf("collection_exceptions"), -1);
  assert.equal(loadEligible.indexOf("collection_exceptions"), -1);
  assert.match(eligible, /export \{ loadEligibleOpenArInvoices as loadEligibleInvoicePopulation \}/);
});
