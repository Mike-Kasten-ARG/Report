import test from "node:test";
import assert from "node:assert/strict";
import { customer360Href } from "../mikes360/customerHref";
import {
  agingBucketFromDue,
  filterCollectionTasks,
  isCollectionsWork,
  priorityFromAging,
  summarizeCollectionTasks,
  tasksFromArAging,
  type ArAgingCustomerRow,
} from "./tasks";

function row(partial: Partial<ArAgingCustomerRow>): ArAgingCustomerRow {
  return {
    customerKey: "C1",
    customerName: "Acme Electric",
    balance: 1000,
    overdueBalance: 0,
    invoiceCount: 2,
    overdueInvoiceCount: 0,
    daysPastDue: 0,
    oldestDueDate: null,
    newestInvoiceDate: "2026-09-01",
    salesman: "Pat",
    branch: "DAL",
    current: 1000,
    due_1_30: 0,
    due_31_60: 0,
    due_61_90: 0,
    due_91_150: 0,
    due_150_plus: 0,
    ...partial,
  };
}

test("current AR with no past-due is not a collections task", function () {
  assert.equal(isCollectionsWork(row({})), false);
  assert.deepEqual(tasksFromArAging([row({})]), []);
});

test("worst due bucket wins aging and drives priority", function () {
  const aged = row({
    overdueBalance: 400,
    overdueInvoiceCount: 1,
    daysPastDue: 110,
    current: 200,
    due_1_30: 100,
    due_91_150: 400,
    due_150_plus: 0,
  });
  assert.equal(agingBucketFromDue(aged), "91-150");
  assert.equal(priorityFromAging({ agingBucket: "91-150", daysPastDue: 110, overdueBalance: 400 }), "high");
  const tasks = tasksFromArAging([aged]);
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].id, "cust:C1");
  assert.equal(customer360Href({ customerKey: tasks[0].customerKey, id: tasks[0].id }), "/mikes-360/customer?customer=C1");
  assert.equal(tasks[0].status, "open");
  assert.equal(tasks[0].priority, "high");
  assert.equal(tasks[0].followUpAt, null);
  assert.equal(tasks[0].owner, null);
  assert.equal(tasks[0].source, "ar-aging");
});

test("task list sorts high-priority aged balances first", function () {
  const tasks = tasksFromArAging([
    row({
      customerKey: "N",
      customerName: "Normal Co",
      overdueBalance: 50,
      daysPastDue: 12,
      due_1_30: 50,
      current: 0,
    }),
    row({
      customerKey: "H",
      customerName: "Hot Co",
      overdueBalance: 900,
      daysPastDue: 160,
      due_150_plus: 900,
      current: 0,
    }),
  ]);
  assert.equal(tasks[0].customerKey, "H");
  assert.equal(tasks[1].customerKey, "N");
});

test("filters and summary stay honest on empty or partial queues", function () {
  const empty = tasksFromArAging([]);
  assert.deepEqual(summarizeCollectionTasks(empty), {
    openCount: 0,
    highPriority: 0,
    overdueBalance: 0,
    overdueInvoices: 0,
  });
  const tasks = tasksFromArAging([
    row({
      customerKey: "A",
      customerName: "Alpha",
      overdueBalance: 80,
      overdueInvoiceCount: 2,
      daysPastDue: 70,
      due_61_90: 80,
      current: 0,
    }),
  ]);
  assert.equal(filterCollectionTasks(tasks, { q: "alp" }).length, 1);
  assert.equal(filterCollectionTasks(tasks, { q: "zzz" }).length, 0);
  tasks[0].owner = "Pat";
  assert.equal(filterCollectionTasks(tasks, { owner: "pat" }).length, 1);
  assert.equal(filterCollectionTasks(tasks, { owner: "unassigned" }).length, 0);
  assert.equal(filterCollectionTasks([{ ...tasks[0], owner: null }], { owner: "unassigned" }).length, 1);
  assert.equal(filterCollectionTasks(tasks, { agingBucket: "61-90" }).length, 1);
  assert.equal(filterCollectionTasks(tasks, { priority: "high" }).length, 0);
  const summary = summarizeCollectionTasks(tasks);
  assert.equal(summary.openCount, 1);
  assert.equal(summary.highPriority, 0);
  assert.equal(summary.overdueBalance, 80);
  assert.equal(summary.overdueInvoices, 2);
});
