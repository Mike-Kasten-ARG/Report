import test from "node:test";
import assert from "node:assert/strict";
import {
  AR_HELD_AUTOSEND_OFF,
  AR_HELD_FALLBACK,
  AR_HELD_LABEL,
  AR_HELD_NOT_OPEN,
  AR_HELD_OFF_LIST,
  arHeldTitle,
  arOffListSendCopy,
  arSentDeliveryLabel,
  isArHeldSendResult,
  isArRecipientOffList,
} from "./emailCopy";

test("held tooltip maps API error and sendGate to user-facing copy", function () {
  assert.equal(
    arHeldTitle({
      error: "Held: needs CPO approval",
      sendGate: "held",
      invoiceStatus: "open",
      emailStatus: "held",
    }),
    AR_HELD_OFF_LIST
  );
  assert.equal(
    arHeldTitle({
      error: "Held: needs CPO approval",
      sendGate: "allowed",
      invoiceStatus: "open",
      emailStatus: "held",
    }),
    AR_HELD_AUTOSEND_OFF
  );
  assert.equal(
    arHeldTitle({
      error: "Invoice is not open",
      sendGate: "allowed",
      invoiceStatus: "paid",
      emailStatus: "held",
    }),
    AR_HELD_NOT_OPEN
  );
  assert.equal(
    arHeldTitle({
      error: "Invoice is not open",
      sendGate: "held",
      invoiceStatus: "void",
      emailStatus: "held",
    }),
    AR_HELD_NOT_OPEN
  );
  assert.equal(
    arHeldTitle({ error: null, sendGate: "held", invoiceStatus: "open", emailStatus: "held" }),
    AR_HELD_OFF_LIST
  );
  assert.equal(
    arHeldTitle({ error: null, sendGate: "allowed", invoiceStatus: "open", emailStatus: "held" }),
    AR_HELD_AUTOSEND_OFF
  );
  assert.equal(arHeldTitle({ error: "UC7 MOCK forced failure", sendGate: "allowed" }), AR_HELD_FALLBACK);
  assert.doesNotMatch(AR_HELD_OFF_LIST, /CPO/);
  assert.doesNotMatch(AR_HELD_AUTOSEND_OFF, /CPO/);
  assert.doesNotMatch(AR_HELD_NOT_OPEN, /CPO/);
  assert.equal(AR_HELD_LABEL, "Held");
});

test("off-list send copy names the recipient", function () {
  assert.equal(
    arOffListSendCopy("qa-offlist@qa.invalid"),
    "qa-offlist@qa.invalid isn't on the send allowlist, so this will stay Held."
  );
  assert.equal(isArRecipientOffList({ sendGate: "held" }), true);
  assert.equal(isArRecipientOffList({ sendGate: "allowed" }), false);
});

test("a 200 send with email.status held is not a successful send", function () {
  assert.equal(isArHeldSendResult({ status: "held" }), true);
  assert.equal(isArHeldSendResult({ status: "sent" }), false);
  assert.equal(isArHeldSendResult({ status: "failed" }), false);
  assert.equal(isArHeldSendResult(null), false);
});

test("sent rows label deliveryStatus", function () {
  assert.deepEqual(arSentDeliveryLabel("delivered"), { text: "Sent · Delivered", warn: false });
  assert.deepEqual(arSentDeliveryLabel("bounced"), { text: "Sent · Bounced", warn: true });
  assert.equal(arSentDeliveryLabel(null), null);
  assert.equal(arSentDeliveryLabel("sending"), null);
});
