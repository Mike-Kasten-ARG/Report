import test from "node:test";
import assert from "node:assert/strict";
import { findReusableEmpty, isUntitledName, uniqueReportName } from "./names";

test("uniqueReportName appends (2) then (3)", function () {
  assert.equal(uniqueReportName("Executive one-pager", []), "Executive one-pager");
  assert.equal(uniqueReportName("Executive one-pager", ["Executive one-pager"]), "Executive one-pager (2)");
  assert.equal(
    uniqueReportName("Sales flash", ["Sales flash", "Sales flash (2)"]),
    "Sales flash (3)"
  );
});

test("untitled detection covers numbered copies", function () {
  assert.equal(isUntitledName("Untitled report"), true);
  assert.equal(isUntitledName("Untitled report (2)"), true);
  assert.equal(isUntitledName("Executive one-pager"), false);
});

test("findReusableEmpty prefers a draft of the same template", function () {
  const rows = [
    { mine: true, archived: false, draft: true, name: "Untitled report", templateId: null },
    { mine: true, archived: false, draft: true, name: "Executive one-pager", templateId: "executive-one-pager" },
    { mine: true, archived: false, draft: false, name: "Sales flash", templateId: "sales-flash" },
  ];
  const hit = findReusableEmpty(rows, { templateId: "executive-one-pager" });
  assert.ok(hit);
  assert.equal(hit && hit.templateId, "executive-one-pager");
  const blank = findReusableEmpty(rows, { blank: true });
  assert.ok(blank);
  assert.equal(blank && blank.name, "Untitled report");
});
