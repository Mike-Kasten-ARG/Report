import test from "node:test";
import assert from "node:assert/strict";
import {
  agingBucketsFromApiPayload,
  agingFromSqlRows,
  emptyManagerStrip,
  emptyStripAging,
  lettersSentFromHistory,
  mergeOverdueFollowUps,
  openPtpFromPromises,
  overdueFollowUpsFromTasks,
  stripBucketFromDaysPastDue,
} from "./managerStrip";
import type { CollectionTask } from "./tasks";
import { nyCalendarIso } from "../years";

function task(partial: Partial<CollectionTask>): CollectionTask {
  return {
    id: "cust:C1",
    customerKey: "C1",
    customerName: "Acme",
    balance: 100,
    overdueBalance: 80,
    invoiceCount: 1,
    overdueInvoiceCount: 1,
    agingBucket: "1-30",
    daysPastDue: 12,
    oldestDueDate: "2026-09-01",
    newestInvoiceDate: "2026-08-20",
    salesman: "Pat",
    branch: "DAL",
    status: "open",
    priority: "medium",
    followUpAt: null,
    owner: null,
    source: "ar-aging",
    ...partial,
  };
}

test("strip buckets follow Coder 1 Current + overdue days past due", function () {
  assert.equal(stripBucketFromDaysPastDue(null, true), "current");
  assert.equal(stripBucketFromDaysPastDue(-4), "current");
  assert.equal(stripBucketFromDaysPastDue(0), "current");
  assert.equal(stripBucketFromDaysPastDue(1), "1-30");
  assert.equal(stripBucketFromDaysPastDue(29), "1-30");
  assert.equal(stripBucketFromDaysPastDue(30), "30-60");
  assert.equal(stripBucketFromDaysPastDue(31), "30-60");
  assert.equal(stripBucketFromDaysPastDue(59), "30-60");
  assert.equal(stripBucketFromDaysPastDue(90), "90-120");
  assert.equal(stripBucketFromDaysPastDue(120), "120+");
});

test("agingBucketsFromApiPayload reads GET /api/collections/aging balance", function () {
  const parsed = agingBucketsFromApiPayload({
    asOf: "2026-09-16",
    buckets: [
      { id: "1-30", label: "1-30", balance: 100, invoiceCount: 2, customerCount: 1, lettersPath: "/collections/letters?bucket=1-30" },
      { id: "120+", balance: 500, invoiceCount: 1, customerCount: 1 },
    ],
    totals: { balance: 600 },
  });
  assert.equal(parsed && parsed.available, true);
  assert.equal(parsed && parsed.buckets.length, 6);
  assert.equal(parsed && parsed.buckets[0].id, "current");
  assert.equal(parsed && parsed.buckets[1].id, "1-30");
  assert.equal(parsed && parsed.buckets[1].balance, 100);
  assert.equal(parsed && parsed.buckets[5].id, "120+");
  assert.equal(parsed && parsed.buckets[5].balance, 500);
  assert.equal(parsed && parsed.buckets[2].balance, 0);
  assert.equal(parsed && parsed.totalBalance, 600);
  assert.equal(parsed && parsed.buckets[5].lettersPath.indexOf("bucket=") >= 0, true);
});

test("agingBucketsFromApiPayload reads /aging/buckets openAmount alias", function () {
  const parsed = agingBucketsFromApiPayload({
    buckets: [
      { id: "60-90", openAmount: 1234.5, customerCount: 3, lettersPath: "/collections/letters?bucket=60-90" },
    ],
    totals: { openAmount: 1234.5 },
  });
  assert.equal(parsed && parsed.available, true);
  const mid = parsed && parsed.buckets.find(function (row) {
    return row.id === "60-90";
  });
  assert.equal(mid && mid.balance, 1234.5);
  assert.equal(parsed && parsed.totalBalance, 1234.5);
});

test("agingBucketsFromApiPayload is null for unrelated payloads", function () {
  assert.equal(agingBucketsFromApiPayload(null), null);
  assert.equal(agingBucketsFromApiPayload({ error: "Not found" }), null);
  assert.equal(agingBucketsFromApiPayload({ tasks: [] }), null);
});

test("honest empty strip uses dashes-ready zeros and availability flags", function () {
  const empty = emptyManagerStrip();
  assert.equal(empty.aging.available, false);
  assert.equal(empty.aging.buckets.length, 6);
  assert.equal(empty.openPtp.available, false);
  assert.equal(empty.openPtp.amount, 0);
  assert.equal(empty.lettersSent.available, false);
  assert.equal(empty.overdueFollowUps.available, false);
  assert.equal(empty.exceedingPromise.available, false);
  assert.equal(empty.exceedingPromise.count, 0);
  assert.equal(emptyStripAging().source, "empty");
});

test("open PTP sums only open promises with followUpAt on or after today", function () {
  const metric = openPtpFromPromises(
    [
      { status: "open", followUpAt: "2026-09-20", amount: 100 },
      { status: "open", followUpAt: "2026-09-10", amount: 50 },
      { status: "kept", followUpAt: "2026-09-22", amount: 80 },
      { status: "open", followUpAt: "2026-09-16", amount: 25 },
    ],
    "2026-09-16"
  );
  assert.equal(metric.available, true);
  assert.equal(metric.count, 2);
  assert.equal(metric.amount, 125);
});

test("print packs prefer pdf action count when history has action", function () {
  const pdf = lettersSentFromHistory({ total: 4, pdfCount: 2, hasAction: true });
  assert.equal(pdf.count, 2);
  const assigns = lettersSentFromHistory({ total: 4, pdfCount: 0, hasAction: true });
  assert.equal(assigns.count, 0);
  assert.match(String(assigns.note), /assignment/);
  assert.match(String(assigns.note), /no print packs yet/);
  const noAction = lettersSentFromHistory({ total: 3, hasAction: false });
  assert.equal(noAction.count, 3);
});

test("PTP due today after 7 PM ET stays in the open PTP count", function () {
  const today = nyCalendarIso(new Date("2026-11-11T00:30:00.000Z"));
  assert.equal(today, "2026-11-10");
  const metric = openPtpFromPromises(
    [
      { status: "open", followUpAt: "2026-11-10", amount: 125 },
      { status: "open", followUpAt: "2026-11-09", amount: 40 },
    ],
    today
  );
  assert.equal(metric.count, 1);
  assert.equal(metric.amount, 125);
});

test("overdue follow-ups are followUpAt before today", function () {
  const metric = overdueFollowUpsFromTasks(
    [
      task({ id: "cust:A", followUpAt: "2026-09-15", overdueBalance: 40 }),
      task({ id: "cust:B", followUpAt: "2026-09-16", overdueBalance: 10 }),
      task({ id: "cust:C", followUpAt: null, overdueBalance: 99 }),
    ],
    "2026-09-16"
  );
  assert.equal(metric.count, 1);
  assert.equal(metric.amount, 40);
});

test("follow-up due today after 7 PM ET is not overdue", function () {
  const today = nyCalendarIso(new Date("2026-11-11T00:30:00.000Z"));
  const metric = overdueFollowUpsFromTasks(
    [
      task({ id: "cust:A", followUpAt: "2026-11-10", overdueBalance: 10 }),
      task({ id: "cust:B", followUpAt: "2026-11-09", overdueBalance: 25 }),
    ],
    today
  );
  assert.equal(metric.count, 1);
  assert.equal(metric.amount, 25);
});

test("mergeOverdueFollowUps prefers store count and task amount", function () {
  const merged = mergeOverdueFollowUps(
    { available: true, count: 3, amount: 0, note: null },
    { available: true, count: 1, amount: 250, note: null }
  );
  assert.equal(merged.count, 3);
  assert.equal(merged.amount, 250);
});

test("agingFromSqlRows fills all Coder 1 buckets and aliases 0-30 to 1-30", function () {
  const aging = agingFromSqlRows(
    [
      { bucketId: "0-30", balance: 10, invoiceCount: 1, customerCount: 1 },
      { bucketId: "current", balance: 5, invoiceCount: 1, customerCount: 1 },
      { bucketId: "90-120", balance: 90, invoiceCount: 2, customerCount: 1 },
    ],
    "2026-09-16"
  );
  assert.equal(aging.available, true);
  assert.equal(aging.source, "open-ar");
  assert.equal(aging.buckets[0].id, "current");
  assert.equal(aging.buckets[0].balance, 5);
  assert.equal(aging.buckets[1].id, "1-30");
  assert.equal(aging.buckets[1].balance, 10);
  assert.equal(aging.buckets[4].id, "90-120");
  assert.equal(aging.buckets[4].balance, 90);
  assert.equal(aging.totalBalance, 105);
});
