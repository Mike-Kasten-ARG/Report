import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  applyExceptionsToEligiblePopulation,
  COLLECTIONS_ELIGIBLE_POPULATION_EXPORT,
  importEligibleInvoicePopulation,
  MISSING_ELIGIBLE_POPULATION_NOTE,
  remainingEligibleAfterExceptions,
} from "./exceptionEligible";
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

test("applyExceptionsToEligiblePopulation flags Coder 1's book without loading open AR", function () {
  const book = applyExceptionsToEligiblePopulation(
    {
      source: "eligible-open-ar",
      asOf: "2026-09-20",
      invoices: [
        { invoiceNum: "INV-1", customerKey: "C1", balance: 100 },
        { invoiceNum: "INV-2", customerKey: "C1", balance: 40 },
      ],
    },
    [exception({ status: "open" })]
  );
  assert.equal(book.available, true);
  assert.equal(book.source, "eligible-open-ar");
  assert.equal(book.totals.invoiceCount, 2);
  assert.equal(book.totals.excludedCount, 1);
  assert.equal(book.totals.remainingCount, 1);
  assert.equal(book.excluded[0].invoiceNum, "INV-1");
  assert.equal(book.remaining[0].invoiceNum, "INV-2");
  assert.equal(book.totals.excludedBalance, 100);
  assert.equal(book.totals.remainingBalance, 40);
  assert.equal(book.invoices[0].excludeFromAging, true);
  assert.equal(book.invoices[0].excludeFromChase, true);
  assert.equal(book.asOf, "2026-09-20");
  assert.match(book.note, /not treated as normal late payment/);
});

test("account-level hold excludes every invoice on that customer from the eligible book", function () {
  const remaining = remainingEligibleAfterExceptions(
    [
      { invoiceNum: "A", customerKey: "C1", balance: 10 },
      { invoiceNum: "B", customerKey: "C1", balance: 20 },
      { invoiceNum: "C", customerKey: "C2", balance: 30 },
    ],
    [exception({ exceptionType: "account_hold", invoiceIds: [], invoiceNum: null })]
  );
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].invoiceNum, "C");
});

test("consume path probes loadEligibleInvoicePopulation and does not edit the Coder 1 loader", function () {
  assert.equal(COLLECTIONS_ELIGIBLE_POPULATION_EXPORT, "loadEligibleInvoicePopulation");
  const consume = readFileSync(join(here, "exceptionEligible.ts"), "utf8");
  const contract = readFileSync(join(here, "exceptionContract.ts"), "utf8");
  assert.match(consume, /loadEligibleInvoicePopulation\(\{ companyTag \}\)/);
  assert.match(consume, /eligible" \+ "Invoices/);
  assert.equal(/^\s*import .+ from "\.\/eligibleInvoices"/m.test(consume), false);
  assert.equal(/^\s*import .+ from "\.\/loadEligibleInvoices"/m.test(consume), false);
  assert.equal(consume.indexOf("nte_accounting_open_ar"), -1);
  assert.equal(consume.indexOf("CREATE TABLE"), -1);
  assert.match(contract, /loadEligibleInvoicePopulation\(\{ companyTag \}\)/);
  assert.match(MISSING_ELIGIBLE_POPULATION_NOTE, /eligibleInvoices\.ts lands/);

  const loaderPath = join(here, "eligibleInvoices.ts");
  assert.equal(existsSync(loaderPath), true);
  const loader = readFileSync(loaderPath, "utf8");
  assert.match(loader, /export \{ loadEligibleOpenArInvoices as loadEligibleInvoicePopulation \}/);
  assert.match(loader, /loadEligibleInvoicePopulation\(\{ companyTag \}\)/);
  assert.doesNotMatch(loader, /collection_exceptions/);
  assert.doesNotMatch(readFileSync(join(here, "loadEligibleInvoices.ts"), "utf8"), /collection_exceptions/);
});

test("probe-and-import resolves loadEligibleInvoicePopulation when #323 is on this tree", async function () {
  const loader = await importEligibleInvoicePopulation();
  if (!existsSync(join(here, "eligibleInvoices.ts"))) {
    assert.equal(loader, null);
    return;
  }
  assert.equal(typeof loader, "function");
});
