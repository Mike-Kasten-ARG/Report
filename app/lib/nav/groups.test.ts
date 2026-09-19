import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NAV_SECTIONS, tabIdForPagePath } from "./tabs";
import {
  NAV_GROUP_NAMES,
  NAV_GROUPS,
  everyNavSectionIsGrouped,
  groupNavSections,
  navGroupForSectionId,
  navGroupMatches,
  navSectionById,
  navSectionSearchName,
} from "./groups";

test("BI sidebar groups are the seven Ask Mike buckets", function () {
  assert.deepEqual(
    NAV_GROUPS.map(function (group) {
      return group.name;
    }),
    NAV_GROUP_NAMES.slice()
  );
  assert.equal(NAV_GROUPS.length, 7);
  assert.equal(everyNavSectionIsGrouped(), true);
});

test("existing BI routes stay on the same hrefs after regroup", function () {
  const expected: Record<string, string> = {
    "executive-overview": "/executive-overview",
    "invoice-dash": "/invoice-dash/overview",
    "returns-dash": "/returns-dash/overview",
    "gl-dash": "/gl-dash/overview",
    "ar-ap-dash": "/ar-ap-dash/open",
    "open-order-dash": "/open-order-dash/orders",
    "inventory-dash": "/inventory-dash/overview",
    "operations-dash": "/operations-dash/overview",
    "purchasing-dash": "/purchasing-dash/overview",
    "executive-scorecards": "/executive-scorecards/customer",
    "mikes-360": "/mikes-360/customer",
    "mikes-report-builder": "/mikes-report-builder",
    settings: "/settings/themes",
    "executive-scorecard-sliders": "/executive-scorecard-sliders/customer",
    briefing: "/briefing",
    "master-settings": "/master-settings/tenants",
  };
  const ids = Object.keys(expected);
  for (let i = 0; i < ids.length; i++) {
    const section = navSectionById(ids[i]);
    assert.ok(section, ids[i]);
    assert.equal(section && section.href, expected[ids[i]]);
    assert.equal(tabIdForPagePath(expected[ids[i]]), ids[i]);
  }
});

test("groupNavSections drops empty groups and keeps catalog order inside a group", function () {
  const buckets = groupNavSections([
    { id: "gl-dash" },
    { id: "invoice-dash" },
    { id: "ar-ap-dash" },
  ]);
  assert.deepEqual(
    buckets.map(function (row) {
      return row.group.id;
    }),
    ["sales", "finance"]
  );
  assert.deepEqual(
    buckets[1].sections.map(function (row) {
      return row.id;
    }),
    ["gl-dash", "ar-ap-dash"]
  );
});

test("jump-to matches group names without renaming sections", function () {
  assert.equal(navGroupMatches({ name: "Finance" }, "fin"), true);
  assert.equal(navGroupMatches({ name: "Finance" }, "warehouse"), false);
  assert.equal(navSectionSearchName({ id: "gl-dash", name: "GL Dash" }), "GL Dash Finance");
  assert.equal(navGroupForSectionId("invoice-dash")?.name, "Sales");
  assert.equal(navGroupForSectionId("mikes-360")?.name, "Overview");
  assert.equal(navGroupForSectionId("master-settings")?.name, "Administration");
});

test("every live NAV_SECTIONS id is mapped exactly once", function () {
  const seen: Record<string, number> = {};
  for (let i = 0; i < NAV_GROUPS.length; i++) {
    const ids = NAV_GROUPS[i].sectionIds;
    for (let j = 0; j < ids.length; j++) {
      seen[ids[j]] = (seen[ids[j]] || 0) + 1;
    }
  }
  for (let i = 0; i < NAV_SECTIONS.length; i++) {
    assert.equal(seen[NAV_SECTIONS[i].id], 1, NAV_SECTIONS[i].id);
  }
});

test("Sidebar renders the seven group labels and keeps ProductSwitcher", function () {
  const sidebar = readFileSync(join(process.cwd(), "app/components/Sidebar.tsx"), "utf8");
  assert.match(sidebar, /groupNavSections/);
  assert.match(sidebar, /data-testid="bi-nav-group"/);
  assert.match(sidebar, /ProductSwitcher/);
  assert.doesNotMatch(sidebar, /commission/i);
});
