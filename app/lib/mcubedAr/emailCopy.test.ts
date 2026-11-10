import test from "node:test";
import assert from "node:assert/strict";
import {
  AR_HELD_AUTOSEND_OFF,
  AR_HELD_FALLBACK,
  AR_HELD_LABEL,
  AR_HELD_NOT_OPEN,
  AR_HELD_OFF_LIST,
  arAutoSendAllowlistLabel,
  arHeldTitle,
  arOffListSendCopy,
  arSendModalAfterSend,
  arSentDeliveryLabel,
  isArHeldSendResult,
  isArRecipientOffList,
} from "./emailCopy";
import { DEFAULT_AR_SEND_ALLOWLIST } from "./types";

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

test("held 200 keeps the send modal open with the reason", function () {
  const offList = arSendModalAfterSend(
    { status: "held", error: "Held: needs CPO approval", sendGate: "held" },
    "open"
  );
  assert.equal(offList.stayOpen, true);
  assert.equal(offList.heldMessage, AR_HELD_OFF_LIST);

  const autosendOff = arSendModalAfterSend(
    { status: "held", error: "Held: needs CPO approval", sendGate: "allowed" },
    "open"
  );
  assert.equal(autosendOff.stayOpen, true);
  assert.equal(autosendOff.heldMessage, AR_HELD_AUTOSEND_OFF);

  const notOpen = arSendModalAfterSend(
    { status: "held", error: "Invoice is not open", sendGate: "allowed" },
    "paid"
  );
  assert.equal(notOpen.stayOpen, true);
  assert.equal(notOpen.heldMessage, AR_HELD_NOT_OPEN);

  const sent = arSendModalAfterSend({ status: "sent", sendGate: "allowed", error: null }, "open");
  assert.equal(sent.stayOpen, false);
  assert.equal(sent.heldMessage, "");

  const failed = arSendModalAfterSend({ status: "failed", error: "Request failed" }, "open");
  assert.equal(failed.stayOpen, false);
  assert.equal(failed.heldMessage, "");
});

test("sent rows label deliveryStatus", function () {
  assert.deepEqual(arSentDeliveryLabel("delivered"), { text: "Sent · Delivered", warn: false });
  assert.deepEqual(arSentDeliveryLabel("bounced"), { text: "Sent · Bounced", warn: true });
  assert.equal(arSentDeliveryLabel(null), null);
  assert.equal(arSentDeliveryLabel("sending"), null);
});

test("Auto-send checkbox label uses the send allowlist, not a hardcoded address", function () {
  assert.equal(
    arAutoSendAllowlistLabel([DEFAULT_AR_SEND_ALLOWLIST]),
    "Auto-send (only " + DEFAULT_AR_SEND_ALLOWLIST + " is approved to receive email)"
  );
  assert.equal(
    arAutoSendAllowlistLabel([]),
    "Auto-send (only " + DEFAULT_AR_SEND_ALLOWLIST + " is approved to receive email)"
  );
  assert.equal(
    arAutoSendAllowlistLabel(["qa-one@qa.invalid", "qa-two@qa.invalid"]),
    "Auto-send (only qa-one@qa.invalid, qa-two@qa.invalid are approved to receive email)"
  );
  assert.equal(
    arAutoSendAllowlistLabel(["a@x.com", "b@x.com", "c@x.com", "d@x.com"]),
    "Auto-send (4 addresses are approved to receive email)"
  );
});
