import test from "node:test";
import assert from "node:assert/strict";
import {
  compareLastOpenedAt,
  normalizeOpenKind,
  parseOpenedImportItems,
  parseOpenedMap,
  requireItemId,
  requireOpenKind,
  sortByLastOpened,
} from "./normalize";

test("open kind is dashboard or report only", function () {
  assert.equal(normalizeOpenKind("dashboard"), "dashboard");
  assert.equal(normalizeOpenKind("REPORT"), "report");
  assert.equal(normalizeOpenKind("widget"), null);
  assert.throws(function () {
    requireOpenKind("table");
  }, /kind must/);
});

test("item ids must be UUIDs", function () {
  assert.equal(requireItemId("2c1f0c6a-1111-4b22-8c33-444455556666"), "2c1f0c6a-1111-4b22-8c33-444455556666");
  assert.throws(function () {
    requireItemId("not-a-uuid");
  }, /itemId must/);
});

test("localStorage last-opened maps skip junk keys", function () {
  const map = parseOpenedMap({
    "2c1f0c6a-1111-4b22-8c33-444455556666": "2026-09-01T12:00:00.000Z",
    nope: "2026-09-01T12:00:00.000Z",
    "2c1f0c6a-1111-4b22-8c33-444455556667": "not-a-date",
  });
  assert.equal(map["2c1f0c6a-1111-4b22-8c33-444455556666"], "2026-09-01T12:00:00.000Z");
  assert.equal(map.nope, undefined);
  assert.equal(map["2c1f0c6a-1111-4b22-8c33-444455556667"], undefined);
});

test("import items accept map-shaped localStorage fall-forward", function () {
  const items = parseOpenedImportItems(
    [
      { kind: "report", itemId: "2c1f0c6a-1111-4b22-8c33-444455556666", openedAt: "2026-09-01T12:00:00.000Z" },
      { kind: "dashboard", item_id: "2c1f0c6a-1111-4b22-8c33-444455556667", opened_at: "2026-09-02T12:00:00.000Z" },
      { kind: "report", itemId: "nope" },
    ],
    "report"
  );
  assert.equal(items.length, 2);
  assert.equal(items[0].kind, "report");
  assert.equal(items[1].kind, "dashboard");
});

test("sortByLastOpened prefers last opened then updatedAt", function () {
  const rows = [
    { id: "a", updatedAt: "2026-09-10T00:00:00.000Z", lastOpenedAt: null },
    { id: "b", updatedAt: "2026-09-01T00:00:00.000Z", lastOpenedAt: "2026-09-11T00:00:00.000Z" },
    { id: "c", updatedAt: "2026-09-12T00:00:00.000Z", lastOpenedAt: null },
  ];
  assert.deepEqual(
    sortByLastOpened(rows).map(function (row) {
      return row.id;
    }),
    ["c", "b", "a"]
  );
  assert.ok(compareLastOpenedAt("2026-09-11T00:00:00.000Z", "x", null, "2026-09-10T00:00:00.000Z") < 0);
});
