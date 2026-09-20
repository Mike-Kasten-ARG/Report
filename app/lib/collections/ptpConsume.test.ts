import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { COLLECTIONS_PTP_API, COLLECTIONS_PTP_SUMMARY_API } from "./ptpContract";
import {
  consumePtpRow,
  parseBrokenPromisesPayload,
  parsePtpHistoryPayload,
  parsePtpSummaryPayload,
  ptpRemaining,
} from "./ptpConsume";

const here = dirname(fileURLToPath(import.meta.url));

test("PTP consume contract matches Coder 3 published paths", function () {
  const contract = readFileSync(join(here, "ptpContract.ts"), "utf8");
  assert.equal(COLLECTIONS_PTP_API, "/api/collections/promises");
  assert.equal(COLLECTIONS_PTP_SUMMARY_API, "/api/collections/promises/summary");
  assert.match(contract, /from "\.\/types"/);
  assert.match(contract, /remainingAmount/);
  assert.doesNotMatch(contract, /Soft-stack/);
});

test("summary parser reads broken/open/pauseChase and remaining $", function () {
  const parsed = parsePtpSummaryPayload({
    customers: [
      {
        customerId: "C1",
        customerName: "Acme",
        brokenPromiseCount: 2,
        openPromiseCount: 1,
        pauseChase: true,
        remainingAmount: 80,
        brokenRemainingAmount: 40,
      },
    ],
    byCustomerId: {
      C1: {
        brokenPromiseCount: 2,
        openPromiseCount: 1,
        pauseChase: true,
        remainingAmount: 80,
        brokenRemainingAmount: 40,
      },
    },
  });
  assert.equal(parsed.byCustomerId.C1.brokenPromiseCount, 2);
  assert.equal(parsed.byCustomerId.C1.openPromiseCount, 1);
  assert.equal(parsed.byCustomerId.C1.pauseChase, true);
  assert.equal(parsed.byCustomerId.C1.remainingAmount, 80);
  assert.equal(parsed.byCustomerId.C1.brokenRemainingAmount, 40);
});

test("brokenPromises[] is preferred over counting promise rows", function () {
  const fromFlag = parseBrokenPromisesPayload({
    brokenPromises: [
      consumePtpRow({
        id: "p1",
        customerId: "C1",
        customerName: "Acme",
        amount: 100,
        remainingAmount: 75,
        followUpAt: "2026-09-01",
        status: "broken",
        broken: true,
      }),
    ],
    promises: [
      { id: "p2", customerId: "C1", amount: 40, followUpAt: "2026-09-22", status: "open", broken: false },
    ],
  });
  assert.equal(fromFlag.length, 1);
  assert.equal(fromFlag[0].remainingAmount, 75);
  const fromRows = parseBrokenPromisesPayload({
    promises: [
      { id: "p1", customerId: "C1", amount: 20, followUpAt: "2026-09-01", status: "broken", broken: true },
      { id: "p2", customerId: "C1", amount: 40, followUpAt: "2026-09-22", status: "open", broken: false },
    ],
  });
  assert.equal(fromRows.length, 1);
  assert.equal(fromRows.filter(function (row) { return row.broken; }).length, 1);
});

test("customer history[] is promise notes, not a second PTP store", function () {
  const history = parsePtpHistoryPayload({
    history: [
      {
        id: "n1",
        customerId: "C1",
        promiseId: null,
        noteType: "promise_note",
        body: "PTP marked Broken. Remaining $75.00.",
        createdAt: "2026-09-18T00:00:00.000Z",
        createdBy: "pat",
      },
    ],
  });
  assert.equal(history.length, 1);
  assert.match(history[0].body, /Broken/);
  assert.equal(ptpRemaining({ remainingAmount: 75, amount: 100 }), 75);
  assert.equal(ptpRemaining({ amount: 100 }), 100);
});

test("collector ownership does not write collection_promises", function () {
  const consume = readFileSync(join(here, "ptpConsume.ts"), "utf8");
  const ptpLoad = readFileSync(join(here, "ptpLoad.ts"), "utf8");
  const desk = readFileSync(join(here, "loadCollectors.ts"), "utf8");
  const assign = readFileSync(join(here, "assignmentStore.ts"), "utf8");
  assert.equal(consume.indexOf("./store"), -1);
  assert.equal(consume.indexOf("createPromise("), -1);
  assert.equal(consume.indexOf("updatePromise("), -1);
  assert.match(ptpLoad, /listPromises/);
  assert.match(ptpLoad, /loadPromiseSummaries/);
  assert.equal(ptpLoad.indexOf("createPromise("), -1);
  assert.equal(ptpLoad.indexOf("updatePromise("), -1);
  assert.equal(desk.indexOf("createPromise("), -1);
  assert.equal(desk.indexOf("updatePromise("), -1);
  assert.equal(assign.indexOf("collection_promises"), -1);
});
