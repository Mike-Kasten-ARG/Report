import assert from "node:assert/strict";
import { test } from "node:test";
import { createMemoryArStore } from "../mcubedAr/testHarness";
import { createHarnessStore } from "./store";
import {
  AR_EMAIL_PUBLIC_ERROR,
  HELD_CPO_LABEL,
  INVOICE_NOT_OPEN_EMAIL,
  publicArEmailError,
  serializeArEmail,
  STUCK_SEND_ERROR,
} from "./types";

const RAW =
  'Resend error: invalid API key relation "zz_sentinel_c" does not exist SELECT customerId amount required';

function rawLog(error: string | null) {
  return {
    id: "e1",
    invoice_id: "i1",
    to_email: "mike@nipseytech.com",
    idempotency_key: "i1",
    status: "failed" as const,
    resend_id: null,
    error: error,
    attempts: 1,
    sent_at: null,
    delivery_status: null,
    delivery_checked_at: null,
  };
}

test("publicArEmailError allowlists known copy and curates provider/SQL text", function () {
  assert.equal(publicArEmailError(null), null);
  assert.equal(publicArEmailError(""), null);
  assert.equal(publicArEmailError(HELD_CPO_LABEL), HELD_CPO_LABEL);
  assert.equal(publicArEmailError(INVOICE_NOT_OPEN_EMAIL), INVOICE_NOT_OPEN_EMAIL);
  assert.equal(publicArEmailError(STUCK_SEND_ERROR), STUCK_SEND_ERROR);
  assert.equal(publicArEmailError(RAW), AR_EMAIL_PUBLIC_ERROR);
  assert.equal(String(publicArEmailError(RAW)).indexOf("zz_sentinel_c") < 0, true);
  assert.equal(String(publicArEmailError(RAW)).indexOf("Resend") < 0, true);
});

test("serializeArEmail curates stored provider/SQL text on read", function () {
  const serialized = serializeArEmail(rawLog(RAW));
  assert.equal(serialized && serialized.error, AR_EMAIL_PUBLIC_ERROR);
  assert.equal(JSON.stringify(serialized).indexOf("zz_sentinel_c") < 0, true);
  assert.equal(JSON.stringify(serialized).indexOf("invalid API key") < 0, true);
  assert.equal(serializeArEmail(rawLog(HELD_CPO_LABEL))!.error, HELD_CPO_LABEL);
});

test("mapEmail via the store curates raw error text on read", async function () {
  const store = createHarnessStore(createMemoryArStore());
  const saved = await store.saveEmailLog(rawLog(RAW));
  assert.equal(saved.error, AR_EMAIL_PUBLIC_ERROR);
  const found = await store.findEmailById("e1");
  assert.equal(found && found.error, AR_EMAIL_PUBLIC_ERROR);
  assert.equal(JSON.stringify(found).indexOf("zz_sentinel_c") < 0, true);
});
