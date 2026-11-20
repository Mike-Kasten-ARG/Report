import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  invoiceFingerprint,
  letterSendSkipLabel,
  letterSendStatusLabel,
} from "./letterSendSafeguards";

test("invoice fingerprint is a stable sorted unique id list", function () {
  assert.equal(invoiceFingerprint(["INV-2", "inv-1", "INV-1", ""]), "inv-1|inv-2");
  assert.equal(invoiceFingerprint(["A"]), invoiceFingerprint(["A", "A"]));
});

test("send history labels cover recorded ledger statuses", function () {
  assert.equal(letterSendStatusLabel("mocked"), "Mocked");
  assert.equal(letterSendStatusLabel("dry_run"), "Dry-run");
  assert.equal(letterSendStatusLabel("bounced"), "Bounced");
  assert.equal(letterSendStatusLabel("blast"), "Emailed");
  assert.equal(letterSendStatusLabel("BLAST"), "Emailed");
  assert.equal(letterSendStatusLabel("blast-email"), "Emailed");
  assert.equal(letterSendStatusLabel("emailed"), "Emailed");
  assert.notEqual(letterSendStatusLabel("blast"), "blast");
  assert.match(letterSendSkipLabel("already_sent"), /Already recorded/);
  assert.match(letterSendSkipLabel("live_send_blocked"), /blocked/i);
});

test("letter send module does not call a live mailer", function () {
  const provider = readFileSync(join(process.cwd(), "app/lib/collections/letterSendSafeguards.ts"), "utf8");
  assert.doesNotMatch(provider, /sendBriefEmail|api\.resend\.com|LIVE_COLLECTIONS_BULK_SEND_ENABLED|COLLECTIONS_LETTER_SEND_MODE|sends\/bounce/);
});
