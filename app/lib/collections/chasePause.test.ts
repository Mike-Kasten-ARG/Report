import test from "node:test";
import assert from "node:assert/strict";
import {
  chasePauseScopeKey,
  effectivePauseChase,
  isChasePauseWriteError,
  matchingChasePauseKeys,
  parseChasePauseBody,
  parseChasePauseReason,
  pauseChaseReason,
} from "./chasePause";

test("scope key is customer, invoice, or both", function () {
  assert.equal(chasePauseScopeKey("C1", null), "c:C1");
  assert.equal(chasePauseScopeKey(null, "INV-1"), "i:INV-1");
  assert.equal(chasePauseScopeKey("C1", "INV-1"), "c:C1|i:INV-1");
  assert.equal(chasePauseScopeKey("", ""), null);
});

test("invoice chase inherits a customer-level pause key", function () {
  assert.deepEqual(matchingChasePauseKeys("C1", "INV-1"), ["c:C1|i:INV-1", "c:C1", "i:INV-1"]);
  assert.deepEqual(matchingChasePauseKeys("C1", null), ["c:C1"]);
});

test("effective pause-chase is explicit flag OR open PTP", function () {
  assert.equal(effectivePauseChase({ paused: false, openPtp: false }), false);
  assert.equal(effectivePauseChase({ paused: true, openPtp: false }), true);
  assert.equal(effectivePauseChase({ paused: false, openPtp: true }), true);
  assert.equal(effectivePauseChase({ paused: true, openPtp: true }), true);
  assert.equal(pauseChaseReason({ paused: false, openPtp: true }), "open-ptp");
  assert.equal(pauseChaseReason({ paused: true, openPtp: false, reason: "manual" }), "manual");
  assert.equal(pauseChaseReason({ paused: false, openPtp: false }), null);
});

test("parseChasePauseBody requires a customer or invoice and defaults reason", function () {
  const missing = parseChasePauseBody({ paused: true });
  assert.equal(isChasePauseWriteError(missing), true);
  const ok = parseChasePauseBody({ customerId: "C9", invoiceId: "INV-2", paused: true, reason: "ptp" });
  assert.equal(isChasePauseWriteError(ok), false);
  if (!isChasePauseWriteError(ok)) {
    assert.equal(ok.customerId, "C9");
    assert.equal(ok.invoiceId, "INV-2");
    assert.equal(ok.paused, true);
    assert.equal(ok.reason, "open-ptp");
  }
  const resume = parseChasePauseBody({ customer_id: "C9", paused: false });
  assert.equal(isChasePauseWriteError(resume), false);
  if (!isChasePauseWriteError(resume)) {
    assert.equal(resume.paused, false);
  }
  assert.equal(parseChasePauseReason("promise-to-pay"), "open-ptp");
});
