import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { customer360Href } from "../mikes360/customerHref";
import { applyOwnersToTasks } from "./assignment";
import { mergeFollowUpTasks } from "./createTask";
import { applyFollowUps } from "./followUp";
import {
  agingBucketFromDue,
  collectionTaskId,
  filterCollectionTasks,
  isCollectionsWork,
  priorityFromAging,
  summarizeCollectionTasks,
  taskFromArAgingRow,
  taskListAgingBanner,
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

test("Task List empty copy only when the shared eligible book is empty or unavailable", function () {
  assert.equal(taskListAgingBanner({ loading: true, source: "empty" }), "none");
  assert.equal(taskListAgingBanner({ agingUnavailable: true, source: "empty" }), "unavailable");
  assert.equal(taskListAgingBanner({ source: "empty", populationInvoiceCount: 0 }), "empty");
  assert.equal(
    taskListAgingBanner({ source: "empty", populationInvoiceCount: 21, hasAgingTasks: false }),
    "none"
  );
  assert.equal(
    taskListAgingBanner({ source: "ar-aging", populationInvoiceCount: 21, hasAgingTasks: false }),
    "none"
  );
  assert.equal(taskListAgingBanner({ source: "follow-up", populationInvoiceCount: 0 }), "empty");
  assert.equal(taskListAgingBanner({ source: "ar-aging", hasAgingTasks: true }), "none");
});

test("Task List consumes Coder 1 loadEligibleInvoicePopulation — no parallel open-AR SQL", function () {
  const loadTasks = readFileSync(join(process.cwd(), "app/lib/collections/loadTasks.ts"), "utf8");
  const taskList = readFileSync(join(process.cwd(), "app/components/CollectionsTaskList.tsx"), "utf8");
  assert.equal(loadTasks.indexOf("loadEligibleInvoicePopulation") >= 0, true);
  assert.equal(loadTasks.indexOf('from "./eligibleInvoices"') >= 0, true);
  assert.equal(loadTasks.indexOf("tasksFromEligibleInvoices") >= 0, true);
  assert.equal(loadTasks.indexOf("FROM public.nte_accounting_open_ar") < 0, true);
  assert.equal(loadTasks.indexOf("AGING_BUDGET_MS") < 0, true);
  assert.equal(loadTasks.indexOf("loadOpenArAgingInvoices") < 0, true);
  assert.equal(loadTasks.indexOf('from "./loadEligibleInvoices"') < 0, true);
  assert.equal(taskList.indexOf("taskListAgingBanner") >= 0, true);
});

test("shared cust# yields two distinct tenant-qualified task ids", function () {
  assert.equal(collectionTaskId("cpg", "1001", true), "cust:cpg|1001");
  assert.equal(collectionTaskId("bf", "1001", true), "cust:bf|1001");
  assert.notEqual(collectionTaskId("cpg", "1001", true), collectionTaskId("bf", "1001", true));
  const tasks = tasksFromArAging(
    [
      row({
        customerKey: "1001",
        customerName: "Shared",
        tenantTag: "cpg",
        overdueBalance: 40,
        daysPastDue: 20,
        due_1_30: 40,
        current: 0,
      }),
      row({
        customerKey: "1001",
        customerName: "Shared",
        tenantTag: "bf",
        overdueBalance: 25,
        daysPastDue: 80,
        due_61_90: 25,
        current: 0,
      }),
    ],
    true
  );
  assert.equal(tasks.length, 2);
  const ids = tasks.map(function (task) { return task.id; }).sort();
  assert.deepEqual(ids, ["cust:bf|1001", "cust:cpg|1001"]);
  assert.equal(taskFromArAgingRow(row({ customerKey: "C1" })).id, "cust:C1");
});

test("single-tenant tagged aging row keeps cust:<cust> and stamps an old-format follow-up", function () {
  const aged = taskFromArAgingRow(
    row({
      customerKey: "1001",
      customerName: "Shared Co",
      tenantTag: "aa",
      overdueBalance: 40,
      daysPastDue: 20,
      due_1_30: 40,
      current: 0,
    }),
    false
  );
  assert.equal(aged.id, "cust:1001");
  assert.equal(aged.tenantTag, undefined);
  const stamped = applyFollowUps([aged], { "cust:1001": "2026-09-18" });
  const merged = mergeFollowUpTasks(stamped, [{ taskId: "cust:1001", followUpAt: "2026-09-18", customerName: "Shared Co" }], false);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].id, "cust:1001");
  assert.equal(merged[0].followUpAt, "2026-09-18");
  assert.equal(merged[0].source, "ar-aging");
  const owned = applyOwnersToTasks(merged, { "1001": "Pat" });
  assert.equal(owned[0].owner, "Pat");
});

test("follow-up-only task shows its owner", function () {
  const merged = mergeFollowUpTasks([], [{ taskId: "cust:1001", followUpAt: "2026-09-21", customerName: "Manual Co" }], false);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].source, "follow-up");
  assert.equal(merged[0].owner, null);
  const owned = applyOwnersToTasks(merged, { "1001": "Riley" });
  assert.equal(owned[0].owner, "Riley");
});
