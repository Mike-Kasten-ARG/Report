import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { resolveCustomerEmail } from "./customerEmailXref";
import {
  LIVE_COLLECTIONS_BULK_SEND_ENABLED,
  assertLiveBulkSendBlocked,
  classifyTypedEmail,
  decideLetterSendDisposition,
  dispatchMockLetterSend,
  invoiceFingerprint,
  letterSendSkipLabel,
  resolveLetterSendMode,
} from "./letterSendSafeguards";

test("live bulk send stays hard-off and env live is ignored", function () {
  assert.equal(LIVE_COLLECTIONS_BULK_SEND_ENABLED, false);
  assert.doesNotThrow(function () {
    assertLiveBulkSendBlocked();
  });
  assert.equal(resolveLetterSendMode({ COLLECTIONS_LETTER_SEND_MODE: "live" }), "mock");
  assert.equal(resolveLetterSendMode({ COLLECTIONS_LETTER_SEND_MODE: "resend" }), "mock");
  assert.equal(resolveLetterSendMode({ COLLECTIONS_LETTER_SEND_MODE: "dry_run" }), "dry_run");
  assert.equal(resolveLetterSendMode({}), "mock");
});

test("invoice fingerprint is one email per customer pack", function () {
  assert.equal(invoiceFingerprint(["INV-2", "inv-1", "INV-1", ""]), "inv-1|inv-2");
  assert.equal(invoiceFingerprint(["A"]), invoiceFingerprint(["A", "A"]));
});

test("invalid typed emails block; missing emails skip; ready emails would send", function () {
  assert.deepEqual(classifyTypedEmail("not-an-email"), { raw: "not-an-email", email: null, invalid: true });
  assert.deepEqual(classifyTypedEmail("AP@Acme.com"), { raw: "AP@Acme.com", email: "ap@acme.com", invalid: false });
  const found = resolveCustomerEmail({
    customerId: "C1",
    xref: { loaded: true, emails: { C1: "ap@acme.com" } },
  });
  assert.equal(
    decideLetterSendDisposition({
      customerId: "C1",
      invoiceIds: ["INV-1"],
      resolution: found,
    }).disposition,
    "would_send"
  );
  const missing = resolveCustomerEmail({
    customerId: "C1",
    xref: { loaded: true, emails: { C1: null } },
  });
  assert.equal(
    decideLetterSendDisposition({
      customerId: "C1",
      invoiceIds: ["INV-1"],
      resolution: missing,
    }).skipReason,
    "missing_email"
  );
  const invalid = resolveCustomerEmail({
    customerId: "C1",
    xref: { loaded: false, emails: {} },
    invalidOverride: "nope",
  });
  assert.equal(invalid.status, "invalid");
  assert.equal(
    decideLetterSendDisposition({
      customerId: "C1",
      invoiceIds: ["INV-1"],
      resolution: invalid,
    }).disposition,
    "block"
  );
});

test("duplicate send protection skips the same customer + invoices", function () {
  const found = resolveCustomerEmail({
    customerId: "C1",
    overrideEmail: "ap@acme.com",
  });
  const decision = decideLetterSendDisposition({
    customerId: "C1",
    invoiceIds: ["INV-1"],
    resolution: found,
    duplicate: { id: "send-1", when: "2026-09-20T00:00:00Z", recipient: "ap@acme.com", status: "mocked" },
  });
  assert.equal(decision.disposition, "skip");
  assert.equal(decision.skipReason, "already_sent");
  assert.equal(decision.duplicateOf, "send-1");
  assert.match(letterSendSkipLabel("already_sent"), /Already recorded/);
});

test("mock provider never opens a live mailer", function () {
  const dry = dispatchMockLetterSend({ mode: "dry_run", sendId: "abc", to: "ap@acme.com" });
  assert.equal(dry.status, "dry_run");
  assert.equal(dry.provider, "none");
  const mocked = dispatchMockLetterSend({ mode: "mock", sendId: "abc", to: "ap@acme.com" });
  assert.equal(mocked.status, "mocked");
  assert.equal(mocked.provider, "mock");
  assert.match(mocked.providerMessageId || "", /^mock_/);
  assert.throws(function () {
    dispatchMockLetterSend({ mode: "mock", sendId: "abc", to: "not-an-email" });
  }, /valid email/);

  const mail = readFileSync(join(process.cwd(), "app/lib/collections/letterBlastMail.ts"), "utf8");
  const provider = readFileSync(join(process.cwd(), "app/lib/collections/letterSendSafeguards.ts"), "utf8");
  assert.doesNotMatch(mail, /sendBriefEmail/);
  assert.doesNotMatch(provider, /sendBriefEmail|api\.resend\.com/);
  assert.match(mail, /dispatchMockLetterSend/);
  assert.match(mail, /LIVE_COLLECTIONS_BULK_SEND_ENABLED/);
  assert.doesNotMatch(mail, /CREATE TABLE/i);
});
