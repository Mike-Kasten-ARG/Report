import test from "node:test";
import assert from "node:assert/strict";
import { customer360Href } from "../mikes360/customerHref";
import {
  buildExceedingPromiseCustomers,
  buildOverPromiseRows,
  exceedingPromiseMetric,
  filterExceedingPromiseCustomers,
  isNonKeptPromise,
  overPromiseReasonLabel,
  promisedCoverByCustomer,
  promisedCoverByInvoice,
  summarizeExceedingPromise,
  summarizeOverPromise,
  uniqueCustomerIdsFromPromises,
  uniqueInvoiceIdsFromPromises,
} from "./overPromise";
import { summarizePromisesByCustomer } from "./promiseModel";
import { collectionsLettersWorkHref } from "./routes";
import { daysPastDueOnNyCalendar } from "./aging";
import { nyCalendarIso } from "../years";

const TODAY = "2026-09-16";

function invoice(partial: {
  invoiceId: string;
  openAmount: number;
  customerId?: string;
  customerName?: string;
  dueDate?: string | null;
  daysPastDue?: number | null;
  status?: string;
  bucket?: string;
  tenantTag?: string;
}) {
  return {
    invoiceId: partial.invoiceId,
    invoiceNum: partial.invoiceId,
    customerId: partial.customerId || "C1",
    customerName: partial.customerName || "Acme",
    openAmount: partial.openAmount,
    dueDate: partial.dueDate === undefined ? "2026-08-01" : partial.dueDate,
    daysPastDue: partial.daysPastDue === undefined ? 46 : partial.daysPastDue,
    status: partial.status,
    bucket: partial.bucket,
    found: true,
    tenantTag: partial.tenantTag,
  };
}

function promise(partial: {
  id: string;
  invoiceIds?: string[];
  invoiceNum?: string | null;
  amount: number;
  status: string;
  followUpAt: string;
  customerId?: string;
  customerName?: string;
  broken?: boolean;
  tenantTag?: string;
}) {
  return {
    id: partial.id,
    customerId: partial.customerId || "C1",
    customerName: partial.customerName || "Acme",
    invoiceIds: partial.invoiceIds,
    invoiceNum: partial.invoiceNum,
    amount: partial.amount,
    status: partial.status,
    followUpAt: partial.followUpAt,
    broken: partial.broken,
    tenantTag: partial.tenantTag,
  };
}

test("join is promise.invoiceIds[] — summary counts cannot produce invoice rows", function () {
  const summary = summarizePromisesByCustomer(
    [{ customerId: "C1", customerName: "Acme", status: "open", followUpAt: "2026-09-20" }],
    TODAY
  );
  assert.equal(summary[0].brokenPromiseCount + summary[0].openPromiseCount > 0, true);
  const rows = buildOverPromiseRows({
    invoices: [invoice({ invoiceId: "INV-1", openAmount: 200 })],
    promises: summary as never,
    today: TODAY,
  });
  assert.equal(rows.length, 0);
});

test("promised $ sums open/non-kept promises that list the invoiceId", function () {
  const cover = promisedCoverByInvoice(
    [
      promise({ id: "p1", invoiceIds: ["INV-1"], amount: 40, status: "open", followUpAt: "2026-09-20" }),
      promise({ id: "p2", invoiceIds: ["INV-1", "INV-2"], amount: 25, status: "open", followUpAt: "2026-09-22" }),
      promise({ id: "p3", invoiceIds: ["INV-1"], amount: 99, status: "kept", followUpAt: "2026-09-20" }),
      promise({ id: "p4", invoiceIds: ["INV-1"], amount: 10, status: "cancelled", followUpAt: "2026-09-20" }),
    ],
    TODAY
  );
  assert.equal(cover["inv-1"].promisedAmount, 65);
  assert.equal(cover["inv-2"].promisedAmount, 25);
});

test("open past followUpAt counts as non-kept/broken; kept does not", function () {
  assert.equal(isNonKeptPromise(promise({ id: "a", amount: 1, status: "open", followUpAt: "2026-09-20" }), TODAY), true);
  assert.equal(isNonKeptPromise(promise({ id: "b", amount: 1, status: "open", followUpAt: "2026-09-01" }), TODAY), true);
  assert.equal(isNonKeptPromise(promise({ id: "c", amount: 1, status: "kept", followUpAt: "2026-09-01" }), TODAY), false);
  assert.equal(isNonKeptPromise(promise({ id: "d", amount: 1, status: "cancelled", followUpAt: "2026-09-01" }), TODAY), false);
  assert.equal(isNonKeptPromise(promise({ id: "e", amount: 1, status: "broken", followUpAt: "2026-09-20" }), TODAY), true);
});

test("include when open $ > promised $; skip invoices not on a PTP", function () {
  const rows = buildOverPromiseRows({
    invoices: [
      invoice({ invoiceId: "INV-1", openAmount: 150 }),
      invoice({ invoiceId: "INV-2", openAmount: 50 }),
      invoice({ invoiceId: "INV-9", openAmount: 999 }),
    ],
    promises: [promise({ id: "p1", invoiceIds: ["INV-1"], amount: 100, status: "open", followUpAt: "2026-09-20" })],
    today: TODAY,
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].invoiceId, "INV-1");
  assert.equal(rows[0].promisedAmount, 100);
  assert.equal(rows[0].openAmount, 150);
  assert.equal(rows[0].delta, 50);
  assert.equal(rows[0].overPromise, true);
  assert.equal(rows[0].reason, "over-promise");
});

test("invoice covered exactly by open PTP is not over-promise", function () {
  const rows = buildOverPromiseRows({
    invoices: [invoice({ invoiceId: "INV-1", openAmount: 100 })],
    promises: [promise({ id: "p1", invoiceIds: ["INV-1"], amount: 100, status: "open", followUpAt: "2026-09-20" })],
    today: TODAY,
  });
  assert.equal(rows.length, 0);
});

test("broken PTP with remaining open AR is included even when promised covers open", function () {
  const rows = buildOverPromiseRows({
    invoices: [invoice({ invoiceId: "INV-1", openAmount: 100 })],
    promises: [promise({ id: "p1", invoiceIds: ["INV-1"], amount: 100, status: "open", followUpAt: "2026-09-01" })],
    today: TODAY,
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].broken, true);
  assert.equal(rows[0].overPromise, false);
  assert.equal(rows[0].reason, "broken");
  assert.equal(overPromiseReasonLabel(rows[0].reason), "Broken PTP");
});

test("broken + open $ over promised $ is labeled both", function () {
  const rows = buildOverPromiseRows({
    invoices: [invoice({ invoiceId: "INV-7", openAmount: 200, daysPastDue: 90, bucket: "90-120" })],
    promises: [promise({ id: "p1", invoiceIds: ["INV-7"], amount: 50, status: "broken", followUpAt: "2026-08-01" })],
    today: TODAY,
  });
  assert.equal(rows[0].reason, "over-promise+broken");
  assert.equal(rows[0].delta, 150);
  assert.equal(rows[0].bucket, "90-120");
  assert.equal(overPromiseReasonLabel(rows[0].reason), "Broken · Over-promise");
});

test("invoiceNum fallback lands on invoiceIds join; zero open is skipped", function () {
  const rows = buildOverPromiseRows({
    invoices: [
      invoice({ invoiceId: "INV-3", openAmount: 80 }),
      invoice({ invoiceId: "INV-4", openAmount: 0 }),
    ],
    promises: [
      promise({ id: "p1", invoiceNum: "INV-3", amount: 10, status: "open", followUpAt: "2026-09-20" }),
      promise({ id: "p2", invoiceIds: ["INV-4"], amount: 1, status: "open", followUpAt: "2026-09-20" }),
    ],
    today: TODAY,
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].invoiceId, "INV-3");
  assert.deepEqual(uniqueInvoiceIdsFromPromises([
    promise({ id: "p1", invoiceNum: "INV-3", amount: 10, status: "open", followUpAt: "2026-09-20" }),
  ], TODAY), ["INV-3"]);
});

test("rows carry Customer 360 and Letters deep-links", function () {
  const rows = buildOverPromiseRows({
    invoices: [invoice({ invoiceId: "INV-1", openAmount: 200, customerId: "1001", daysPastDue: 45 })],
    promises: [promise({ id: "p1", invoiceIds: ["INV-1"], amount: 25, status: "open", followUpAt: "2026-09-20", customerId: "1001" })],
    today: TODAY,
  });
  assert.equal(rows[0].customer360Href, customer360Href({ customerId: "1001" }));
  assert.equal(rows[0].customer360Href, "/mikes-360/customer?customer=1001");
  assert.equal(rows[0].lettersHref, collectionsLettersWorkHref({ bucket: "30-60", customerId: "1001" }));
  assert.equal(rows[0].lettersHref, "/collections/letters?bucket=30-60&customer=1001");
  const rolled = summarizeOverPromise(rows);
  assert.equal(rolled.invoiceCount, 1);
  assert.equal(rolled.deltaAmount, 175);
  assert.equal(rolled.excessAmount, 175);
  assert.equal(rows[0].excess, 175);
  assert.equal(rows[0].followUpAt, "2026-09-20");
});

test("customer grain: open AR exceeds the customer's non-kept PTP (untagged invoices)", function () {
  const customers = buildExceedingPromiseCustomers({
    invoices: [
      invoice({ invoiceId: "INV-A", openAmount: 400, customerId: "C9", customerName: "North" }),
      invoice({ invoiceId: "INV-B", openAmount: 150, customerId: "C9", customerName: "North" }),
    ],
    promises: [
      promise({
        id: "p1",
        customerId: "C9",
        customerName: "North",
        amount: 200,
        status: "open",
        followUpAt: "2026-09-22",
      }),
    ],
    today: TODAY,
  });
  assert.equal(customers.length, 1);
  assert.equal(customers[0].customerId, "C9");
  assert.equal(customers[0].promisedAmount, 200);
  assert.equal(customers[0].openAmount, 550);
  assert.equal(customers[0].excess, 350);
  assert.equal(customers[0].followUpAt, "2026-09-22");
  assert.equal(customers[0].invoiceCount, 2);
  assert.deepEqual(
    customers[0].invoices.map(function (row) {
      return row.invoiceId;
    }),
    ["INV-A", "INV-B"]
  );
  assert.deepEqual(uniqueCustomerIdsFromPromises([
    promise({ id: "p1", customerId: "C9", amount: 200, status: "open", followUpAt: "2026-09-22" }),
  ], TODAY), ["C9"]);
});

test("customer grain skips when open AR does not exceed promised $", function () {
  const customers = buildExceedingPromiseCustomers({
    invoices: [invoice({ invoiceId: "INV-1", openAmount: 100 })],
    promises: [promise({ id: "p1", invoiceIds: ["INV-1"], amount: 100, status: "open", followUpAt: "2026-09-20" })],
    today: TODAY,
  });
  assert.equal(customers.length, 0);
});

test("customer promised $ sums every non-kept PTP; kept is ignored; follow-up is earliest", function () {
  const cover = promisedCoverByCustomer(
    [
      promise({ id: "p1", amount: 40, status: "open", followUpAt: "2026-09-28" }),
      promise({ id: "p2", invoiceIds: ["INV-1"], amount: 25, status: "open", followUpAt: "2026-09-18" }),
      promise({ id: "p3", amount: 99, status: "kept", followUpAt: "2026-09-10" }),
    ],
    TODAY
  );
  assert.equal(cover["c1"].promisedAmount, 65);
  assert.equal(cover["c1"].followUpAt, "2026-09-18");
});

test("exceeding KPI uses invoice count and excess $", function () {
  const customers = buildExceedingPromiseCustomers({
    invoices: [
      invoice({ invoiceId: "INV-1", openAmount: 300 }),
      invoice({ invoiceId: "INV-2", openAmount: 50, customerId: "C2", customerName: "Beta" }),
    ],
    promises: [
      promise({ id: "p1", invoiceIds: ["INV-1"], amount: 100, status: "open", followUpAt: "2026-09-20" }),
      promise({ id: "p2", customerId: "C2", customerName: "Beta", amount: 10, status: "open", followUpAt: "2026-09-21" }),
    ],
    today: TODAY,
  });
  const summary = summarizeExceedingPromise(customers);
  assert.equal(summary.customerCount, 2);
  assert.equal(summary.invoiceCount, 2);
  assert.equal(summary.excessAmount, 240);
  const kpi = exceedingPromiseMetric(summary);
  assert.equal(kpi.available, true);
  assert.equal(kpi.count, 2);
  assert.equal(kpi.amount, 240);
  assert.equal(kpi.note, "2 customers");
  const filtered = filterExceedingPromiseCustomers(customers, "INV-2");
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].customerId, "C2");
});

test("shared invoice# does not cross-attach CPG promise cover onto a BF row", function () {
  const rows = buildOverPromiseRows({
    invoices: [
      invoice({ invoiceId: "386", openAmount: 500, customerId: "1001", tenantTag: "cpg" }),
      invoice({ invoiceId: "386", openAmount: 80, customerId: "1001", tenantTag: "bf" }),
    ],
    promises: [
      promise({
        id: "p-cpg",
        invoiceIds: ["386"],
        amount: 100,
        status: "open",
        followUpAt: "2026-09-20",
        tenantTag: "cpg",
        customerId: "1001",
      }),
    ],
    today: TODAY,
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].tenantTag, "cpg");
  assert.equal(rows[0].promisedAmount, 100);
  assert.equal(rows[0].openAmount, 500);

  const customers = buildExceedingPromiseCustomers({
    invoices: [
      invoice({ invoiceId: "386", openAmount: 500, customerId: "1001", tenantTag: "cpg" }),
      invoice({ invoiceId: "386", openAmount: 80, customerId: "2099", tenantTag: "bf" }),
    ],
    promises: [
      promise({
        id: "p-cpg",
        invoiceIds: ["386"],
        amount: 100,
        status: "broken",
        followUpAt: "2026-09-01",
        tenantTag: "cpg",
        customerId: "1001",
      }),
    ],
    today: TODAY,
  });
  assert.equal(customers.length, 1);
  assert.equal(customers[0].customerId, "1001");
  assert.equal(customers[0].invoices.length, 1);
  assert.equal(customers[0].invoices[0].promisedAmount, 100);
});

test("single mode with no scope still matches untagged promises to tagged invoices", function () {
  const rows = buildOverPromiseRows({
    invoices: [invoice({ invoiceId: "386", openAmount: 500, customerId: "1001", tenantTag: "aa" })],
    promises: [
      promise({
        id: "p-aa",
        invoiceIds: ["386"],
        amount: 100,
        status: "open",
        followUpAt: "2026-09-20",
        customerId: "1001",
      }),
    ],
    today: TODAY,
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].invoiceId, "386");
  assert.equal(rows[0].promisedAmount, 100);
  assert.equal(rows[0].openAmount, 500);

  const customers = buildExceedingPromiseCustomers({
    invoices: [invoice({ invoiceId: "386", openAmount: 500, customerId: "1001", tenantTag: "aa" })],
    promises: [
      promise({
        id: "p-aa",
        invoiceIds: ["386"],
        amount: 100,
        status: "open",
        followUpAt: "2026-09-20",
        customerId: "1001",
      }),
    ],
    today: TODAY,
  });
  assert.equal(customers.length, 1);
  assert.equal(customers[0].customerId, "1001");
  assert.equal(customers[0].openAmount, 500);
  assert.equal(customers[0].promisedAmount, 100);
});

test("over-promise days and PTP due today stay on the NY calendar after 7 PM ET", function () {
  const now = new Date("2026-11-11T00:30:00.000Z");
  const today = nyCalendarIso(now);
  const days = daysPastDueOnNyCalendar("2026-11-10", now);
  assert.equal(today, "2026-11-10");
  assert.equal(days, 0);
  const rows = buildOverPromiseRows({
    invoices: [
      invoice({
        invoiceId: "INV-TODAY",
        openAmount: 200,
        dueDate: "2026-11-10",
        daysPastDue: days,
      }),
    ],
    promises: [
      promise({
        id: "p-today",
        invoiceIds: ["INV-TODAY"],
        amount: 50,
        status: "open",
        followUpAt: "2026-11-10",
      }),
    ],
    today: today,
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].broken, false);
  assert.equal(rows[0].status, "Open");
  assert.equal(rows[0].overPromise, true);
  assert.equal(isNonKeptPromise(promise({
    id: "p-today",
    invoiceIds: ["INV-TODAY"],
    amount: 50,
    status: "open",
    followUpAt: "2026-11-10",
  }), today), true);
});
