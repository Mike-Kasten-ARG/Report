import test from "node:test";
import assert from "node:assert/strict";
import {
  bodyFromParagraphs,
  fillLetterText,
  findLetterMaster,
  isLetterSelectionError,
  isLetterTypeWriteError,
  isSeededLetterKey,
  letterTemplate,
  listLetterTypes,
  missingMasterNotice,
  paragraphsFromBody,
  parseLetterSelection,
  parseLetterTypeWrite,
  printPackTemplate,
  publicLetterTypes,
  resolveLetterType,
  seedLetterMasters,
  slugifyLetterKey,
  uniqueInvoiceIds,
  wantsAllLetterTypes,
} from "./letterTypes";

test("letter type list is Reminder / Past due / Final notice with id+name+key", function () {
  assert.deepEqual(listLetterTypes(), [
    { id: "reminder", name: "Reminder", key: "reminder" },
    { id: "past-due", name: "Past due", key: "past-due" },
    { id: "final-notice", name: "Final notice", key: "final-notice" },
  ]);
});

test("public GET payload stays [{ id, name, key }] even when masters have extra fields", function () {
  const masters = seedLetterMasters();
  assert.equal(masters[0].body.length > 0, true);
  assert.deepEqual(publicLetterTypes(masters), listLetterTypes());
  assert.equal(typeof masters[0].subject, "string");
  assert.equal(Array.isArray(masters[0].paragraphs), true);
});

test("resolveLetterType accepts id, key, or display name", function () {
  assert.equal(resolveLetterType("reminder")?.id, "reminder");
  assert.equal(resolveLetterType("past-due")?.name, "Past due");
  assert.equal(resolveLetterType("Past due")?.key, "past-due");
  assert.equal(resolveLetterType("final_notice")?.id, "final-notice");
  assert.equal(resolveLetterType("Final notice")?.key, "final-notice");
  assert.equal(resolveLetterType("nope"), null);
});

test("resolveLetterType uses live catalog for custom types and skips inactive ones when omitted", function () {
  const catalog = [
    { id: "legal-hold", name: "Legal hold", key: "legal-hold" },
    { id: "reminder", name: "Reminder", key: "reminder" },
  ];
  assert.equal(resolveLetterType("legal-hold", catalog)?.name, "Legal hold");
  assert.equal(resolveLetterType("LEGAL_HOLD", catalog)?.id, "legal-hold");
  assert.equal(resolveLetterType("past-due", catalog), null);
});

test("parseLetterSelection accepts letterTypeId or key plus invoiceIds", function () {
  const byId = parseLetterSelection({
    letterTypeId: "reminder",
    invoiceIds: ["INV-1", "INV-1", " INV-2 "],
    customerId: "C9",
  });
  assert.equal(isLetterSelectionError(byId), false);
  if (!isLetterSelectionError(byId)) {
    assert.equal(byId.letterType.key, "reminder");
    assert.deepEqual(byId.invoiceIds, ["INV-1", "INV-2"]);
    assert.equal(byId.customerId, "C9");
  }
  const byKey = parseLetterSelection({ key: "past-due", invoiceIds: ["A"] });
  assert.equal(isLetterSelectionError(byKey), false);
  if (!isLetterSelectionError(byKey)) {
    assert.equal(byId && !isLetterSelectionError(byId) ? byId.letterType.id : "", "reminder");
    assert.equal(byKey.letterType.id, "past-due");
  }
  const missing = parseLetterSelection({ letterTypeId: "reminder", invoiceIds: [] });
  assert.equal(isLetterSelectionError(missing), true);
});

test("uniqueInvoiceIds drops blanks and keeps the full selection", function () {
  assert.deepEqual(uniqueInvoiceIds(["", "  ", "1"]), ["1"]);
  const many = new Array(1157).fill(0).map(function (_, i) {
    return String(i + 1);
  });
  assert.equal(uniqueInvoiceIds(many).length, 1157);
  assert.equal(uniqueInvoiceIds(many.concat(many)).length, 1157);
});

test("templates fill invoice placeholders", function () {
  const template = letterTemplate(resolveLetterType("final-notice")!);
  const text = fillLetterText(template.paragraphs[0], {
    invoiceId: "1001",
    customerName: "Acme",
    invoiceDate: "2026-01-01",
    dueDate: "2026-02-01",
    balance: "$50.00",
    daysPastDue: "12",
  });
  assert.equal(text.indexOf("1001") >= 0, true);
  assert.equal(text.indexOf("$50.00") >= 0, true);
});

test("letterTemplate prefers live master body text over seed copy", function () {
  const type = resolveLetterType("reminder")!;
  const live = letterTemplate(type, {
    subject: "Custom subject {invoiceId}",
    greeting: "Hello,",
    paragraphs: ["Pay {balance} for {invoiceId} now."],
    closing: "Thanks",
  });
  assert.equal(live.subject, "Custom subject {invoiceId}");
  assert.equal(live.paragraphs[0], "Pay {balance} for {invoiceId} now.");
  assert.equal(live.closing, "Thanks");
});

test("printPackTemplate uses master paragraphs and never overlays seed copy", function () {
  const type = resolveLetterType("reminder")!;
  const live = printPackTemplate(type, {
    subject: "Edited master {invoiceId}",
    greeting: "",
    paragraphs: ["Pay {balance} now. This is not the seed reminder."],
    closing: "Thanks",
  });
  assert.equal(live.source, "master");
  assert.equal(live.subject, "Edited master {invoiceId}");
  assert.equal(live.greeting, "");
  assert.equal(live.paragraphs[0], "Pay {balance} now. This is not the seed reminder.");
  assert.equal(live.paragraphs.join(" ").indexOf("friendly reminder") >= 0, false);
});

test("printPackTemplate reads GET master body and bodyText alias", function () {
  const type = resolveLetterType("reminder")!;
  const fromBody = printPackTemplate(type, {
    id: type.id,
    name: type.name,
    key: type.key,
    body: "LIVE-GET-BODY for {invoiceId}.",
    active: true,
  });
  assert.equal(fromBody.source, "master");
  assert.equal(fromBody.paragraphs[0], "LIVE-GET-BODY for {invoiceId}.");
  const fromAlias = printPackTemplate(type, { bodyText: "BODYTEXT-ALIAS {balance}." });
  assert.equal(fromAlias.paragraphs[0], "BODYTEXT-ALIAS {balance}.");
  assert.equal(fromAlias.paragraphs.join(" ").indexOf("friendly reminder") >= 0, false);
});

test("printPackTemplate falls back honestly when master is missing", function () {
  const type = resolveLetterType("past-due")!;
  const missing = printPackTemplate(type, null);
  assert.equal(missing.source, "missing-master");
  assert.equal(missing.paragraphs[0], missingMasterNotice(type, "missing"));
  assert.equal(missing.paragraphs.join(" ").indexOf("Our records show") >= 0, false);
});

test("printPackTemplate falls back honestly when master body is empty", function () {
  const type = { id: "legal-hold", name: "Legal hold", key: "legal-hold" };
  const empty = printPackTemplate(type, { subject: "Hold", greeting: "Hello,", paragraphs: [], closing: "" });
  assert.equal(empty.source, "missing-master");
  assert.equal(empty.paragraphs[0], missingMasterNotice(type, "empty-body"));
  assert.equal(empty.paragraphs.join(" ").indexOf("friendly reminder") >= 0, false);
});

test("findLetterMaster matches catalog by id or key", function () {
  const catalog = seedLetterMasters();
  const type = resolveLetterType("final-notice")!;
  const found = findLetterMaster(catalog, type);
  assert.equal(found?.key, "final-notice");
  assert.equal(findLetterMaster([], type), null);
});

test("body split/join and slug helpers", function () {
  assert.deepEqual(paragraphsFromBody("One\n\nTwo\n\n"), ["One", "Two"]);
  assert.deepEqual(paragraphsFromBody("One\nTwo"), ["One", "Two"]);
  assert.equal(bodyFromParagraphs(["One", "Two"]), "One\n\nTwo");
  assert.equal(slugifyLetterKey("Legal Hold"), "legal-hold");
  assert.equal(isSeededLetterKey("final_notice"), true);
  assert.equal(isSeededLetterKey("legal-hold"), false);
  assert.equal(wantsAllLetterTypes(new URLSearchParams("all=1")), true);
  assert.equal(wantsAllLetterTypes(new URLSearchParams("includeInactive=true")), true);
  assert.equal(wantsAllLetterTypes(new URLSearchParams()), false);
});

test("parseLetterTypeWrite creates and patches template fields", function () {
  const created = parseLetterTypeWrite({
    name: "Legal hold",
    body: "Do not destroy records for {invoiceId}.\nBalance {balance}.",
  });
  assert.equal(isLetterTypeWriteError(created), false);
  if (!isLetterTypeWriteError(created)) {
    assert.equal(created.key, "legal-hold");
    assert.equal(created.paragraphs.length, 2);
    assert.equal(created.active, true);
  }
  const seeded = seedLetterMasters()[1];
  const deactivated = parseLetterTypeWrite({ active: false }, { partial: true, existing: seeded });
  assert.equal(isLetterTypeWriteError(deactivated), false);
  if (!isLetterTypeWriteError(deactivated)) {
    assert.equal(deactivated.active, false);
    assert.equal(deactivated.key, "past-due");
    assert.equal(deactivated.paragraphs[0], seeded.paragraphs[0]);
  }
  const renameKey = parseLetterTypeWrite({ key: "nope" }, { partial: true, existing: seeded });
  assert.equal(isLetterTypeWriteError(renameKey), true);
});
