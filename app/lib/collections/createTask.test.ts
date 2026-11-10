import test from "node:test";
import assert from "node:assert/strict";
import {
  customerKeyFromTaskId,
  mergeFollowUpTasks,
  parseCreateTaskBody,
  taskFromFollowUp,
} from "./createTask";
import { applyFollowUps } from "./followUp";
import { promiseTaskId } from "./promiseModel";
import { filterCollectionTasks, taskFromArAgingRow, type ArAgingCustomerRow } from "./tasks";

test("parseCreateTaskBody requires customerId and followUpAt ISO date", function () {
  assert.throws(function () {
    parseCreateTaskBody({});
  }, /customerId is required/);
  assert.throws(function () {
    parseCreateTaskBody({ customerId: "C1" });
  }, /followUpAt is required/);
  const parsed = parseCreateTaskBody({
    customerId: "cust:C9",
    customerName: "Acme",
    followUpAt: "2026-09-20T15:00:00.000Z",
  });
  assert.equal(parsed.customerId, "C9");
  assert.equal(parsed.customerName, "Acme");
  assert.equal(parsed.followUpAt, "2026-09-20");
  assert.equal(parsed.taskId, "cust:C9");
  assert.equal(customerKeyFromTaskId("cust:C9"), "C9");
  assert.equal(promiseTaskId("C9"), "cust:C9");
  const fromListId = parseCreateTaskBody({
    customerId: "cust:aa|1001",
    followUpAt: "2026-09-20",
  });
  assert.equal(fromListId.customerId, "1001");
  assert.equal(fromListId.taskId, "cust:1001");
});

test("taskFromFollowUp synthesizes a calendar row without aging balances", function () {
  const task = taskFromFollowUp({
    customerId: "C1",
    customerName: "Acme Electric",
    followUpAt: "2026-09-18",
  });
  assert.equal(task.id, "cust:C1");
  assert.equal(task.customerKey, "C1");
  assert.equal(task.customerName, "Acme Electric");
  assert.equal(task.followUpAt, "2026-09-18");
  assert.equal(task.source, "follow-up");
  assert.equal(task.balance, 0);
  assert.equal(task.status, "open");
});

test("mergeFollowUpTasks keeps aging rows and adds follow-ups missing from aging", function () {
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
  } as ArAgingCustomerRow);
  const stamped = applyFollowUps([aged], { "cust:C1": "2026-09-18" });
  const merged = mergeFollowUpTasks(stamped, [
    { taskId: "cust:C1", followUpAt: "2026-09-18", customerName: "Acme" },
    { taskId: "cust:C2", followUpAt: "2026-09-19", customerName: "Beta Co" },
  ]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, "cust:C1");
  assert.equal(merged[0].source, "ar-aging");
  assert.equal(merged[0].followUpAt, "2026-09-18");
  assert.equal(merged[0].overdueBalance, 400);
  assert.equal(merged[1].id, "cust:C2");
  assert.equal(merged[1].source, "follow-up");
  assert.equal(merged[1].followUpAt, "2026-09-19");
  assert.equal(merged[1].customerName, "Beta Co");
});

test("empty aging still yields follow-up-only calendar tasks", function () {
  const merged = mergeFollowUpTasks([], [{ taskId: "C7", followUpAt: "2026-09-21", customerName: "Manual Co" }]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].id, "cust:C7");
  assert.equal(merged[0].source, "follow-up");
  assert.equal(merged[0].followUpAt, "2026-09-21");
});

test("aging-bucket filters do not hide follow-up-only tasks", function () {
  const followUp = taskFromFollowUp({
    customerId: "M1",
    customerName: "Manual Co",
    followUpAt: "2026-09-22",
  });
  const aged = taskFromArAgingRow({
    customerKey: "A1",
    customerName: "Aged Co",
    balance: 80,
    overdueBalance: 80,
    invoiceCount: 1,
    overdueInvoiceCount: 1,
    daysPastDue: 70,
    oldestDueDate: "2026-07-01",
    newestInvoiceDate: "2026-07-01",
    salesman: "Pat",
    branch: "DAL",
    current: 0,
    due_1_30: 0,
    due_31_60: 0,
    due_61_90: 80,
    due_91_150: 0,
    due_150_plus: 0,
  } as ArAgingCustomerRow);
  const mixed = filterCollectionTasks([aged, followUp], { agingBucket: "61-90" });
  assert.equal(mixed.length, 2);
  assert.equal(mixed[0].source, "ar-aging");
  assert.equal(mixed[1].source, "follow-up");
  const emptyAging = filterCollectionTasks([followUp], { agingBucket: "150+" });
  assert.equal(emptyAging.length, 1);
  assert.equal(emptyAging[0].id, "cust:M1");
});
