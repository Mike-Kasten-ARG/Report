import test from "node:test";
import assert from "node:assert/strict";
import { canShowAskMike, homeTiles } from "./home";
import {
  GRANTABLE_TABS,
  MASTER_SETTINGS_TAB_ID,
  MIKES_360_TAB_ID,
  NAV_SECTIONS,
  SETTINGS_TAB_ID,
  canAccessTab,
  expandedSectionName,
  tabIdForPagePath,
  uniqueNavSubtabs,
} from "./tabs";

const EXPECTED_NAV_NAMES = [
  "Briefings",
  "Invoice Dashboard",
  "Prompts",
  "Invoice",
  "Open Orders",
  "Returns",
  "GL",
  "AR",
  "AP",
  "Inventory",
  "Operations",
  "Purchasing",
  "Returns Dashboard",
  "GL Dashboard",
  "AR/AP Dashboard",
  "Open Order Dashboard",
  "Inventory Dashboard",
  "Operations Dashboard",
  "Purchasing Dashboard",
  "Executive Scorecard",
  "Mike's 360",
  "Mike's Builder",
  "Workspace",
  "Executive Scorecard Sliders",
  "Briefing Settings",
  "Master Settings",
];

const EXPECTED_HOME_TILE_NAMES = (function () {
  const names = EXPECTED_NAV_NAMES.filter(function (name) {
    return (
      name !== "Invoice" &&
      name !== "Open Orders" &&
      name !== "Returns" &&
      name !== "GL" &&
      name !== "AR" &&
      name !== "AP" &&
      name !== "Inventory" &&
      name !== "Operations" &&
      name !== "Purchasing"
    );
  }).map(function (name) {
    if (name === "Briefings") return "Morning Brief";
    if (name === "Prompts") return "What If";
    return name;
  });
  const from = names.indexOf("What If");
  const after = names.indexOf("Purchasing Dashboard");
  names.splice(from, 1);
  names.splice(after, 0, "What If");
  return names;
})();

function ids(access: { isMaster: boolean; allowedTabs?: string[] | null }) {
  return homeTiles(access).map(function (tile) {
    return tile.id;
  });
}

test("sidebar catalog is Mike's section order (Open Orders once, after AR/AP)", function () {
  assert.deepEqual(
    NAV_SECTIONS.map(function (section) {
      return section.name;
    }),
    EXPECTED_NAV_NAMES
  );
  assert.equal(NAV_SECTIONS.length, 26);
  const openOrderHits = NAV_SECTIONS.filter(function (section) {
    return section.id === "open-order-dash";
  });
  assert.equal(openOrderHits.length, 1);
  const arAp = NAV_SECTIONS.filter(function (section) {
    return section.id === "ar-ap-dash";
  })[0];
  const openOrderDash = NAV_SECTIONS.filter(function (section) {
    return section.id === "open-order-dash";
  })[0];
  assert.equal(arAp && arAp.name, "AR/AP Dashboard");
  assert.equal(openOrderDash && openOrderDash.name, "Open Order Dashboard");
  assert.ok(NAV_SECTIONS.indexOf(openOrderDash) === NAV_SECTIONS.indexOf(arAp) + 1);
  NAV_SECTIONS.forEach(function (section) {
    assert.equal(/\bDash\b/.test(section.name), false, section.name);
  });
});

test("master launchpad tiles match sidebar order and include User Master", function () {
  const found = ids({ isMaster: true, allowedTabs: [] });
  const expected = NAV_SECTIONS.filter(function (section) {
    return !section.disabled && !section.grantOf;
  }).map(function (section) {
    return section.id;
  });
  const whatIf = expected.indexOf("what-if");
  const purchasing = expected.indexOf("purchasing-dash");
  expected.splice(whatIf, 1);
  expected.splice(whatIf < purchasing ? purchasing : purchasing + 1, 0, "what-if");
  assert.deepEqual(found, expected);
  assert.deepEqual(
    homeTiles({ isMaster: true, allowedTabs: [] }).map(function (tile) {
      return tile.name;
    }),
    EXPECTED_HOME_TILE_NAMES
  );
  assert.ok(found.indexOf(MASTER_SETTINGS_TAB_ID) >= 0);
  assert.equal(canShowAskMike({ isMaster: true, allowedTabs: [] }), true);
  const masterNav = NAV_SECTIONS.filter(function (section) {
    return section.id === MASTER_SETTINGS_TAB_ID;
  })[0];
  assert.deepEqual(
    masterNav.subtabs.map(function (tab) {
      return tab.path;
    }),
    [
      "/master-settings/tenants",
      "/admin/users",
      "/admin/crm-users",
      "/master-settings/crm-salesman",
      "/master-settings/audit",
      "/admin",
    ]
  );
});

test("homepage What If tile sits in the same grid as the other workspaces", function () {
  const tiles = homeTiles({ isMaster: true, allowedTabs: [] });
  const whatIf = tiles.filter(function (tile) {
    return tile.id === "what-if";
  })[0];
  assert.ok(whatIf);
  assert.equal(whatIf.name, "What If");
  assert.equal(whatIf.href, "/what-if");
  assert.equal(tiles[tiles.indexOf(whatIf) - 1].id, "purchasing-dash");
  assert.equal(tiles[tiles.indexOf(whatIf) + 1].id, "executive-scorecards");
});

test("Home tile for mikes-360 reads Mike's 360 without changing the grantable tab label", function () {
  const section = NAV_SECTIONS.filter(function (row) {
    return row.id === MIKES_360_TAB_ID;
  })[0];
  assert.ok(section);
  assert.equal(section.id, "mikes-360");
  assert.equal(section.name, "Mike's 360");
  assert.equal(section.href, "/mikes-360/customer");
  assert.equal(expandedSectionName("/mikes-360/customer"), "Mike's 360");
  assert.deepEqual(
    uniqueNavSubtabs(section).map(function (tab) {
      return tab.name;
    }),
    ["Customer 360", "Vendor 360", "Salesman 360", "Product 360", "Product Line 360"]
  );

  const grant = GRANTABLE_TABS.filter(function (tab) {
    return tab.id === MIKES_360_TAB_ID;
  })[0];
  assert.ok(grant);
  assert.equal(grant.name, "Customer 360");

  const tile = homeTiles({ isMaster: true, allowedTabs: [] }).filter(function (row) {
    return row.id === MIKES_360_TAB_ID;
  })[0];
  assert.ok(tile);
  assert.equal(tile.id, "mikes-360");
  assert.equal(tile.name, "Mike's 360");
  assert.equal(tile.href, section.href);
  assert.equal(tile.href, "/mikes-360/customer");
});

test("restricted user homepage tiles follow canAccessTab in catalog order", function () {
  const access = {
    isMaster: false,
    allowedTabs: ["invoice-dash", "gl-dash"],
  };
  const found = ids(access);
  const sidebarVisible = NAV_SECTIONS.filter(function (section) {
    return !section.grantOf && canAccessTab(access, section.id);
  }).map(function (section) {
    return section.id;
  });
  assert.deepEqual(found, sidebarVisible);
  assert.deepEqual(found, ["invoice-dash", "gl-dash", SETTINGS_TAB_ID]);
  assert.equal(found.indexOf(MASTER_SETTINGS_TAB_ID), -1);
  assert.equal(found.indexOf("returns-dash"), -1);
  assert.equal(found.indexOf("open-order-dash"), -1);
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
  assert.equal(expandedSectionName("/forbidden"), "");
  assert.equal(expandedSectionName("/invoice-dash/overview"), "Invoice Dashboard");
  assert.equal(expandedSectionName("/settings/freshness"), "Workspace");
  assert.equal(expandedSectionName("/settings/help"), "Workspace");
  assert.equal(expandedSectionName("/settings/help/ask-mike/ask-mike-first"), "Workspace");
  assert.equal(expandedSectionName("/settings/help/crm/accounts"), "Workspace");
  assert.equal(expandedSectionName("/settings/help/crm/ask-mike-predict"), "Workspace");
  assert.equal(tabIdForPagePath("/settings/freshness"), SETTINGS_TAB_ID);
  assert.equal(tabIdForPagePath("/settings/help"), SETTINGS_TAB_ID);
  assert.equal(tabIdForPagePath("/settings/help/ask-mike/ask-mike-first"), SETTINGS_TAB_ID);
  assert.equal(tabIdForPagePath("/settings/help/crm/accounts"), SETTINGS_TAB_ID);
  assert.equal(tabIdForPagePath("/settings/help/crm/ask-mike-predict"), SETTINGS_TAB_ID);
});

test("Briefings lists Morning Brief and Custom Brief without a new grantable tab", function () {
  const morning = NAV_SECTIONS[0];
  assert.equal(morning.id, "executive-overview");
  assert.equal(morning.name, "Briefings");
  assert.equal(morning.grantName, "Morning Brief");
  assert.deepEqual(
    morning.subtabs.map(function (tab) {
      return tab.name;
    }),
    ["Morning Brief", "Custom Brief"]
  );
  assert.equal(morning.subtabs[0].path, "/executive-overview");
  assert.equal(morning.subtabs[1].path, "/executive-overview/custom");
  assert.equal(tabIdForPagePath("/executive-overview/custom"), "executive-overview");
  assert.equal(expandedSectionName("/executive-overview"), "Briefings");
  assert.equal(expandedSectionName("/executive-overview/custom"), "Briefings");
  const tile = homeTiles({ isMaster: true, allowedTabs: [] }).filter(function (row) {
    return row.id === "executive-overview";
  })[0];
  assert.equal(tile && tile.name, "Morning Brief");
});

test("CRM and Collections product shells are not grantable BI tabs", function () {
  assert.equal(expandedSectionName("/crm"), "");
  assert.equal(expandedSectionName("/crm/accounts"), "");
  assert.equal(expandedSectionName("/crm/contacts"), "");
  assert.equal(expandedSectionName("/crm/prospects"), "");
  assert.equal(expandedSectionName("/crm/opportunities"), "");
  assert.equal(expandedSectionName("/crm/quotes"), "");
  assert.equal(expandedSectionName("/crm/activity"), "");
  assert.equal(expandedSectionName("/crm/today"), "");
  assert.equal(expandedSectionName("/crm/field"), "");
  assert.equal(expandedSectionName("/crm/audit"), "");
  assert.equal(expandedSectionName("/collections"), "");
  assert.equal(expandedSectionName("/collections/homepage"), "");
  assert.equal(expandedSectionName("/collections/task-list"), "");
  assert.equal(expandedSectionName("/collections/letters"), "");
  assert.equal(expandedSectionName("/collections/letter-types"), "");
  assert.equal(expandedSectionName("/collections/letterhead"), "");
  assert.equal(expandedSectionName("/collections/over-promise"), "");
  assert.equal(tabIdForPagePath("/crm"), null);
  assert.equal(tabIdForPagePath("/crm/accounts"), null);
  assert.equal(tabIdForPagePath("/crm/contacts"), null);
  assert.equal(tabIdForPagePath("/crm/prospects"), null);
  assert.equal(tabIdForPagePath("/crm/opportunities"), null);
  assert.equal(tabIdForPagePath("/crm/quotes"), null);
  assert.equal(tabIdForPagePath("/crm/activity"), null);
  assert.equal(tabIdForPagePath("/crm/today"), null);
  assert.equal(tabIdForPagePath("/crm/field"), null);
  assert.equal(tabIdForPagePath("/crm/audit"), null);
  assert.equal(tabIdForPagePath("/collections"), null);
  assert.equal(tabIdForPagePath("/collections/homepage"), null);
  assert.equal(tabIdForPagePath("/collections/task-list"), null);
  assert.equal(tabIdForPagePath("/collections/letters"), null);
  assert.equal(tabIdForPagePath("/collections/letter-types"), null);
  assert.equal(tabIdForPagePath("/collections/letterhead"), null);
  assert.equal(tabIdForPagePath("/collections/over-promise"), null);
  assert.equal(
    homeTiles({ isMaster: true, allowedTabs: [] }).some(function (tile) {
      return (
        tile.id === "crm" ||
        tile.id === "collections" ||
        tile.href === "/crm" ||
        tile.href === "/crm/accounts" ||
        tile.href === "/crm/contacts" ||
        tile.href === "/crm/prospects" ||
        tile.href === "/crm/activity" ||
        tile.href === "/collections" ||
        tile.href === "/collections/homepage" ||
        tile.href === "/collections/task-list" ||
        tile.href === "/collections/letters" ||
        tile.href === "/collections/letter-types" ||
        tile.href === "/collections/letterhead" ||
        tile.href === "/collections/over-promise"
      );
    }),
    false
  );
});
