import test from "node:test";
import assert from "node:assert/strict";
import { FOLLOW_UP_AT_FIELD } from "./followUp";
import {
  brokenPromiseFollowUp,
  displayPromiseStatus,
  invoiceIdsFromDb,
  isPromiseBroken,
  parseFollowUpAt,
  parseInvoiceIds,
  parsePromiseStatus,
  pauseChaseFromPromises,
  promiseTaskId,
  requireFollowUpAt,
  shouldWriteBrokenFollowUp,
  summarizePromisesByCustomer,
  toPromiseCalendarItem,
  utcToday,
} from "./promiseModel";
import { taskFromArAgingRow } from "./tasks";
import { nyCalendarIso } from "../years";

test("followUpAt is the shared ISO date field name", function () {
  assert.equal(FOLLOW_UP_AT_FIELD, "followUpAt");
});

test("parseFollowUpAt accepts ISO date and datetime, rejects junk", function () {
  assert.equal(parseFollowUpAt("2026-09-20"), "2026-09-20");
  assert.equal(parseFollowUpAt("2026-09-20T15:04:05.000Z"), "2026-09-20");
  assert.equal(parseFollowUpAt(" 2026-09-20 "), "2026-09-20");
  assert.equal(parseFollowUpAt(""), null);
  assert.equal(parseFollowUpAt("09/20/2026"), null);
  assert.equal(parseFollowUpAt("not-a-date"), null);
  assert.throws(function () {
    requireFollowUpAt("");
  }, /followUpAt is required/);
});

test("PTP due today after 7 PM ET is not broken on the NY calendar", function () {
  const now = new Date("2026-11-11T00:30:00.000Z");
  const today = utcToday(now);
  assert.equal(today, "2026-11-10");
  assert.equal(today, nyCalendarIso(now));
  assert.equal(isPromiseBroken("open", "2026-11-10", today), false);
  assert.equal(displayPromiseStatus("open", "2026-11-10", today), "open");
  assert.equal(isPromiseBroken("open", "2026-11-09", today), true);
});

test("open promises past followUpAt are broken; kept is not", function () {
  assert.equal(isPromiseBroken("open", "2026-09-01", "2026-09-16"), true);
  assert.equal(isPromiseBroken("open", "2026-09-16", "2026-09-16"), false);
  assert.equal(isPromiseBroken("open", "2026-09-20", "2026-09-16"), false);
  assert.equal(isPromiseBroken("kept", "2026-09-01", "2026-09-16"), false);
  assert.equal(isPromiseBroken("cancelled", "2026-09-01", "2026-09-16"), false);
  assert.equal(isPromiseBroken("broken", "2026-09-20", "2026-09-16"), true);
  assert.equal(displayPromiseStatus("open", "2026-09-01", "2026-09-16"), "broken");
  assert.equal(displayPromiseStatus("open", "2026-09-20", "2026-09-16"), "open");
  assert.equal(parsePromiseStatus("KEPT"), "kept");
  assert.equal(parsePromiseStatus("pending"), "open");
  assert.equal(parsePromiseStatus("nope"), "open");
  assert.equal(isPromiseBroken("open", "2026-09-25", "2026-09-20", "2026-09-18"), true);
  assert.equal(isPromiseBroken("open", "2026-09-10", "2026-09-20", "2026-09-22"), false);
});

test("calendar items expose followUpAt for Task List, not a renamed due field", function () {
  const item = toPromiseCalendarItem({
    id: "p1",
    customerId: "C1",
    customerName: "Acme",
    invoiceNum: "INV-9",
    amount: 1250.5,
    followUpAt: "2026-09-20T00:00:00.000Z",
    status: "open",
    today: "2026-09-19",
  });
  assert.equal(item.kind, "promise");
  assert.equal(item.followUpAt, "2026-09-20");
  assert.equal(item.broken, false);
  assert.equal(item.pauseChase, true);
  assert.equal(item.invoiceIds[0], "INV-9");
  assert.equal("dueDate" in item, false);
  assert.equal("promiseDate" in item, false);
  const keys = Object.keys(item);
  assert.equal(keys.indexOf("followUpAt") >= 0, true);
});

test("broken PTP maps to Coder 4 aging taskId cust:<customerId>", function () {
  const aged = taskFromArAgingRow({
    customerKey: "C1",
    customerName: "Acme",
    balance: 400,
    overdueBalance: 400,
    invoiceCount: 1,
    overdueInvoiceCount: 1,
    daysPastDue: 45,
    oldestDueDate: "2026-08-01",
    newestInvoiceDate: "2026-08-01",
    salesman: "Pat",
    branch: "DAL",
    current: 0,
    due_1_30: 0,
    due_31_60: 400,
    due_61_90: 0,
    due_91_150: 0,
    due_150_plus: 0,
  });
  assert.equal(aged.id, "cust:C1");
  assert.equal(promiseTaskId("C1"), aged.id);
  assert.equal(promiseTaskId("cust:C1"), aged.id);
  const write = brokenPromiseFollowUp({ customerId: "C1", followUpAt: "2026-09-16" });
  assert.equal(write.taskId, aged.id);
  assert.equal(write.followUpAt, "2026-09-16");
  assert.equal(write.source, "promise");
  assert.deepEqual(parseInvoiceIds(["A", "B"], "A"), ["A", "B"]);
  assert.deepEqual(parseInvoiceIds("INV-1"), ["INV-1"]);
  assert.deepEqual(invoiceIdsFromDb('["INV-1","INV-2"]', "INV-1"), ["INV-1", "INV-2"]);
  assert.deepEqual(invoiceIdsFromDb(["X"], "Y"), ["X", "Y"]);
});

test("pauseChase is true only while an open PTP exists; broken follow-up writes once", function () {
  assert.equal(
    pauseChaseFromPromises([{ status: "open", followUpAt: "2026-09-20" }], "2026-09-16"),
    true
  );
  assert.equal(
    pauseChaseFromPromises([{ status: "open", followUpAt: "2026-09-01" }], "2026-09-16"),
    false
  );
  assert.equal(
    pauseChaseFromPromises([{ status: "kept", followUpAt: "2026-09-20" }], "2026-09-16"),
    false
  );
  assert.equal(shouldWriteBrokenFollowUp("open", "broken"), true);
  assert.equal(shouldWriteBrokenFollowUp("broken", "broken"), false);
  assert.equal(shouldWriteBrokenFollowUp("open", "kept"), false);
});

test("promise summary counts broken vs open per customer for Letters worklist", function () {
  const rows = summarizePromisesByCustomer(
    [
      { customerId: "C1", customerName: "Acme", status: "open", followUpAt: "2026-09-20", remainingAmount: 40 },
      { customerId: "C1", customerName: "Acme", status: "open", followUpAt: "2026-09-01", remainingAmount: 10 },
      { customerId: "C1", customerName: "Acme", status: "broken", followUpAt: "2026-08-01", remainingAmount: 25 },
      { customerId: "C2", customerName: "Beta", status: "kept", followUpAt: "2026-09-01", remainingAmount: 0 },
    ],
    "2026-09-16"
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].customerId, "C1");
  assert.equal(rows[0].brokenPromiseCount, 2);
  assert.equal(rows[0].openPromiseCount, 1);
  assert.equal(rows[0].pauseChase, true);
  assert.equal(rows[0].remainingAmount, 40);
  assert.equal(rows[0].brokenRemainingAmount, 35);
  assert.equal(rows[1].customerId, "C2");
  assert.equal(rows[1].brokenPromiseCount, 0);
  assert.equal(rows[1].openPromiseCount, 0);
  assert.equal(rows[1].pauseChase, false);
});
