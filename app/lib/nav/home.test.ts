import test from "node:test";
import assert from "node:assert/strict";
import { canShowAskMike, homeTiles } from "./home";
import {
  MASTER_SETTINGS_TAB_ID,
  NAV_SECTIONS,
  SETTINGS_TAB_ID,
  expandedSectionName,
  tabIdForPagePath,
} from "./tabs";

function ids(access: { isMaster: boolean; allowedTabs?: string[] | null }) {
  return homeTiles(access).map(function (tile) {
    return tile.id;
  });
}

test("master launchpad includes every live sidebar section, including User Master", function () {
  const found = ids({ isMaster: true, allowedTabs: [] });
  const expected = NAV_SECTIONS.filter(function (section) {
    return !section.disabled;
  }).map(function (section) {
    return section.id;
  });
  assert.deepEqual(found, expected);
  assert.ok(found.indexOf(MASTER_SETTINGS_TAB_ID) >= 0);
  assert.equal(canShowAskMike({ isMaster: true, allowedTabs: [] }), true);
});

test("restricted user only sees granted tabs plus Workspace", function () {
  const found = ids({
    isMaster: false,
    allowedTabs: ["invoice-dash", "gl-dash"],
  });
  assert.deepEqual(found, [SETTINGS_TAB_ID, "invoice-dash", "gl-dash"]);
  assert.equal(found.indexOf(MASTER_SETTINGS_TAB_ID), -1);
  assert.equal(found.indexOf("returns-dash"), -1);
  assert.equal(canShowAskMike({ isMaster: false, allowedTabs: ["invoice-dash"] }), false);
  assert.equal(canShowAskMike({ isMaster: false, allowedTabs: ["ask-mike"] }), true);
});

test("empty grants still show Workspace (tenant-always) and hide Master Settings", function () {
  const found = ids({ isMaster: false, allowedTabs: [] });
  assert.deepEqual(found, [SETTINGS_TAB_ID]);
});

test("legacy JWT without allowedTabs shows all grantable sections plus Workspace", function () {
  const found = ids({ isMaster: false, allowedTabs: null });
  assert.ok(found.indexOf(SETTINGS_TAB_ID) >= 0);
  assert.ok(found.indexOf("invoice-dash") >= 0);
  assert.ok(found.indexOf("executive-overview") >= 0);
  assert.equal(found.indexOf(MASTER_SETTINGS_TAB_ID), -1);
});

test("home path does not expand a random sidebar section", function () {
  assert.equal(expandedSectionName("/"), "");
  assert.equal(expandedSectionName("/no-access"), "");
  assert.equal(expandedSectionName("/invoice-dash/overview"), "Invoice Dash");
});

test("Collections and CRM product shells are not grantable BI tabs", function () {
  assert.equal(expandedSectionName("/collections/homepage"), "");
  assert.equal(expandedSectionName("/crm"), "");
  assert.equal(tabIdForPagePath("/collections/homepage"), null);
  assert.equal(tabIdForPagePath("/crm"), null);
  assert.equal(
    homeTiles({ isMaster: true, allowedTabs: [] }).some(function (tile) {
      return tile.id === "collections" || tile.id === "crm" || tile.href === "/collections/homepage";
    }),
    false
  );
});
