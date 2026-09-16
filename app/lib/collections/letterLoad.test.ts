import test from "node:test";
import assert from "node:assert/strict";
import {
  customerInvoiceDetailsPending,
  isLiteInvoiceStub,
  letterBucketFromDaysPastDue,
  letterInvoicesQuery,
  letterLoadMode,
  liteWorklistCustomer,
  mergeLetterCustomerSlices,
  progressiveLetterInvoiceUrls,
} from "./letterLoad";

test("letterLoadMode reads core and slices flags", function () {
  assert.equal(letterLoadMode(new URLSearchParams("bucket=0-30")), "full");
  assert.equal(letterLoadMode(new URLSearchParams("bucket=0-30&core=1")), "core");
  assert.equal(letterLoadMode(new URLSearchParams("bucket=90-120&slices=1")), "slices");
});

test("progressiveLetterInvoiceUrls keep bucket contract and skip aging fallbacks", function () {
  assert.deepEqual(progressiveLetterInvoiceUrls("0-30"), {
    core: "/api/collections/letters/invoices?bucket=0-30&core=1",
    slices: "/api/collections/letters/invoices?bucket=0-30&slices=1",
  });
  assert.deepEqual(progressiveLetterInvoiceUrls("120+"), {
    core: "/api/collections/letters/invoices?bucket=120%2B&core=1",
    slices: "/api/collections/letters/invoices?bucket=120%2B&slices=1",
  });
  assert.equal(letterInvoicesQuery(null, "core"), "?core=1");
  assert.equal(progressiveLetterInvoiceUrls("0-30").core.indexOf("/api/collections/aging") >= 0, false);
});

test("lite worklist stubs carry worst bucket for #126 scoring hooks", function () {
  const row = liteWorklistCustomer({
    id: "C1",
    name: "Acme",
    invoiceCount: 4,
    balance: 900,
    daysPastDue: 140,
  });
  assert.equal(row.id, "C1");
  assert.equal(row.invoiceCount, 4);
  assert.equal(row.invoices.length, 1);
  assert.equal(row.invoices[0].bucket, "120+");
  assert.equal(row.invoices[0].daysPastDue, 140);
  assert.equal(isLiteInvoiceStub(row.invoices[0]), true);
  assert.equal(customerInvoiceDetailsPending(row), true);
  assert.equal(letterBucketFromDaysPastDue(30), "0-30");
  assert.equal(letterBucketFromDaysPastDue(31), "30-60");
});

test("mergeLetterCustomerSlices replaces lite stubs and keeps core order", function () {
  const core = [
    liteWorklistCustomer({ id: "A", name: "A", invoiceCount: 2, balance: 50, bucket: "0-30", daysPastDue: 4 }),
    liteWorklistCustomer({ id: "B", name: "B", invoiceCount: 1, balance: 10, bucket: "0-30", daysPastDue: 2 }),
  ];
  const slices = [
    {
      id: "A",
      name: "Acme",
      invoiceCount: 2,
      balance: 50,
      invoices: [
        {
          id: "INV-1",
          invoiceNum: "INV-1",
          customerId: "A",
          customerName: "Acme",
          branch: "",
          dueDate: "2026-01-01",
          invoiceDate: "2025-12-01",
          balance: 40,
          bucket: "0-30",
          daysPastDue: 4,
          status: "Overdue",
        },
        {
          id: "INV-2",
          invoiceNum: "INV-2",
          customerId: "A",
          customerName: "Acme",
          branch: "",
          dueDate: null,
          invoiceDate: null,
          balance: 10,
          bucket: "0-30",
          daysPastDue: 1,
          status: "Open",
        },
      ],
    },
  ];
  const merged = mergeLetterCustomerSlices(core, slices);
  assert.equal(merged[0].id, "A");
  assert.equal(merged[0].name, "Acme");
  assert.equal(merged[0].invoices.length, 2);
  assert.equal(merged[0].invoices[0].invoiceNum, "INV-1");
  assert.equal(customerInvoiceDetailsPending(merged[0]), false);
  assert.equal(merged[1].id, "B");
  assert.equal(isLiteInvoiceStub(merged[1].invoices[0]), true);
});
