import assert from "node:assert/strict";
import { test } from "node:test";
import { duplicateBudgetError } from "./store";

test("duplicate budget copy is a ClientError-ready 400 without owner-setup.sql", function () {
  const copy = duplicateBudgetError("FY26", "2026", "working");
  assert.match(copy, /already exists for fiscal year 2026 \(working\)/);
  assert.match(copy, /pick a different version kind/);
  assert.equal(copy.indexOf("owner-setup.sql") < 0, true);
  assert.equal(copy.indexOf("TODO(backend)") < 0, true);
  assert.equal(copy.indexOf("GRANT") < 0, true);
});
