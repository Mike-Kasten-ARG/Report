import test from "node:test";
import assert from "node:assert/strict";
import { findReusableEmptyDashboard, isUntitledDashboardName, uniqueDashboardName } from "./names";

test("uniqueDashboardName appends (2) then (3)", function () {
  assert.equal(uniqueDashboardName("Executive snapshot", []), "Executive snapshot");
  assert.equal(uniqueDashboardName("Executive snapshot", ["Executive snapshot"]), "Executive snapshot (2)");
  assert.equal(
    uniqueDashboardName("Sales flash", ["Sales flash", "Sales flash (2)"]),
    "Sales flash (3)"
  );
});

test("untitled detection covers numbered dashboard copies", function () {
  assert.equal(isUntitledDashboardName("Untitled dashboard"), true);
  assert.equal(isUntitledDashboardName("Untitled dashboard (2)"), true);
  assert.equal(isUntitledDashboardName("Executive snapshot"), false);
});

test("findReusableEmptyDashboard prefers a draft of the same template", function () {
  const rows = [
    { mine: true, archived: false, draft: true, name: "Untitled dashboard", templateId: null, scope: "user" },
    { mine: true, archived: false, draft: true, name: "Executive snapshot", templateId: "executive-snapshot", scope: "user" },
    { mine: true, archived: false, draft: false, name: "Sales flash", templateId: "sales-flash", scope: "user" },
  ];
  const hit = findReusableEmptyDashboard(rows, { templateId: "executive-snapshot" });
  assert.ok(hit);
  assert.equal(hit && hit.templateId, "executive-snapshot");
  const blank = findReusableEmptyDashboard(rows, { blank: true });
  assert.ok(blank);
  assert.equal(blank && blank.name, "Untitled dashboard");
});

test("findReusableEmptyDashboard does not reuse a private draft for tenant create", function () {
  const rows = [
    { mine: true, archived: false, draft: true, name: "Untitled dashboard", templateId: null, scope: "user" },
  ];
  const miss = findReusableEmptyDashboard(rows, { blank: true, scope: "tenant" });
  assert.equal(miss, null);
  const hit = findReusableEmptyDashboard(rows, { blank: true, scope: "user" });
  assert.ok(hit);
});
