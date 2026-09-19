import test from "node:test";
import assert from "node:assert/strict";
import { compareDashboardOpened, parseLastOpenedPayload } from "./lastOpenedRead";

test("parseLastOpenedPayload accepts Coder 2 map and list shapes", function () {
  assert.deepEqual(parseLastOpenedPayload({ lastOpened: { a: "2026-01-02T00:00:00.000Z" } }), {
    a: "2026-01-02T00:00:00.000Z",
  });
  assert.deepEqual(
    parseLastOpenedPayload({
      items: [{ id: "b", lastOpenedAt: "2026-02-01T00:00:00.000Z" }],
    }),
    { b: "2026-02-01T00:00:00.000Z" }
  );
  assert.deepEqual(
    parseLastOpenedPayload({
      opens: [{ itemId: "c", openedAt: "2026-04-01T00:00:00.000Z", kind: "dashboard" }],
    }),
    { c: "2026-04-01T00:00:00.000Z" }
  );
  assert.deepEqual(parseLastOpenedPayload({ error: "not found" }), {});
  assert.deepEqual(parseLastOpenedPayload(null), {});
});

test("compareDashboardOpened prefers lastOpenedAt then updatedAt", function () {
  assert.ok(
    compareDashboardOpened("2026-01-01T00:00:00.000Z", "2026-03-01T00:00:00.000Z", "2026-02-01T00:00:00.000Z", null) <
      0
  );
  assert.ok(compareDashboardOpened("2026-03-01T00:00:00.000Z", null, "2026-01-01T00:00:00.000Z", null) < 0);
  assert.equal(compareDashboardOpened("2026-01-01T00:00:00.000Z", null, "2026-01-01T00:00:00.000Z", null), 0);
});
