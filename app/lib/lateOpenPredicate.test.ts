import assert from "node:assert/strict";
import { test } from "node:test";
import { lateOpenPredicateSql } from "./purchasingQuery";

test("late inbound uses the due date, and age when that date is missing", function () {
  const sql = lateOpenPredicateSql("COALESCE(req, est)", "po_date", 14);
  assert.equal(sql.indexOf("(COALESCE(req, est)) < CURRENT_DATE") >= 0, true);
  assert.equal(sql.indexOf("(COALESCE(req, est)) IS NULL AND po_date <= (CURRENT_DATE - 14)") >= 0, true);
});

test("late inbound is age-only when no due column exists", function () {
  assert.equal(lateOpenPredicateSql(null, "po_date", 14), "po_date <= (CURRENT_DATE - 14)");
});
