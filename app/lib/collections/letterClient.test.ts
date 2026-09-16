import test from "node:test";
import assert from "node:assert/strict";
import {
  STUB_LETTER_TYPES,
  buildLetterActionBody,
  parseLetterTypesPayload,
} from "./letterClient";

test("parseLetterTypesPayload accepts locked array [{ id, name, key }]", function () {
  assert.deepEqual(
    parseLetterTypesPayload([
      { id: "t1", name: "Reminder", key: "reminder" },
      { id: "t2", name: "Final notice", key: "final-notice" },
    ]),
    [
      { id: "t1", name: "Reminder", key: "reminder" },
      { id: "t2", name: "Final notice", key: "final-notice" },
    ]
  );
});

test("parseLetterTypesPayload unwraps types/letterTypes and maps label/slug", function () {
  assert.equal(parseLetterTypesPayload({ types: [{ id: "a", label: "Past due", slug: "past-due" }] })[0].key, "past-due");
  assert.equal(parseLetterTypesPayload({ letterTypes: [{ id: "a", name: "Past due", key: "past-due" }] }).length, 1);
  assert.deepEqual(parseLetterTypesPayload(null), []);
  assert.ok(STUB_LETTER_TYPES.length >= 3);
});

test("buildLetterActionBody sends letterTypeId, key, invoiceIds, optional customerId", function () {
  const body = buildLetterActionBody(
    { id: "t1", name: "Reminder", key: "reminder" },
    ["INV-1", "INV-1", " INV-2 ", ""],
    "C100"
  );
  assert.deepEqual(body, {
    letterTypeId: "t1",
    key: "reminder",
    invoiceIds: ["INV-1", "INV-2"],
    customerId: "C100",
  });
  const multi = buildLetterActionBody({ id: "t1", name: "Reminder", key: "reminder" }, ["A"], null);
  assert.equal("customerId" in multi, false);
});
