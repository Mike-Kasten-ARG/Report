import test from "node:test";
import assert from "node:assert/strict";
import { suggestAskTools } from "../askEval";
import {
  COLLECTIONS_ASK_TOOL_NAMES,
  COLLECTIONS_ASK_WELCOME,
  collectionsAskContextNote,
  collectionsAskHref,
  collectionsAskStarters,
  collectionsAskSurface,
  collectionsAskSurfaceLabel,
  compactAgingForAsk,
  compactKpisForAsk,
  compactTasksForAsk,
} from "./askMike";
import { COLLECTIONS_HOME_HREF, COLLECTIONS_LETTERS_HREF, COLLECTIONS_TASK_LIST_HREF } from "./routes";

test("collectionsAskSurface maps Aging / Letters / Task List without sibling bleed", function () {
  assert.equal(collectionsAskSurface("/collections/homepage"), "aging");
  assert.equal(collectionsAskSurface("/collections"), "aging");
  assert.equal(collectionsAskSurface("/collections/aging"), "aging");
  assert.equal(collectionsAskSurface("/collections/task-list"), "task-list");
  assert.equal(collectionsAskSurface("/collections/task-list/x"), "task-list");
  assert.equal(collectionsAskSurface("/collections/over-promise"), "task-list");
  assert.equal(collectionsAskSurface("/collections/letters"), "letters");
  assert.equal(collectionsAskSurface("/collections/letters/preview"), "letters");
  assert.equal(collectionsAskSurfaceLabel("aging"), "Aging");
  assert.equal(collectionsAskSurfaceLabel("task-list"), "Task List");
  assert.equal(collectionsAskSurfaceLabel("letters"), "Letters");
  assert.equal(collectionsAskHref("aging"), COLLECTIONS_HOME_HREF);
  assert.equal(collectionsAskHref("task-list"), COLLECTIONS_TASK_LIST_HREF);
  assert.equal(collectionsAskHref("letters"), COLLECTIONS_LETTERS_HREF);
});

test("each Collections surface has saved-run starter prompts", function () {
  assert.ok(COLLECTIONS_ASK_WELCOME.indexOf("aging") >= 0);
  const aging = collectionsAskStarters("aging");
  const tasks = collectionsAskStarters("task-list");
  const letters = collectionsAskStarters("letters");
  assert.equal(aging.length, 3);
  assert.equal(tasks.length, 4);
  assert.equal(letters.length, 3);
  assert.notEqual(aging[0].question, tasks[0].question);
  assert.ok(collectionsAskContextNote("letters").indexOf("Letters") >= 0);
  assert.equal(collectionsAskContextNote("aging"), "Ask Mike Collections · Aging");
});

test("compactAgingForAsk keeps bucket dollars without invoice rows", function () {
  const compact = compactAgingForAsk({
    asOf: "2026-09-16",
    source: "ar-open",
    note: "days past due",
    buckets: [
      { id: "0-30", label: "0-30", balance: 100, invoiceCount: 2, customerCount: 1, lettersPath: "/collections/letters?bucket=0-30" },
      { id: "120+", label: "120+", balance: 500, invoiceCount: 4, customerCount: 3, href: "/collections/letters?bucket=120%2B" },
      { id: "", balance: 9 },
    ],
    totals: { balance: 600, invoiceCount: 6, customerCount: 4, overdueBalance: 500, overdueInvoiceCount: 4 },
  });
  assert.equal(compact.buckets.length, 2);
  assert.equal(compact.buckets[1].lettersPath.indexOf("/collections/letters"), 0);
  assert.equal(compact.totals.balance, 600);
  assert.equal(compact.asOf, "2026-09-16");
});

test("compactTasksForAsk pins high priority then overdue dollars", function () {
  const compact = compactTasksForAsk({
    note: "queue",
    source: "ar-aging",
    summary: { openCount: 3, highPriority: 1, overdueBalance: 80, overdueInvoices: 2 },
    tasks: [
      { id: "a", customerName: "Low", priority: "normal", overdueBalance: 9, balance: 9 },
      { id: "b", customerName: "High", priority: "high", overdueBalance: 10, balance: 10, followUpAt: "2026-09-01" },
      { id: "c", customerName: "High2", priority: "high", overdueBalance: 50, balance: 50 },
    ],
  });
  assert.equal(compact.top[0].id, "c");
  assert.equal(compact.top[1].id, "b");
  assert.equal(compact.top[1].followUpAt, "2026-09-01");
  assert.equal(compact.summary.highPriority, 1);
});

test("suggestAskTools routes Collections questions to master-only collections tools", function () {
  const aging = suggestAskTools("Summarize open AR aging by days-past-due bucket");
  assert.ok(aging.indexOf("get_collections_aging") >= 0);
  assert.ok(aging.indexOf("get_collections_kpis") >= 0);
  const tasks = suggestAskTools("Which collections follow-ups are overdue on the queue?");
  assert.ok(tasks.indexOf("get_collections_tasks") >= 0);
  const letters = suggestAskTools("Which aging buckets should we send collection letters for?");
  assert.ok(letters.indexOf("get_collections_aging") >= 0);
  const exceeding = suggestAskTools("How many invoices exceed the customer's promise-to-pay, and what is the excess?");
  assert.ok(exceeding.indexOf("get_collections_kpis") >= 0);
  for (let i = 0; i < collectionsAskStarters("aging").length; i++) {
    const tools = suggestAskTools(collectionsAskStarters("aging")[i].question);
    assert.ok(tools.indexOf("get_collections_kpis") >= 0 || tools.indexOf("get_collections_aging") >= 0, collectionsAskStarters("aging")[i].label);
  }
});

test("compactKpisForAsk is the manager-strip numbers Mike can quote", function () {
  const compact = compactKpisForAsk({
    aging: {
      available: true,
      asOf: "2026-09-16",
      totalBalance: 1200,
      buckets: [{ id: "90-120", label: "90-120", balance: 400, lettersPath: "/collections/letters?bucket=90-120" }],
    },
    openPtp: { available: true, count: 2, amount: 300, note: null },
    lettersSent: { available: false, count: 0, amount: 0, note: "not yet" },
    overdueFollowUps: { available: true, count: 5, amount: 0, note: null },
    exceedingPromise: { available: true, count: 7, amount: 420, note: "3 customers" },
  });
  assert.equal(compact.agingTotal, 1200);
  assert.equal(compact.buckets[0].id, "90-120");
  assert.equal(compact.openPtp.amount, 300);
  assert.equal(compact.lettersSent.available, false);
  assert.equal(compact.overdueFollowUps.count, 5);
  assert.equal(compact.exceedingPromise.count, 7);
  assert.equal(compact.exceedingPromise.amount, 420);
  assert.deepEqual(COLLECTIONS_ASK_TOOL_NAMES.slice(), [
    "get_collections_aging",
    "get_collections_tasks",
    "get_collections_kpis",
  ]);
});
