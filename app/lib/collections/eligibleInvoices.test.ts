import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { normalizeAgingInvoice, type CollectionsAgingInvoice } from "./aging";
import {
  arAgingRowsFromEligibleInvoices,
  eligibleInvoice,
  eligiblePopulationFromInvoices,
  letterCustomersFromEligible,
  loadEligibleInvoicePopulation,
  sliceEligibleInvoicesForDisplay,
  tasksFromEligibleInvoices,
} from "./eligibleInvoices";
import { COLLECTIONS_CUSTOMER_DISPLAY_NAME_SQL } from "./loadEligibleInvoices";

function invoice(partial: Partial<CollectionsAgingInvoice> & { daysPastDueRaw?: number | null }): CollectionsAgingInvoice {
  return normalizeAgingInvoice({
    invoiceNum: "INV-1",
    invoiceDate: "2026-06-01",
    dueDate: "2026-07-01",
    dueDateUnknown: false,
    customerKey: "C1",
    customerName: "Acme Electric",
    balance: 1000,
    totalAmount: 1000,
    terms: "N30",
    branch: "DAL",
    salesman: "Pat",
    ...partial,
  });
}

test("eligible invoices are open AR with balance > 0", function () {
  assert.equal(eligibleInvoice(invoice({ balance: 10 })), true);
  assert.equal(eligibleInvoice(invoice({ balance: 0 })), false);
  assert.equal(eligibleInvoice(invoice({ balance: -4 })), false);
});

test("Aging, Letters, and Task List project the same eligible invoices", function () {
  const invoices = [
    invoice({ invoiceNum: "CUR", daysPastDueRaw: 0, balance: 50, customerKey: "C1", overdue: false }),
    invoice({ invoiceNum: "MID", daysPastDueRaw: 45, balance: 200, customerKey: "C1" }),
    invoice({ invoiceNum: "OLD", daysPastDueRaw: 200, balance: 400, customerKey: "C2", customerName: "Beta" }),
    invoice({ invoiceNum: "ZERO", daysPastDueRaw: 80, balance: 0, customerKey: "C3" }),
  ];
  const population = eligiblePopulationFromInvoices(invoices);
  assert.equal(population.totals.invoiceCount, 3);
  assert.equal(population.totals.customerCount, 2);
  assert.equal(population.totals.balance, 650);

  const lettersAll = letterCustomersFromEligible(invoices, null);
  assert.equal(lettersAll.invoiceCount, 3);
  assert.equal(lettersAll.customerCount, 2);
  assert.equal(lettersAll.balance, 650);

  const lettersOld = letterCustomersFromEligible(invoices, "120+");
  assert.equal(lettersOld.invoiceCount, 1);
  assert.equal(lettersOld.balance, 400);

  const tasks = tasksFromEligibleInvoices(invoices);
  assert.equal(tasks.population.invoiceCount, 3);
  assert.equal(tasks.population.customerCount, 2);
  assert.equal(tasks.population.balance, 650);
  assert.equal(tasks.tasks.length, 2);
  assert.equal(tasks.exclusion.customerCount, 0);

  const currentOnly = tasksFromEligibleInvoices([
    invoice({ invoiceNum: "NOW", daysPastDueRaw: 0, dueDate: "2026-12-01", balance: 80, customerKey: "C9" }),
  ]);
  assert.equal(currentOnly.tasks.length, 0);
  assert.equal(currentOnly.exclusion.customerCount, 1);
  assert.equal(currentOnly.exclusion.invoiceCount, 1);
  assert.equal(currentOnly.exclusion.balance, 80);
  assert.equal(currentOnly.population.customerCount, 1);

  const futureInv = invoice({ invoiceNum: "FUT", daysPastDueRaw: -12, dueDate: "2026-11-22", balance: 40, customerKey: "C8" });
  const notYetDue = tasksFromEligibleInvoices([futureInv]);
  assert.equal(notYetDue.tasks.length, 0);
  assert.equal(notYetDue.exclusion.reason, "current-not-overdue");
  const lettersCurrent = letterCustomersFromEligible([futureInv], "current");
  assert.equal(lettersCurrent.invoiceCount, 1);
  assert.equal(lettersCurrent.balance, 40);
});

test("display slices never change eligible totals", function () {
  const invoices = [];
  for (let i = 0; i < 12; i++) {
    invoices.push(invoice({ invoiceNum: "I" + i, customerKey: "C" + (i % 4), balance: 10, daysPastDueRaw: i + 1 }));
  }
  const page = sliceEligibleInvoicesForDisplay(invoices, 5);
  assert.equal(page.invoices.length, 5);
  assert.equal(page.displayTruncated, true);
  assert.equal(page.totals.invoiceCount, 12);
  assert.equal(page.totals.customerCount, 4);
  assert.equal(page.totals.balance, 120);
});

test("task rows keep customer open AR from the shared invoice book", function () {
  const rows = arAgingRowsFromEligibleInvoices([
    invoice({ invoiceNum: "A", customerKey: "C1", daysPastDueRaw: 10, balance: 20 }),
    invoice({ invoiceNum: "B", customerKey: "C1", daysPastDueRaw: 40, balance: 30 }),
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].invoiceCount, 2);
  assert.equal(rows[0].balance, 50);
  assert.equal(rows[0].due_1_30, 20);
  assert.equal(rows[0].due_31_60, 30);
});

test("not-yet-due invoices stay in Task List Current, not 1-30", function () {
  const rows = arAgingRowsFromEligibleInvoices([
    invoice({ invoiceNum: "FUT", customerKey: "C1", daysPastDueRaw: -5, dueDate: "2026-11-15", balance: 20 }),
    invoice({ invoiceNum: "TODAY", customerKey: "C1", daysPastDueRaw: 0, dueDate: "2026-11-10", balance: 10 }),
    invoice({ invoiceNum: "D1", customerKey: "C1", daysPastDueRaw: 1, dueDate: "2026-11-09", balance: 5 }),
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].current, 30);
  assert.equal(rows[0].due_1_30, 5);
  assert.equal(rows[0].overdueBalance, 5);
});

test("Coder 2 Task List contract is loadEligibleInvoicePopulation from eligibleInvoices.ts", function () {
  assert.equal(typeof loadEligibleInvoicePopulation, "function");
  const src = readFileSync(join(process.cwd(), "app/lib/collections/eligibleInvoices.ts"), "utf8");
  assert.equal(src.indexOf("export { loadEligibleOpenArInvoices as loadEligibleInvoicePopulation }") >= 0, true);
  assert.equal(src.indexOf("export type EligibleInvoiceLoadResult") >= 0, true);
  assert.equal(src.indexOf("export type EligibleInvoicePopulation") >= 0, true);
});

test("same cust# in two tenants stays two customers", function () {
  const invoices = [
    invoice({ invoiceNum: "CPG-1", customerKey: "1001", customerName: "Shared", tenantTag: "cpg", balance: 40, daysPastDueRaw: 40 }),
    invoice({ invoiceNum: "BF-1", customerKey: "1001", customerName: "Shared", tenantTag: "bf", balance: 25, daysPastDueRaw: 80 }),
  ];
  const letters = letterCustomersFromEligible(invoices, null);
  assert.equal(letters.customerCount, 2);
  assert.equal(letters.invoiceCount, 2);
  const tags = letters.customers.map(function (row) { return row.tenantTag; }).sort();
  assert.deepEqual(tags, ["bf", "cpg"]);
  const agingRows = arAgingRowsFromEligibleInvoices(invoices);
  assert.equal(agingRows.length, 2);
  assert.equal(agingRows.filter(function (row) { return row.customerKey === "1001"; }).length, 2);
});

test("Aging, Letters, and Task List loaders share loadEligibleOpenArInvoices and do not SQL-LIMIT the book", function () {
  const aging = readFileSync(join(process.cwd(), "app/lib/collections/loadAging.ts"), "utf8");
  const letters = readFileSync(join(process.cwd(), "app/lib/collections/invoices.ts"), "utf8");
  const tasks = readFileSync(join(process.cwd(), "app/lib/collections/loadTasks.ts"), "utf8");
  const loader = readFileSync(join(process.cwd(), "app/lib/collections/loadEligibleInvoices.ts"), "utf8");
  const agingInvoices = readFileSync(join(process.cwd(), "app/api/collections/aging/invoices/route.ts"), "utf8");
  assert.equal(aging.indexOf("loadEligibleOpenArInvoices") >= 0, true);
  assert.equal(letters.indexOf("loadEligibleOpenArInvoices") >= 0, true);
  assert.equal(tasks.indexOf("loadEligibleInvoicePopulation") >= 0, true);
  assert.equal(agingInvoices.indexOf("loadOpenArAgingInvoices") >= 0, true);
  assert.equal(agingInvoices.indexOf("COLLECTIONS_AGING_LITE_INVOICE_MAX") < 0, true);
  assert.equal(/LIMIT\s+\$\{/.test(loader), false);
  assert.equal(/LIMIT\s+500/.test(tasks), false);
  assert.equal(/LIMIT \$\{limit\}/.test(aging), false);
  assert.equal(loader.indexOf("WHERE x.balance > 0") >= 0, true);
  assert.equal(loader.indexOf("ALTER") < 0, true);
  assert.equal(loader.indexOf("(now() AT TIME ZONE 'America/New_York')::date - x.due_date") >= 0, true);
  assert.equal(loader.indexOf("CURRENT_DATE - x.due_date") < 0, true);
});

test("eligible book uses the shared h.cust_nm display name, not shipto-first", function () {
  const loader = readFileSync(join(process.cwd(), "app/lib/collections/loadEligibleInvoices.ts"), "utf8");
  const context = readFileSync(join(process.cwd(), "app/lib/collections/contextCustomers.ts"), "utf8");
  const letters = readFileSync(join(process.cwd(), "app/lib/collections/loadLetterInvoices.ts"), "utf8");
  assert.equal(COLLECTIONS_CUSTOMER_DISPLAY_NAME_SQL.indexOf("h.cust_nm") >= 0, true);
  assert.equal(loader.indexOf(COLLECTIONS_CUSTOMER_DISPLAY_NAME_SQL) >= 0, true);
  assert.equal(context.indexOf(COLLECTIONS_CUSTOMER_DISPLAY_NAME_SQL) >= 0, true);
  assert.equal(letters.indexOf(COLLECTIONS_CUSTOMER_DISPLAY_NAME_SQL) >= 0, true);
  assert.equal(
    loader.indexOf("COALESCE(NULLIF(TRIM(ar.shipto), ''), NULLIF(TRIM(ar.cust_num), ''), 'Unknown') as customer_name") < 0,
    true
  );
  assert.equal(loader.indexOf("LEFT JOIN LATERAL") >= 0, true);
  assert.equal(loader.indexOf("FROM public.nte_invoice_h hdr") >= 0, true);
  assert.equal(loader.indexOf("TRIM(hdr.tenant_id::text) = TRIM(ar.tenant_id::text)") >= 0, true);
  assert.equal(loader.indexOf("TRIM(hdr.tenant_id::text) = ANY(${tenantTags}::text[])") >= 0, true);
  assert.equal(loader.indexOf("TRIM(ar.tenant_id::text) = ANY(${tenantTags}::text[])") >= 0, true);
  assert.equal(loader.indexOf("LIMIT 1") >= 0, true);
  assert.equal(loader.indexOf("LEFT JOIN public.nte_invoice_h h") < 0, true);
  assert.equal(/JOIN\s+public\.nte_customer/i.test(loader), false);
});

test("Letters name search for M.R. Electric matches the eligible customer name", function () {
  const invoices = [
    invoice({ invoiceNum: "INV-189", customerKey: "0000189", customerName: "M.R. ELECTRIC", daysPastDueRaw: 40, balance: 125 }),
    invoice({ invoiceNum: "INV-1", customerKey: "00000001", customerName: "00000001", daysPastDueRaw: 40, balance: 50 }),
  ];
  const letters = letterCustomersFromEligible(invoices, null);
  const q = "m.r. electric";
  const hits = letters.customers.filter(function (row) {
    return row.name.toLowerCase().indexOf(q) >= 0 || row.id.toLowerCase().indexOf(q) >= 0;
  });
  assert.equal(hits.length, 1);
  assert.equal(hits[0].id, "0000189");
  assert.equal(hits[0].name, "M.R. ELECTRIC");
});
