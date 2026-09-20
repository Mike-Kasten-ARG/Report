import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { COLLECTIONS_EXCEPTIONS_SUMMARY_API } from "./exceptionContract";
import { parseExceptionSummaryPayload } from "./exceptionConsume";

const here = dirname(fileURLToPath(import.meta.url));

test("exceptions consume matches published #329 summary path", function () {
  assert.equal(COLLECTIONS_EXCEPTIONS_SUMMARY_API, "/api/collections/exceptions/summary");
});

test("summary parser reads customers, byCustomerId, openExceptions[], and counts", function () {
  const parsed = parseExceptionSummaryPayload({
    customers: [
      {
        customerId: "C1",
        customerName: "Acme",
        openExceptionCount: 2,
        inReviewCount: 1,
        resolvedCount: 0,
        cancelledCount: 0,
        excludeFromAging: true,
        excludeFromChase: true,
        types: ["short_pay"],
      },
    ],
    byCustomerId: {
      C1: { openExceptionCount: 2, excludeFromAging: true },
    },
    openExceptions: [
      {
        id: "e1",
        customerId: "C1",
        customerName: "Acme",
        exceptionType: "short_pay",
        status: "open",
        amount: 40,
        excludeFromAging: true,
      },
    ],
    counts: { open: 2, inReview: 1, resolved: 0, cancelled: 0, total: 3 },
  });
  assert.equal(parsed.byCustomerId.C1.openExceptionCount, 2);
  assert.equal(parsed.byCustomerId.C1.excludeFromAging, true);
  assert.equal(parsed.openExceptions.length, 1);
  assert.equal(parsed.openExceptions[0].amount, 40);
  assert.equal(parsed.counts.open, 2);
  assert.equal(parsed.counts.inReview, 1);
});

test("collector ownership does not write collection_exceptions", function () {
  const consume = readFileSync(join(here, "exceptionConsume.ts"), "utf8");
  const load = readFileSync(join(here, "exceptionLoad.ts"), "utf8");
  const desk = readFileSync(join(here, "loadCollectors.ts"), "utf8");
  const assign = readFileSync(join(here, "assignmentStore.ts"), "utf8");
  assert.equal(consume.indexOf("./exceptionStore"), -1);
  assert.equal(consume.indexOf("createException("), -1);
  assert.equal(consume.indexOf("updateException("), -1);
  assert.match(load, /loadExceptionSummaries/);
  assert.equal(load.indexOf("createException("), -1);
  assert.equal(load.indexOf("updateException("), -1);
  assert.equal(desk.indexOf("createException("), -1);
  assert.equal(desk.indexOf("updateException("), -1);
  assert.equal(assign.indexOf("collection_exceptions"), -1);
});
