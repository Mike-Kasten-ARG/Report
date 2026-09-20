import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { mapLetterSendRow, parseLetterSendQuery } from "./letterSendModel";

test("parseLetterSendQuery accepts customer, status, and dates", function () {
  const filters = parseLetterSendQuery({
    customerId: "C123",
    invoiceId: "INV-9",
    letterTypeId: "Past due",
    status: "bounced",
    from: "2026-09-01",
    limit: "20",
  });
  assert.equal(filters.customerId, "C123");
  assert.equal(filters.invoiceId, "INV-9");
  assert.equal(filters.letterTypeId, "past-due");
  assert.equal(filters.status, "bounced");
  assert.equal(filters.from, "2026-09-01");
  assert.equal(filters.limit, 20);
});

test("mapLetterSendRow keeps recipient, status, and message", function () {
  const event = mapLetterSendRow({
    id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    letter_type_id: "reminder",
    customer_id: "C1",
    customer_name: "Acme",
    invoice_ids: ["INV-1"],
    invoice_fingerprint: "inv-1",
    recipient_email: "ap@acme.com",
    email_status: "found",
    email_source: "override",
    subject: "Reminder — Acme",
    filename: "collections-reminder-C1-2026-09-20.pdf",
    message_text: "This email is for Acme only.",
    send_mode: "mock",
    status: "mocked",
    skip_reason: null,
    error: null,
    provider: "mock",
    provider_message_id: "mock_aaa",
    duplicate_of: null,
    created_by: "mike",
    created_by_user_id: "u-1",
    created_at: "2026-09-20T03:00:00.000Z",
  });
  assert.equal(event.recipient, "ap@acme.com");
  assert.equal(event.status, "mocked");
  assert.equal(event.subject, "Reminder — Acme");
  assert.match(event.messageText || "", /Acme only/);
  assert.deepEqual(event.invoiceIds, ["INV-1"]);
  assert.equal(event.template.key, "reminder");
});

test("send ledger SQL is an app table and never alters nte_*", function () {
  const sql = readFileSync(join(process.cwd(), "app/lib/collections/letter-sends.sql"), "utf8");
  const owner = readFileSync(join(process.cwd(), "app/lib/collections/owner-setup.sql"), "utf8");
  const ledger = readFileSync(join(process.cwd(), "app/lib/collections/letterSendLedger.ts"), "utf8");
  const model = readFileSync(join(process.cwd(), "app/lib/collections/letterSendModel.ts"), "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.collection_letter_sends/);
  assert.match(sql, /invoice_fingerprint/);
  assert.match(sql, /recipient_email/);
  assert.match(sql, /status text NOT NULL/);
  assert.doesNotMatch(sql, /ALTER TABLE public\.nte_/i);
  assert.match(owner, /collection_letter_sends/);
  assert.match(owner, /GRANT SELECT, INSERT, UPDATE ON public\.collection_letter_sends/);
  assert.match(ledger, /collectionsTablesReadable/);
  assert.doesNotMatch(ledger, /ALTER TABLE public\.nte_/i);
  assert.doesNotMatch(model, /CREATE TABLE/i);
  assert.doesNotMatch(model, /from "\.\.\/db"/);
});
