/**
 * Issue #592: Collections Letters cosmetic follow-ups after #529.
 * Source + label proofs. No nte_* ALTER, no schema, no prod writes.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { letterSendStatusLabel } from "./letterSendSafeguards";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

test("#592 historical blast status is titled, not raw lowercase", function () {
  assert.equal(letterSendStatusLabel("blast"), "Emailed");
  assert.equal(letterSendStatusLabel("BLAST"), "Emailed");
  assert.equal(letterSendStatusLabel("blast-email"), "Emailed");
  assert.notEqual(letterSendStatusLabel("blast"), "blast");
  assert.equal(letterSendStatusLabel(""), "Unknown");
  assert.equal(letterSendStatusLabel("weird_status"), "Weird Status");
});

test("#592 Letters chrome puts a space before ?bucket= and history drops letter-email copy", function () {
  const chrome = read("app/collections/letters/CollectionLettersChrome.tsx");
  assert.match(chrome, /Homepage drills use\{\" \"\}/);
  assert.match(chrome, /\?bucket=current\|1-30\|30-60\|60-90\|90-120\|120\+/);

  const history = read("app/components/collections/LetterSendHistory.tsx");
  assert.match(history, /Complete ledger of recorded Collections letters/);
  assert.doesNotMatch(history, /letter email/);
  assert.match(history, /sm:hidden/);
  assert.match(history, /hidden overflow-x-auto sm:block/);
  assert.match(history, /letterSendStatusLabel\(event\.status\)/);
});

test("#592 390 Letters layout: last-row buttons unclipped, strip and history do not force min-w scroll", function () {
  const client = read("app/collections/letters/CollectionLettersClient.tsx");
  assert.doesNotMatch(client, /ui-card overflow-hidden/);
  assert.match(client, /flex flex-col gap-2 px-3 py-3 pb-4 sm:flex-row/);
  assert.match(client, /flex shrink-0 flex-wrap gap-2 pl-8 sm:items-center sm:pl-0/);

  const strip = read("app/components/CollectionsManagerStrip.tsx");
  assert.doesNotMatch(strip, /min-w-\[56rem\]/);
  assert.doesNotMatch(strip, /overflow-x-auto/);
  assert.match(strip, /flex flex-wrap items-stretch gap-2/);

  const history = read("app/components/collections/LetterSendHistory.tsx");
  const mobileBlock = history.slice(history.indexOf("sm:hidden"), history.indexOf("hidden overflow-x-auto sm:block"));
  assert.doesNotMatch(mobileBlock, /min-w-\[48rem\]/);
  assert.match(history, /min-w-\[48rem\]/);
});

test("#592 CRM contacts help is generic mail copy, not a Collections blast route", function () {
  const contacts = read("app/lib/help/crm/contacts.ts");
  assert.match(contacts, /Don.t send mass mail — keep this person off bulk email lists/);
  assert.doesNotMatch(contacts, /blast lists/);
});

test("#592 Letters help still tells people to print the PDF themselves (intentional, not a leftover send path)", function () {
  const articles = read("app/lib/help/collectionsArticles.ts");
  assert.match(articles, /Email a collection letter\. Print the PDF pack and send it yourself if needed\./);
  assert.doesNotMatch(articles, /Hermes/i);
  assert.doesNotMatch(articles, /NTE_/);
  assert.doesNotMatch(articles, /ALTER TABLE/);
});
