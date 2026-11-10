import test from "node:test";
import assert from "node:assert/strict";
import { suggestAskTools } from "../askEval";
import {
  COLLECTIONS_ASK_STARTERS,
  COLLECTIONS_ASK_TOOL_NAMES,
  COLLECTIONS_ASK_WELCOME,
  collectionsAskContextNote,
  collectionsAskHref,
  collectionsAskStarters,
  collectionsAskSurface,
  collectionsAskSurfaceLabel,
  collectionsAskSystemPrompt,
  compactAgingForAsk,
  compactCalendarForAsk,
  compactKpisForAsk,
  compactLetterheadForAsk,
  compactLettersForAsk,
  compactLetterSendsForAsk,
  compactOverPromiseForAsk,
  compactPromisesForAsk,
  compactTasksForAsk,
  isCollectionsAskSurface,
  suggestCollectionsAskTools,
} from "./askMike";
import {
  COLLECTIONS_COLLECTORS_HREF,
  COLLECTIONS_HOME_HREF,
  COLLECTIONS_LETTERHEAD_HREF,
  COLLECTIONS_LETTERS_HREF,
  COLLECTIONS_NOTES_HREF,
  COLLECTIONS_OVER_PROMISE_HREF,
  COLLECTIONS_TASK_LIST_HREF,
} from "./routes";

test("collectionsAskSurface maps every Collections page without sibling bleed", function () {
  assert.equal(collectionsAskSurface("/collections/homepage"), "aging");
  assert.equal(collectionsAskSurface("/collections"), "aging");
  assert.equal(collectionsAskSurface("/collections/aging"), "aging");
  assert.equal(collectionsAskSurface("/collections/task-list"), "task-list");
  assert.equal(collectionsAskSurface("/collections/task-list/x"), "task-list");
  assert.equal(collectionsAskSurface("/collections/collectors"), "collectors");
  assert.equal(collectionsAskSurface("/collections/over-promise"), "over-promise");
  assert.equal(collectionsAskSurface("/collections/letters"), "letters");
  assert.equal(collectionsAskSurface("/collections/letters/preview"), "letters");
  assert.equal(collectionsAskSurface("/collections/letter-types"), "letter-types");
  assert.equal(collectionsAskSurface("/collections/letterhead"), "letterhead");
  assert.equal(collectionsAskSurface("/collections/notes"), "notes");
  assert.equal(collectionsAskSurfaceLabel("aging"), "Aging");
  assert.equal(collectionsAskSurfaceLabel("task-list"), "Task List");
  assert.equal(collectionsAskSurfaceLabel("collectors"), "Collectors");
  assert.equal(collectionsAskSurfaceLabel("over-promise"), "Over-promise");
  assert.equal(collectionsAskSurfaceLabel("letters"), "Letters");
  assert.equal(collectionsAskSurfaceLabel("letterhead"), "Document settings");
  assert.equal(collectionsAskSurfaceLabel("notes"), "Notes");
  assert.equal(collectionsAskHref("aging"), COLLECTIONS_HOME_HREF);
  assert.equal(collectionsAskHref("task-list"), COLLECTIONS_TASK_LIST_HREF);
  assert.equal(collectionsAskHref("collectors"), COLLECTIONS_COLLECTORS_HREF);
  assert.equal(collectionsAskHref("over-promise"), COLLECTIONS_OVER_PROMISE_HREF);
  assert.equal(collectionsAskHref("letters"), COLLECTIONS_LETTERS_HREF);
  assert.equal(collectionsAskHref("letterhead"), COLLECTIONS_LETTERHEAD_HREF);
  assert.equal(collectionsAskHref("notes"), COLLECTIONS_NOTES_HREF);
});

test("each Collections surface has the five useful desk prompts", function () {
  assert.ok(COLLECTIONS_ASK_WELCOME.indexOf("past due") >= 0);
  assert.equal(COLLECTIONS_ASK_STARTERS.length, 5);
  const labels = COLLECTIONS_ASK_STARTERS.map(function (row) {
    return row.label;
  });
  assert.ok(labels.indexOf("Who's past due") >= 0);
  assert.ok(labels.indexOf("Who broke PTP") >= 0);
  assert.ok(labels.indexOf("Chase today") >= 0);
  assert.ok(labels.indexOf("Letter status") >= 0);
  assert.ok(labels.indexOf("Calendar follow-ups") >= 0);
  const aging = collectionsAskStarters("aging");
  const notes = collectionsAskStarters("notes");
  assert.equal(aging.length, 5);
  assert.deepEqual(aging, notes);
  assert.ok(collectionsAskContextNote("letters").indexOf("Letters") >= 0);
  assert.equal(collectionsAskContextNote("aging"), "Ask Mike Collections · Aging");
});

test("collections system prompt stays off BI sales and Hermes", function () {
  const prompt = collectionsAskSystemPrompt({ customer: "C1" });
  assert.ok(prompt.indexOf("Ask Mike Collections") >= 0);
  assert.ok(prompt.indexOf("get_collections_aging") >= 0);
  assert.ok(prompt.indexOf("get_collections_promises") >= 0);
  assert.ok(prompt.indexOf("get_collections_letters") >= 0);
  assert.ok(prompt.indexOf("get_collections_calendar") >= 0);
  assert.ok(prompt.indexOf("print packs") >= 0);
  assert.ok(prompt.indexOf("letters sent") < 0);
  assert.ok(prompt.indexOf("C1") >= 0);
  assert.ok(prompt.indexOf("get_customer_360") < 0);
  assert.ok(prompt.indexOf("get_sales_scorecard") < 0);
  assert.ok(prompt.indexOf("YTD GP") < 0);
  assert.ok(!/hermes b2b/i.test(prompt) || /not Hermes/i.test(prompt));
  assert.ok(isCollectionsAskSurface("collections"));
  assert.equal(isCollectionsAskSurface("bi"), false);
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
  const broke = suggestAskTools("Who broke promise-to-pay?");
  assert.ok(broke.indexOf("get_collections_promises") >= 0);
  for (let i = 0; i < collectionsAskStarters("aging").length; i++) {
    const tools = suggestAskTools(collectionsAskStarters("aging")[i].question);
    assert.ok(
      tools.indexOf("get_collections_kpis") >= 0 ||
        tools.indexOf("get_collections_aging") >= 0 ||
        tools.indexOf("get_collections_promises") >= 0 ||
        tools.indexOf("get_collections_letters") >= 0 ||
        tools.indexOf("get_collections_calendar") >= 0,
      collectionsAskStarters("aging")[i].label
    );
  }
});

test("suggestCollectionsAskTools never routes to BI sales tools", function () {
  const names = suggestCollectionsAskTools("What is YTD GP% and who is past due?");
  for (let i = 0; i < names.length; i++) {
    assert.equal(names[i].indexOf("get_collections_"), 0, names[i]);
  }
  assert.ok(names.indexOf("get_collections_aging") >= 0);
  const broke = suggestCollectionsAskTools("Who broke PTP?");
  assert.ok(broke.indexOf("get_collections_promises") >= 0);
  const disputes = suggestCollectionsAskTools("Which invoices have an open dispute or missing POD?");
  assert.ok(disputes.indexOf("get_collections_promises") >= 0);
  const chase = suggestCollectionsAskTools("What should we chase today?");
  assert.ok(chase.indexOf("get_collections_calendar") >= 0);
  const letters = suggestCollectionsAskTools("What is collection letter status?");
  assert.ok(letters.indexOf("get_collections_letters") >= 0);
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
    "get_collections_letters",
    "get_collections_promises",
    "get_collections_over_promise",
    "get_collections_letterhead",
    "get_collections_calendar",
    "get_collections_collectors",
  ]);
});

test("compact letters / promises / calendar / letterhead stay quote-sized", function () {
  const letters = compactLettersForAsk([
    { action: "assign", when: "2026-09-17T12:00:00Z", customerId: "C1", template: { name: "Friendly" }, invoiceIds: ["1"] },
    { action: "pdf", when: "2026-09-17T13:00:00Z", customerId: "C1", template: { name: "Friendly" }, invoiceIds: ["1", "2"] },
    { action: "email", when: "2026-09-17T14:00:00Z", customerId: "C2", template: { key: "firm" }, invoiceIds: ["3"] },
  ]);
  assert.equal(letters.assigned, 1);
  assert.equal(letters.printed, 1);
  assert.equal(letters.emailed, 1);
  assert.equal(letters.recent.length, 3);
  const outbound = compactLetterSendsForAsk([
    { when: "2026-09-20T12:00:00Z", customerId: "C1", recipient: "ap@acme.com", status: "mocked", subject: "Reminder", invoiceIds: ["1"] },
    { when: "2026-09-20T13:00:00Z", customerId: "C2", recipient: null, status: "skipped", skipReason: "missing_email" },
    { when: "2026-09-20T14:00:00Z", customerId: "C3", recipient: "bad", status: "bounced", invoiceIds: ["9"] },
  ]);
  assert.equal(outbound.mocked, 1);
  assert.equal(outbound.skipped, 1);
  assert.equal(outbound.bounced, 1);
  assert.equal(outbound.recent[0].recipient, "ap@acme.com");

  const promises = compactPromisesForAsk(
    [
      { customerId: "A", customerName: "Acme", amount: 50, followUpAt: "2026-09-01", status: "broken", broken: true, invoiceIds: ["1"] },
      { customerId: "B", customerName: "Beta", amount: 20, followUpAt: "2026-09-20", status: "open", broken: false },
      { customerId: "C", customerName: "Kept", amount: 10, followUpAt: "2026-09-10", status: "kept", broken: false },
    ],
    [{ customerId: "A", customerName: "Acme", noteType: "call_log", body: "Left voicemail", createdAt: "2026-09-16T09:00:00Z" }]
  );
  assert.equal(promises.brokenCount, 1);
  assert.equal(promises.openCount, 1);
  assert.equal(promises.keptCount, 1);
  assert.equal(promises.topBroken[0].customerId, "A");
  assert.equal(promises.recentNotes[0].body, "Left voicemail");
  assert.equal(promises.openExceptionCount, 0);

  const withExceptions = compactPromisesForAsk(
    [],
    [],
    [
      { customerId: "A", exceptionType: "missing_pod", status: "open", excludeFromAging: true },
      { customerId: "A", exceptionType: "tax", status: "resolved", excludeFromAging: false },
    ]
  );
  assert.equal(withExceptions.openExceptionCount, 1);
  assert.deepEqual(withExceptions.exceptionTypes, ["missing_pod"]);

  const over = compactOverPromiseForAsk({
    source: "collection-promises+open-ar",
    promiseCount: 2,
    summary: { invoiceCount: 1, customerCount: 1, openAmount: 80, promisedAmount: 20, deltaAmount: 60, brokenCount: 1, overPromiseCount: 1 },
    rows: [{ invoiceId: "INV1", customerId: "A", customerName: "Acme", openAmount: 80, promisedAmount: 20, delta: 60, reason: "broken", broken: true, bucket: "60-90" }],
  });
  assert.equal(over.top[0].invoiceId, "INV1");
  assert.equal(over.summary.deltaAmount, 60);

  const head = compactLetterheadForAsk({ senderName: "Y&B", logoUrl: "https://x/logo.png", updatedAt: "2026-09-17" }, [
    { id: "friendly", name: "Friendly", key: "friendly", active: true },
  ]);
  assert.equal(head.hasLogo, true);
  assert.equal(head.letterTypes[0].id, "friendly");
  assert.equal(Object.prototype.hasOwnProperty.call(head.letterTypes[0], "body"), false);

  const cal = compactCalendarForAsk(
    [
      { taskId: "cust:A", followUpAt: "2026-09-10", customerName: "Acme", source: "promise" },
      { taskId: "cust:B", followUpAt: "2026-09-17", customerName: "Beta", source: "task" },
      { taskId: "cust:C", followUpAt: "2026-09-20", customerName: "Soon", source: "task" },
    ],
    "2026-09-17"
  );
  assert.equal(cal.overdueCount, 1);
  assert.equal(cal.todayCount, 1);
  assert.equal(cal.upcomingCount, 1);
  assert.equal(cal.dueToday[0].customerId, "B");
});
