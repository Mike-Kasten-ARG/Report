import test from "node:test";
import assert from "node:assert/strict";
import {
  applyOwnersToTasks,
  assignmentMap,
  brokenPromisesForOwner,
  collectorActivityFromSources,
  collectorKey,
  collectionsCollectorsHref,
  collectionsTaskListHref,
  displayCollectorOwner,
  formatRecoveryPct,
  humanCollectorError,
  isUnassignedOwner,
  ownerMatchesFilter,
  parseAssignBody,
  parseOwnerFilter,
  promiseOutcomesFromRows,
  promiseOutcomesFromSummary,
  publicAssignment,
  recoveryRate,
  summarizeCollectorDesks,
  UNASSIGNED_OWNER_KEY,
  UNASSIGNED_OWNER_LABEL,
} from "./assignment";
import { COLLECTIONS_COLLECTORS_HREF, COLLECTIONS_TASK_LIST_HREF } from "./routes";
import type { CollectionTask } from "./tasks";

function task(partial: Partial<CollectionTask>): CollectionTask {
  return {
    id: "cust:" + (partial.customerKey || "C1"),
    customerKey: "C1",
    customerName: "Acme",
    balance: 1000,
    overdueBalance: 400,
    invoiceCount: 2,
    overdueInvoiceCount: 1,
    agingBucket: "61-90",
    daysPastDue: 70,
    oldestDueDate: "2026-07-01",
    newestInvoiceDate: "2026-08-01",
    salesman: "Pat",
    branch: "DAL",
    status: "open",
    priority: "medium",
    followUpAt: "2026-09-10",
    owner: null,
    source: "ar-aging",
    ...partial,
  };
}

test("collector keys stay human-facing and never treat empty as a person", function () {
  assert.equal(collectorKey("Pat"), "pat");
  assert.equal(collectorKey(""), UNASSIGNED_OWNER_KEY);
  assert.equal(collectorKey("Unassigned"), UNASSIGNED_OWNER_KEY);
  assert.equal(isUnassignedOwner(null), true);
  assert.equal(displayCollectorOwner("Pat"), "Pat");
  assert.equal(displayCollectorOwner(""), UNASSIGNED_OWNER_LABEL);
  assert.equal(parseOwnerFilter("all"), "");
  assert.equal(parseOwnerFilter("Pat"), "pat");
  assert.equal(ownerMatchesFilter("Pat", "pat"), true);
  assert.equal(ownerMatchesFilter(null, "unassigned"), true);
  assert.equal(ownerMatchesFilter("Pat", "unassigned"), false);
});

test("collector and task-list hrefs use owner names, not ids", function () {
  assert.equal(collectionsCollectorsHref(), COLLECTIONS_COLLECTORS_HREF);
  assert.equal(collectionsCollectorsHref({ owner: "Pat" }), "/collections/collectors?owner=pat");
  assert.equal(collectionsTaskListHref({ owner: "Pat" }), COLLECTIONS_TASK_LIST_HREF + "?owner=pat");
  assert.doesNotMatch(collectionsCollectorsHref({ owner: "Pat" }), /[0-9a-f-]{36}/i);
});

test("applyOwnersToTasks stamps the reserved owner field from assignments", function () {
  const stamped = applyOwnersToTasks(
    [task({ customerKey: "C1" }), task({ customerKey: "C2", id: "cust:C2" })],
    { C1: "Pat" }
  );
  assert.equal(stamped[0].owner, "Pat");
  assert.equal(stamped[1].owner, null);
});

test("promise outcomes consume kept / broken / cancelled without inventing writes", function () {
  const counts = promiseOutcomesFromRows(
    [
      { status: "kept", followUpAt: "2026-09-01", amount: 100 },
      { status: "broken", followUpAt: "2026-09-01", amount: 50, remainingAmount: 40 },
      { status: "open", followUpAt: "2026-09-01", amount: 25, broken: true },
      { status: "cancelled", followUpAt: "2026-09-20", amount: 10 },
      { status: "open", followUpAt: "2026-09-30", amount: 80 },
    ],
    "2026-09-20"
  );
  assert.equal(counts.keptCount, 1);
  assert.equal(counts.keptAmount, 100);
  assert.equal(counts.brokenCount, 2);
  assert.equal(counts.brokenAmount, 65);
  assert.equal(counts.cancelledCount, 1);
  assert.equal(counts.openCount, 1);
  assert.equal(counts.openAmount, 80);
  assert.equal(recoveryRate(100, 65), 0.606);
  assert.equal(formatRecoveryPct(0.606), "61%");
  assert.equal(formatRecoveryPct(null), "—");
});

test("collector desks roll balance, overdue follow-ups, broken PTP, and recovery", function () {
  const desks = summarizeCollectorDesks({
    today: "2026-09-20",
    roster: [{ owner: "Pat" }, { owner: "Lee" }],
    tasks: [
      task({ customerKey: "C1", owner: "Pat", balance: 500, overdueBalance: 200, followUpAt: "2026-09-10" }),
      task({
        customerKey: "C2",
        id: "cust:C2",
        owner: "Pat",
        customerName: "Beta",
        balance: 100,
        overdueBalance: 0,
        followUpAt: "2026-09-22",
      }),
      task({ customerKey: "C3", id: "cust:C3", owner: null, balance: 50, overdueBalance: 50, followUpAt: "2026-09-01" }),
    ],
    promises: [
      { customerId: "C1", status: "kept", followUpAt: "2026-09-01", amount: 80 },
      { customerId: "C1", status: "broken", followUpAt: "2026-09-01", amount: 20 },
      { customerId: "C3", status: "broken", followUpAt: "2026-09-01", amount: 40 },
    ],
    exceptionSummaries: [
      { customerId: "C1", openExceptionCount: 2 },
      { customerId: "C3", openExceptionCount: 1 },
    ],
  });
  assert.equal(desks.collectors.length, 2);
  const pat = desks.collectors.find(function (row) {
    return row.ownerKey === "pat";
  });
  assert.ok(pat);
  assert.equal(pat.customers, 2);
  assert.equal(pat.balance, 600);
  assert.equal(pat.overdueFollowUps, 1);
  assert.equal(pat.keptPromiseAmount, 80);
  assert.equal(pat.brokenPromiseAmount, 20);
  assert.equal(pat.recoveryRate, 0.8);
  assert.equal(pat.openExceptions, 2);
  assert.equal(pat.queueHref, "/collections/task-list?owner=pat");
  assert.equal(desks.unassigned.customers, 1);
  assert.equal(desks.unassigned.brokenPromiseAmount, 40);
  assert.equal(desks.unassigned.openExceptions, 1);
  assert.equal(desks.totals.tasks, 3);
  assert.equal(desks.totals.openExceptions, 3);
});

test("broken promise list and activity stay read-only on PTP history", function () {
  const owners = assignmentMap([
    {
      customerKey: "C1",
      customerName: "Acme",
      owner: "Pat",
      assignedBy: "Mike",
      assignedAt: "2026-09-18T00:00:00.000Z",
      reason: null,
    },
  ]);
  const broken = brokenPromisesForOwner(
    [
      { customerId: "C1", customerName: "Acme", status: "broken", followUpAt: "2026-09-01", amount: 20 },
      { customerId: "C2", customerName: "Beta", status: "kept", followUpAt: "2026-09-01", amount: 10 },
    ],
    owners,
    "pat"
  );
  assert.equal(broken.length, 1);
  assert.equal(broken[0].owner, "Pat");
  assert.equal(broken[0].status, "broken");

  const activity = collectorActivityFromSources({
    assignments: [
      {
        customerKey: "C1",
        customerName: "Acme",
        fromOwner: null,
        toOwner: "Pat",
        actor: "Mike",
        assignedAt: "2026-09-19T12:00:00.000Z",
        reason: null,
      },
    ],
    promises: [
      {
        customerId: "C1",
        customerName: "Acme",
        status: "kept",
        followUpAt: "2026-09-01",
        amount: 80,
        updatedAt: "2026-09-18T12:00:00.000Z",
      },
    ],
    ownerByCustomer: owners,
    ownerFilter: "pat",
  });
  assert.ok(
    activity.some(function (row) {
      return row.kind === "assignment" && row.summary.indexOf("Pat") >= 0;
    })
  );
  assert.ok(
    activity.some(function (row) {
      return row.kind === "promise" && /kept/i.test(row.summary);
    })
  );
  assert.ok(
    !JSON.stringify(activity).match(/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i)
  );
});

test("recovery prefers Coder 3 summary remaining $ over raw promise amounts", function () {
  const fromSummary = promiseOutcomesFromSummary(
    [
      {
        customerId: "C1",
        customerName: "Acme",
        brokenPromiseCount: 1,
        openPromiseCount: 1,
        pauseChase: true,
        remainingAmount: 80,
        brokenRemainingAmount: 25,
        latestPromisedAt: "2026-09-18",
        latestFollowUpAt: "2026-09-20",
      },
    ],
    [
      { customerId: "C1", status: "kept", followUpAt: "2026-09-01", amount: 100 },
      { customerId: "C1", status: "broken", followUpAt: "2026-09-01", amount: 50 },
    ],
    "2026-09-20"
  );
  assert.equal(fromSummary.keptAmount, 100);
  assert.equal(fromSummary.brokenAmount, 25);
  assert.equal(fromSummary.openAmount, 80);
  assert.equal(fromSummary.brokenCount, 1);
});

test("assign body and public assignment hide internal ids", function () {
  const parsed = parseAssignBody({ customerKey: "cust:C9", owner: "Pat", customerName: "Acme", reason: "balance" });
  assert.equal(parsed.customerKey, "C9");
  assert.equal(parsed.owner, "Pat");
  assert.equal(parsed.unassign, false);
  assert.equal(parseAssignBody({ customerId: "C9", owner: "unassigned" }).unassign, true);
  const pub = publicAssignment({
    customerKey: "C9",
    customerName: "Acme",
    owner: "Pat",
    assignedBy: "Mike",
    assignedAt: "2026-09-20T00:00:00.000Z",
    reason: null,
  });
  assert.ok(pub);
  assert.equal("id" in pub, false);
  assert.equal(humanCollectorError("TODO(backend): create public.collection_assignments"), "Collector assignment is not available yet.");
  assert.equal(humanCollectorError("Customer is required"), "Customer is required");
});
