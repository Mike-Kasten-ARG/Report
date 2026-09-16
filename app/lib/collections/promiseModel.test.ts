import test from "node:test";
import assert from "node:assert/strict";
import { FOLLOW_UP_AT_FIELD } from "./followUp";
import {
  displayPromiseStatus,
  invoiceIdsFromDb,
  isPromiseBroken,
  parseFollowUpAt,
  parseInvoiceIds,
  parsePromiseStatus,
  pauseChaseFromPromises,
  promiseTaskId,
  requireFollowUpAt,
  shouldWriteBrokenFollowUp,
  toPromiseCalendarItem,
} from "./promiseModel";

test("followUpAt is the shared ISO date field name", function () {
  assert.equal(FOLLOW_UP_AT_FIELD, "followUpAt");
});

test("parseFollowUpAt accepts ISO date and datetime, rejects junk", function () {
  assert.equal(parseFollowUpAt("2026-09-20"), "2026-09-20");
  assert.equal(parseFollowUpAt("2026-09-20T15:04:05.000Z"), "2026-09-20");
  assert.equal(parseFollowUpAt(" 2026-09-20 "), "2026-09-20");
  assert.equal(parseFollowUpAt(""), null);
  assert.equal(parseFollowUpAt("09/20/2026"), null);
  assert.equal(parseFollowUpAt("not-a-date"), null);
  assert.throws(function () {
    requireFollowUpAt("");
  }, /followUpAt is required/);
});

test("open promises past followUpAt are broken; kept is not", function () {
  assert.equal(isPromiseBroken("open", "2026-09-01", "2026-09-16"), true);
  assert.equal(isPromiseBroken("open", "2026-09-16", "2026-09-16"), false);
  assert.equal(isPromiseBroken("open", "2026-09-20", "2026-09-16"), false);
  assert.equal(isPromiseBroken("kept", "2026-09-01", "2026-09-16"), false);
  assert.equal(isPromiseBroken("cancelled", "2026-09-01", "2026-09-16"), false);
  assert.equal(isPromiseBroken("broken", "2026-09-20", "2026-09-16"), true);
  assert.equal(displayPromiseStatus("open", "2026-09-01", "2026-09-16"), "broken");
  assert.equal(displayPromiseStatus("open", "2026-09-20", "2026-09-16"), "open");
  assert.equal(parsePromiseStatus("KEPT"), "kept");
  assert.equal(parsePromiseStatus("nope"), "open");
});

test("calendar items expose followUpAt for Task List, not a renamed due field", function () {
  const item = toPromiseCalendarItem({
    id: "p1",
    customerId: "C1",
    customerName: "Acme",
    invoiceNum: "INV-9",
    amount: 1250.5,
    followUpAt: "2026-09-20T00:00:00.000Z",
    status: "open",
  });
  assert.equal(item.kind, "promise");
  assert.equal(item.followUpAt, "2026-09-20");
  assert.equal(item.broken, false);
  assert.equal(item.pauseChase, true);
  assert.equal(item.invoiceIds[0], "INV-9");
  assert.equal("dueDate" in item, false);
  assert.equal("promiseDate" in item, false);
  const keys = Object.keys(item);
  assert.equal(keys.indexOf("followUpAt") >= 0, true);
});

test("broken PTP maps to Coder 4 aging taskId cust:<customerId>", function () {
  assert.equal(promiseTaskId("C1"), "cust:C1");
  assert.deepEqual(parseInvoiceIds(["A", "B"], "A"), ["A", "B"]);
  assert.deepEqual(parseInvoiceIds("INV-1"), ["INV-1"]);
  assert.deepEqual(invoiceIdsFromDb('["INV-1","INV-2"]', "INV-1"), ["INV-1", "INV-2"]);
  assert.deepEqual(invoiceIdsFromDb(["X"], "Y"), ["X", "Y"]);
});

test("pauseChase is true only while an open PTP exists; broken follow-up writes once", function () {
  assert.equal(
    pauseChaseFromPromises([{ status: "open", followUpAt: "2026-09-20" }], "2026-09-16"),
    true
  );
  assert.equal(
    pauseChaseFromPromises([{ status: "open", followUpAt: "2026-09-01" }], "2026-09-16"),
    false
  );
  assert.equal(
    pauseChaseFromPromises([{ status: "kept", followUpAt: "2026-09-20" }], "2026-09-16"),
    false
  );
  assert.equal(shouldWriteBrokenFollowUp("open", "broken"), true);
  assert.equal(shouldWriteBrokenFollowUp("broken", "broken"), false);
  assert.equal(shouldWriteBrokenFollowUp("open", "kept"), false);
});
