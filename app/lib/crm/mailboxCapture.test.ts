import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import {
  mailboxCaptureTargets,
  mailboxSourceMarker,
  mailboxItemHasSource,
  matchMailboxParticipants,
  normalizeMailboxEmail,
  parseMailboxKind,
  parseMailboxProvider,
} from "./mailboxModel";

test("mailbox match attaches one open opp on a known contact email", function () {
  const match = matchMailboxParticipants(
    ["Buyer@Acme.test", "mailto:rep@askmike.tools"],
    [{ id: "c1", email: "buyer@acme.test", name: "Ada Buyer", nteCustomerId: "YB-1001" }],
    [
      { id: "o1", name: "Q3 pipe", nteCustomerId: "YB-1001", stage: "Quote", open: true },
      { id: "o2", name: "Won last year", nteCustomerId: "YB-1001", stage: "Won", open: false },
    ]
  );
  assert.deepEqual(match.emails, ["buyer@acme.test", "rep@askmike.tools"]);
  assert.deepEqual(match.contactIds, ["c1"]);
  assert.deepEqual(match.accountIds, ["YB-1001"]);
  assert.deepEqual(match.opportunityIds, ["o1"]);
  assert.deepEqual(match.unmatched, ["rep@askmike.tools"]);
  const targets = mailboxCaptureTargets(match);
  assert.equal(targets.length, 1);
  assert.equal(targets[0].entityType, "opportunity");
  assert.equal(targets[0].entityId, "o1");
  assert.equal(targets[0].nteCustomerId, "YB-1001");
});

test("mailbox match stays on the account when two open opps exist", function () {
  const match = matchMailboxParticipants(
    ["ap@acme.test"],
    [{ id: "c2", email: "ap@acme.test", name: "AP", nteCustomerId: "YB-1001" }],
    [
      { id: "o1", name: "A", nteCustomerId: "YB-1001", stage: "Lead", open: true },
      { id: "o2", name: "B", nteCustomerId: "YB-1001", stage: "Quote", open: true },
    ]
  );
  assert.deepEqual(match.opportunityIds, []);
  const targets = mailboxCaptureTargets(match);
  assert.equal(targets.length, 1);
  assert.equal(targets[0].entityType, "account");
  assert.equal(targets[0].entityId, "YB-1001");
});

test("unknown participants do not invent an account", function () {
  const match = matchMailboxParticipants(["stranger@example.com"], [], []);
  assert.deepEqual(match.accountIds, []);
  assert.deepEqual(match.unmatched, ["stranger@example.com"]);
  assert.deepEqual(mailboxCaptureTargets(match), []);
});

test("source markers dedupe captured mail and meetings", function () {
  const marker = mailboxSourceMarker("google", "email", "msg-1");
  assert.equal(marker, "[mcubed-src:google:email:msg-1]");
  assert.equal(mailboxItemHasSource("Hello\n" + marker, marker), true);
  assert.equal(mailboxItemHasSource("Hello", marker), false);
  assert.equal(parseMailboxKind("calendar"), "meeting");
  assert.equal(parseMailboxProvider("outlook"), "microsoft");
  assert.equal(normalizeMailboxEmail(" mailto:Ada@Acme.TEST "), "ada@acme.test");
});

test("CRM mailbox page and capture API stay off NTE ALTER", function () {
  const page = readFileSync(new URL("../../crm/mailbox/page.tsx", import.meta.url), "utf8");
  const route = readFileSync(new URL("../../api/crm/mailbox/capture/route.ts", import.meta.url), "utf8");
  const schema = readFileSync(new URL("./schema.sql", import.meta.url), "utf8");
  assert.equal(page.indexOf("Connect Google") >= 0, true);
  assert.equal(page.indexOf("Connect Outlook") >= 0, true);
  assert.equal(route.indexOf("captureMailboxItems") >= 0, true);
  assert.equal(schema.indexOf("crm_mailbox_connection") >= 0, true);
  assert.equal(schema.indexOf("ALTER TABLE public.nte_") >= 0, false);
});
