import test from "node:test";
import assert from "node:assert/strict";
import {
  addIsoDays,
  applyFollowUps,
  followUpCountsByDay,
  formatFollowUpDay,
  localIsoDate,
  monthGrid,
  monthLabel,
  normalizeFollowUpAt,
  scheduledFollowUpCount,
  tasksOnFollowUpDay,
  weekDays,
  weekStartSunday,
} from "./followUp";
import type { CollectionTask } from "./tasks";

function task(partial: Partial<CollectionTask>): CollectionTask {
  return {
    id: "cust:C1",
    customerKey: "C1",
    customerName: "Acme",
    balance: 100,
    overdueBalance: 100,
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

test("followUpAt normalizes to ISO date YYYY-MM-DD only", function () {
  assert.equal(normalizeFollowUpAt("2026-09-16"), "2026-09-16");
  assert.equal(normalizeFollowUpAt("2026-09-16T15:04:05.000Z"), "2026-09-16");
  assert.equal(normalizeFollowUpAt("2026-09-31"), null);
  assert.equal(normalizeFollowUpAt(""), null);
  assert.equal(normalizeFollowUpAt(null), null);
  assert.equal(normalizeFollowUpAt("next week"), null);
});

test("applyFollowUps stamps followUpAt onto matching task ids", function () {
  const stamped = applyFollowUps([task({ id: "cust:C1" }), task({ id: "cust:C2", customerKey: "C2" })], {
    "cust:C1": "2026-09-18T00:00:00.000Z",
  });
  assert.equal(stamped[0].followUpAt, "2026-09-18");
  assert.equal(stamped[1].followUpAt, null);
  assert.equal(scheduledFollowUpCount(stamped), 1);
});

test("calendar day click returns only tasks due that followUpAt", function () {
  const tasks = [
    task({ id: "cust:A", followUpAt: "2026-09-16" }),
    task({ id: "cust:B", followUpAt: "2026-09-17" }),
    task({ id: "cust:C", followUpAt: null }),
  ];
  assert.deepEqual(
    tasksOnFollowUpDay(tasks, "2026-09-16").map(function (row) {
      return row.id;
    }),
    ["cust:A"]
  );
  assert.deepEqual(followUpCountsByDay(tasks), { "2026-09-16": 1, "2026-09-17": 1 });
});

test("month grid is 42 Sunday-start cells and week view is 7 days", function () {
  const cells = monthGrid(2026, 9);
  assert.equal(cells.length, 42);
  assert.equal(cells[0].followUpAt, "2026-08-30");
  assert.equal(cells[0].inMonth, false);
  assert.equal(cells[2].followUpAt, "2026-09-01");
  assert.equal(cells[2].inMonth, true);
  assert.equal(weekStartSunday("2026-09-16"), "2026-09-13");
  assert.deepEqual(weekDays("2026-09-16"), [
    "2026-09-13",
    "2026-09-14",
    "2026-09-15",
    "2026-09-16",
    "2026-09-17",
    "2026-09-18",
    "2026-09-19",
  ]);
  assert.equal(addIsoDays("2026-09-30", 1), "2026-10-01");
  assert.equal(monthLabel(2026, 9), "September 2026");
  assert.equal(formatFollowUpDay("2026-09-16"), "September 16, 2026");
});

test("localIsoDate is YYYY-MM-DD", function () {
  const after7pmEt = new Date("2026-11-11T00:30:00.000Z");
  assert.match(localIsoDate(after7pmEt), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(after7pmEt.toISOString().slice(0, 10), "2026-11-11");
  assert.equal(localIsoDate(after7pmEt), "2026-11-10");
  assert.equal(localIsoDate(new Date("2026-09-16T16:00:00.000Z")), "2026-09-16");
});
