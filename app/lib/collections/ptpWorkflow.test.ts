import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { brokenPtpRows, COLLECTIONS_PTP_API, COLLECTIONS_PTP_SUMMARY_API } from "./ptpContract";
import { isPromiseBroken, parsePromiseStatus } from "./promiseModel";
import type { CollectionPromise } from "./types";
import {
  applyPartialPayment,
  capabilitiesNote,
  shouldCachePromiseWorkflowCaps,
  emptyPromiseWorkflowCaps,
  mergePromiseWorkflowCaps,
  PROMISED_AT_FIELD,
  promiseDueDate,
  promiseHistoryBody,
  promiseStatusLabel,
  remainingPromiseAmount,
  requirePromisedAt,
  resolvePromiseDates,
} from "./ptpWorkflow";

const here = dirname(fileURLToPath(import.meta.url));

test("promisedAt and followUpAt are separate required dates", function () {
  assert.equal(PROMISED_AT_FIELD, "promisedAt");
  const both = resolvePromiseDates({ promisedAt: "2026-09-22", followUpAt: "2026-09-25" });
  assert.equal(both.promisedAt, "2026-09-22");
  assert.equal(both.followUpAt, "2026-09-25");
  const onlyPromised = resolvePromiseDates({ promisedAt: "2026-09-22" });
  assert.equal(onlyPromised.promisedAt, "2026-09-22");
  assert.equal(onlyPromised.followUpAt, "2026-09-22");
  const onlyFollow = resolvePromiseDates({ followUpAt: "2026-09-25" });
  assert.equal(onlyFollow.promisedAt, "2026-09-25");
  assert.equal(onlyFollow.followUpAt, "2026-09-25");
  assert.throws(function () {
    resolvePromiseDates({});
  }, /promisedAt and followUpAt are required/);
  assert.throws(function () {
    requirePromisedAt("");
  }, /promisedAt is required/);
});

test("pending is the waiting state; broken uses promised date when present", function () {
  assert.equal(parsePromiseStatus("pending"), "open");
  assert.equal(parsePromiseStatus("waiting"), "open");
  assert.equal(promiseStatusLabel("open"), "Pending");
  assert.equal(promiseStatusLabel("open", true), "Broken");
  assert.equal(promiseStatusLabel("kept"), "Kept");
  assert.equal(promiseStatusLabel("cancelled"), "Cancelled");
  assert.equal(promiseDueDate("2026-09-22", "2026-09-25"), "2026-09-22");
  assert.equal(promiseDueDate(null, "2026-09-25"), "2026-09-25");
  assert.equal(isPromiseBroken("open", "2026-09-25", "2026-09-20", "2026-09-18"), true);
  assert.equal(isPromiseBroken("open", "2026-09-10", "2026-09-20", "2026-09-22"), false);
});

test("partial payment updates remaining and keeps when the balance is gone", function () {
  const first = applyPartialPayment({ amount: 200, paidAmount: 0, payment: 50, status: "open" });
  assert.equal(first.paidAmount, 50);
  assert.equal(first.remainingAmount, 150);
  assert.equal(first.status, "open");
  assert.equal(first.fullyKept, false);
  const done = applyPartialPayment({ amount: 200, paidAmount: 150, payment: 50, status: "open" });
  assert.equal(done.paidAmount, 200);
  assert.equal(done.remainingAmount, 0);
  assert.equal(done.status, "kept");
  assert.equal(done.fullyKept, true);
  assert.equal(remainingPromiseAmount(80, 90), 0);
  assert.throws(function () {
    applyPartialPayment({ amount: 100, payment: 0, status: "open" });
  }, /greater than 0/);
  assert.throws(function () {
    applyPartialPayment({ amount: 100, payment: 10, status: "cancelled" });
  }, /cancelled/);
});

test("history bodies cover create, partial, and status changes", function () {
  assert.match(
    promiseHistoryBody("created", { amount: 125, promisedAt: "2026-09-22", followUpAt: "2026-09-25" }),
    /PTP created: \$125\.00 promised 2026-09-22\. Next follow-up 2026-09-25\./
  );
  assert.match(
    promiseHistoryBody("partial", { amount: 200, payment: 50, paidAmount: 50, remainingAmount: 150 }),
    /Partial payment \$50\.00 recorded\. Paid \$50\.00 of \$200\.00\. Remaining \$150\.00\./
  );
  assert.match(promiseHistoryBody("status", { amount: 200, status: "broken", remainingAmount: 200 }), /PTP marked Broken/);
});

test("missing optional columns degrade instead of failing the workflow", function () {
  assert.equal(capabilitiesNote({ promisedAt: true, paidAmount: true }), null);
  const note = capabilitiesNote(emptyPromiseWorkflowCaps());
  assert.match(String(note), /owner-setup\.sql/);
  assert.match(String(note), /still saves/);
  assert.deepEqual(mergePromiseWorkflowCaps({ promisedAt: true }), { promisedAt: true, paidAmount: false });
  assert.equal(shouldCachePromiseWorkflowCaps({ promisedAt: true, paidAmount: true }), true);
  assert.equal(shouldCachePromiseWorkflowCaps(emptyPromiseWorkflowCaps()), false);
  assert.equal(shouldCachePromiseWorkflowCaps({ promisedAt: true, paidAmount: false }), false);
});

test("Coder 5 can consume broken PTP rows and summary path without a second store", function () {
  assert.equal(COLLECTIONS_PTP_API, "/api/collections/promises");
  assert.equal(COLLECTIONS_PTP_SUMMARY_API, "/api/collections/promises/summary");
  const rows = brokenPtpRows([
    {
      id: "p1",
      tenantId: "t",
      customerId: "C1",
      customerName: "Acme",
      invoiceNum: "INV-1",
      invoiceIds: ["INV-1"],
      amount: 100,
      promisedAt: "2026-09-18",
      followUpAt: "2026-09-20",
      paidAmount: 25,
      remainingAmount: 75,
      status: "broken",
      broken: true,
      pauseChase: false,
      createdBy: "pat",
      createdAt: "2026-09-10T00:00:00.000Z",
      updatedAt: "2026-09-18T00:00:00.000Z",
    },
    {
      id: "p2",
      tenantId: "t",
      customerId: "C1",
      customerName: "Acme",
      invoiceNum: null,
      invoiceIds: [],
      amount: 40,
      promisedAt: "2026-09-22",
      followUpAt: "2026-09-25",
      paidAmount: 0,
      remainingAmount: 40,
      status: "open",
      broken: false,
      pauseChase: true,
      createdBy: "pat",
      createdAt: "2026-09-10T00:00:00.000Z",
      updatedAt: "2026-09-10T00:00:00.000Z",
    },
  ] as CollectionPromise[]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, "p1");
  assert.equal(rows[0].remainingAmount, 75);
  assert.equal(rows[0].broken, true);
});

test("owner SQL and store probe optional PTP columns without runtime ALTER", function () {
  const sql = readFileSync(join(here, "promises.sql"), "utf8");
  const owner = readFileSync(join(here, "owner-setup.sql"), "utf8");
  const store = readFileSync(join(here, "store.ts"), "utf8");
  const panel = readFileSync(join(here, "../../components/collections/PromiseNotesPanel.tsx"), "utf8");
  assert.match(sql, /promised_at\s+date/);
  assert.match(sql, /paid_amount\s+numeric NOT NULL DEFAULT 0/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS promised_at/);
  assert.match(owner, /ADD COLUMN IF NOT EXISTS paid_amount/);
  assert.match(store, /SELECT promised_at FROM public\.collection_promises LIMIT 0/);
  assert.match(store, /SELECT paid_amount FROM public\.collection_promises LIMIT 0/);
  assert.match(store, /isCollectionsMissingColumn/);
  assert.match(store, /shouldCachePromiseWorkflowCaps/);
  assert.equal(store.indexOf("ADD COLUMN IF NOT EXISTS"), -1);
  assert.match(panel, /Promised date/);
  assert.match(panel, /Next follow-up date/);
  assert.match(panel, /Record partial/);
  assert.match(panel, /Cancel/);
});
