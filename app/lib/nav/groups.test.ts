import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { navSubtabActive } from "../sidebarRail";
import {
  GRANTABLE_TABS,
  MIKES_360_TAB_ID,
  NAV_SECTIONS,
  canAccessTab,
  expandedSectionName,
  tabIdForPagePath,
  type TabAccess,
} from "./tabs";
import {
  NAV_GROUP_NAMES,
  NAV_GROUPS,
  everyNavSectionIsGrouped,
  flattenedGroupSubtabs,
  groupNavSections,
  navGroupForSectionId,
  navGroupMatches,
  navSectionById,
  navSectionSearchName,
} from "./groups";

function visibleNavGroups(access: TabAccess) {
  return groupNavSections(
    NAV_SECTIONS.filter(function (section) {
      return canAccessTab(access, section.id);
    })
  );
}

function groupNames(access: TabAccess) {
  return visibleNavGroups(access).map(function (bucket) {
    return bucket.group.name;
  });
}

function groupByName(access: TabAccess, name: string) {
  const buckets = visibleNavGroups(access);
  for (let i = 0; i < buckets.length; i++) {
    if (buckets[i].group.name === name) return buckets[i];
  }
  return null;
}

test("BI sidebar groups are the Ask Mike buckets", function () {
  assert.deepEqual(
    NAV_GROUPS.map(function (group) {
      return group.name;
    }),
    NAV_GROUP_NAMES.slice()
  );
  assert.equal(NAV_GROUPS.length, 10);
  assert.equal(everyNavSectionIsGrouped(), true);
});

test("Mike's 360 is a real group and Customer 360 is a subcategory", function () {
  const group = NAV_GROUPS.filter(function (row) {
    return row.name === "Mike's 360";
  })[0];
  assert.ok(group);
  assert.equal(group.id, MIKES_360_TAB_ID);
  assert.deepEqual(group.sectionIds, [MIKES_360_TAB_ID]);
  const section = navSectionById(MIKES_360_TAB_ID);
  assert.ok(section);
  assert.equal(section && section.name, "Mike's 360");
  assert.equal(section && section.href, "/mikes-360/customer");
  assert.deepEqual(
    (flattenedGroupSubtabs(group, section ? [section] : []) || []).map(function (tab) {
      return tab.name;
    }),
    ["Customer 360", "Vendor 360", "Salesman 360", "Product 360", "Product Line 360"]
  );
  assert.equal(navGroupForSectionId(MIKES_360_TAB_ID)?.name, "Mike's 360");
  assert.equal(navGroupForSectionId("executive-overview")?.name, "Briefings");
  const overview = NAV_GROUPS.filter(function (row) {
    return row.id === "overview";
  })[0];
  assert.equal(overview.sectionIds.indexOf(MIKES_360_TAB_ID), -1);
  assert.equal(overview.sectionIds.indexOf("executive-overview"), -1);
  const grant = GRANTABLE_TABS.filter(function (tab) {
    return tab.id === MIKES_360_TAB_ID;
  })[0];
  assert.equal(grant && grant.name, "Customer 360");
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
  assert.equal(navGroupForSectionId("mikes-360")?.name, "Mike's 360");
  assert.equal(navGroupForSectionId("master-settings")?.name, "Administration");
  assert.equal(navSectionSearchName({ id: "mikes-360", name: "Mike's 360" }), "Mike's 360 Mike's 360");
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

test("Sidebar renders group labels from NAV_GROUPS and keeps ProductSwitcher", function () {
  const sidebar = readFileSync(join(process.cwd(), "app/components/Sidebar.tsx"), "utf8");
  assert.match(sidebar, /groupNavSections/);
  assert.match(sidebar, /data-testid="bi-nav-group"/);
  assert.match(sidebar, /data-nav-group=\{bucket\.group\.id\}/);
  assert.match(sidebar, /ProductSwitcher/);
  assert.match(sidebar, /openGroups/);
  assert.match(sidebar, /navGroupForSectionId/);
  assert.match(sidebar, /flattenedGroupSubtabs/);
  assert.doesNotMatch(sidebar, /commission/i);
});

test("Briefings and Mike's 360 flatten to subcategories; Finance keeps section rows", function () {
  const briefings = navSectionById("executive-overview");
  const mikes = navSectionById(MIKES_360_TAB_ID);
  const finance = groupNavSections([
    { id: "gl-dash", name: "GL Dashboard", subtabs: [{ name: "Overview", path: "/gl-dash/overview" }] },
    { id: "ar-ap-dash", name: "AR/AP Dashboard", subtabs: [] },
  ]);
  assert.ok(briefings);
  assert.ok(mikes);
  assert.deepEqual(
    (flattenedGroupSubtabs({ name: "Briefings" }, briefings ? [briefings] : []) || []).map(function (tab) {
      return tab.name;
    }),
    ["Morning Brief", "Custom Brief"]
  );
  assert.deepEqual(
    (flattenedGroupSubtabs({ name: "Mike's 360" }, mikes ? [mikes] : []) || []).map(function (tab) {
      return tab.name;
    }),
    ["Customer 360", "Vendor 360", "Salesman 360", "Product 360", "Product Line 360"]
  );
  assert.equal(flattenedGroupSubtabs({ name: "Finance" }, finance[0] ? finance[0].sections : []), null);
  assert.equal(flattenedGroupSubtabs({ name: "Overview" }, briefings ? [briefings] : []), null);

  const whatIf = navSectionById("what-if");
  const invoice = navSectionById("what-if-invoice");
  const openOrders = navSectionById("what-if-open-orders");
  const returns = navSectionById("what-if-returns");
  const gl = navSectionById("what-if-gl");
  const ar = navSectionById("what-if-ar");
  const ap = navSectionById("what-if-ap");
  const inventory = navSectionById("what-if-inventory");
  const operations = navSectionById("what-if-operations");
  const purchasing = navSectionById("what-if-purchasing");
  assert.ok(whatIf);
  assert.ok(invoice);
  assert.ok(openOrders);
  assert.ok(returns);
  assert.ok(gl);
  assert.ok(ar);
  assert.ok(ap);
  assert.ok(inventory);
  assert.ok(operations);
  assert.ok(purchasing);
  assert.equal(whatIf && whatIf.name, "Prompts");
  assert.equal(invoice && invoice.name, "Invoice");
  assert.equal(openOrders && openOrders.name, "Open Orders");
  assert.equal(returns && returns.name, "Returns");
  assert.equal(gl && gl.name, "GL");
  assert.equal(ar && ar.name, "AR");
  assert.equal(ap && ap.name, "AP");
  assert.equal(inventory && inventory.name, "Inventory");
  assert.equal(operations && operations.name, "Operations");
  assert.equal(purchasing && purchasing.name, "Purchasing");
  assert.equal(invoice && invoice.grantOf, "what-if");
  assert.equal(openOrders && openOrders.grantOf, "what-if");
  assert.equal(returns && returns.grantOf, "what-if");
  assert.equal(gl && gl.grantOf, "what-if");
  assert.equal(ar && ar.grantOf, "what-if");
  assert.equal(ap && ap.grantOf, "what-if");
  assert.equal(inventory && inventory.grantOf, "what-if");
  assert.equal(operations && operations.grantOf, "what-if");
  assert.equal(purchasing && purchasing.grantOf, "what-if");
  assert.equal(invoice && invoice.href, "/what-if/invoice");
  assert.equal(openOrders && openOrders.href, "/what-if/open-orders");
  assert.equal(returns && returns.href, "/what-if/returns");
  assert.equal(gl && gl.href, "/what-if/gl");
  assert.equal(ar && ar.href, "/what-if/ar");
  assert.equal(ap && ap.href, "/what-if/ap");
  assert.equal(inventory && inventory.href, "/what-if/inventory");
  assert.equal(operations && operations.href, "/what-if/operations");
  assert.equal(purchasing && purchasing.href, "/what-if/purchasing");
  assert.equal(
    flattenedGroupSubtabs(
      { name: "What If" },
      whatIf && invoice && openOrders && returns && gl && ar && ap && inventory && operations && purchasing
        ? [whatIf, invoice, openOrders, returns, gl, ar, ap, inventory, operations, purchasing]
        : []
    ),
    null
  );
  const invoiceTabs = (invoice ? invoice.subtabs : []).map(function (tab) {
    return tab.name;
  });
  const openOrderTabs = (openOrders ? openOrders.subtabs : []).map(function (tab) {
    return tab.name;
  });
  const returnsTabs = (returns ? returns.subtabs : []).map(function (tab) {
    return tab.name;
  });
  const glTabs = (gl ? gl.subtabs : []).map(function (tab) {
    return tab.name;
  });
  const arTabs = (ar ? ar.subtabs : []).map(function (tab) {
    return tab.name;
  });
  const apTabs = (ap ? ap.subtabs : []).map(function (tab) {
    return tab.name;
  });
  const inventoryTabs = (inventory ? inventory.subtabs : []).map(function (tab) {
    return tab.name;
  });
  const operationsTabs = (operations ? operations.subtabs : []).map(function (tab) {
    return tab.name;
  });
  const purchasingTabs = (purchasing ? purchasing.subtabs : []).map(function (tab) {
    return tab.name;
  });
  assert.equal(invoiceTabs[0], "Prompts");
  assert.ok(invoiceTabs.indexOf("Voided Orders") >= 0);
  assert.equal(openOrderTabs[0], "Prompts");
  assert.ok(openOrderTabs.indexOf("Orders") >= 0);
  assert.ok(openOrderTabs.indexOf("Backorder Report") >= 0);
  assert.ok(openOrderTabs.indexOf("Quotes") >= 0);
  assert.ok(openOrderTabs.indexOf("Customer Breakdown") >= 0);
  assert.equal(returnsTabs[0], "Prompts");
  assert.ok(returnsTabs.indexOf("Overview") >= 0);
  assert.ok(returnsTabs.indexOf("Lines") >= 0);
  assert.ok(returnsTabs.indexOf("Customers") >= 0);
  assert.ok(returnsTabs.indexOf("Products") >= 0);
  assert.equal(glTabs[0], "Prompts");
  assert.ok(glTabs.indexOf("Overview") >= 0);
  assert.ok(glTabs.indexOf("P&L") >= 0);
  assert.ok(glTabs.indexOf("Cash Flow") >= 0);
  assert.ok(glTabs.indexOf("Financial Ratios") >= 0);
  assert.equal(arTabs[0], "Prompts");
  assert.ok(arTabs.indexOf("AR Open Invoices") >= 0);
  assert.ok(arTabs.indexOf("AR Paid Invoices") >= 0);
  assert.equal(apTabs[0], "Prompts");
  assert.ok(apTabs.indexOf("AP Open Invoices") >= 0);
  assert.ok(apTabs.indexOf("AP Payments") >= 0);
  assert.equal(inventoryTabs[0], "Prompts");
  assert.ok(inventoryTabs.indexOf("Overview") >= 0);
  assert.ok(inventoryTabs.indexOf("Value") >= 0);
  assert.ok(inventoryTabs.indexOf("GMROI / Turns") >= 0);
  assert.ok(inventoryTabs.indexOf("Inventory Shorts") >= 0);
  assert.equal(inventoryTabs.indexOf("MoM"), -1);
  assert.equal(operationsTabs[0], "Prompts");
  assert.ok(operationsTabs.indexOf("Overview") >= 0);
  assert.ok(operationsTabs.indexOf("Backorders") >= 0);
  assert.ok(operationsTabs.indexOf("Writers") >= 0);
  assert.ok(operationsTabs.indexOf("Cycle Times") >= 0);
  assert.ok(operationsTabs.indexOf("Warehouse") >= 0);
  assert.equal(purchasingTabs[0], "Prompts");
  assert.ok(purchasingTabs.indexOf("Overview") >= 0);
  assert.ok(purchasingTabs.indexOf("Open POs") >= 0);
  assert.ok(purchasingTabs.indexOf("Receipts") >= 0);
  assert.ok(purchasingTabs.indexOf("Vendors") >= 0);
  assert.ok(purchasingTabs.indexOf("Late Inbound") >= 0);
  assert.equal(tabIdForPagePath("/what-if"), "what-if");
  assert.equal(tabIdForPagePath("/what-if/invoice"), "what-if-invoice");
  assert.equal(tabIdForPagePath("/what-if/invoice/voided"), "what-if-invoice");
  assert.equal(tabIdForPagePath("/what-if/open-orders"), "what-if-open-orders");
  assert.equal(tabIdForPagePath("/what-if/open-orders/quotes"), "what-if-open-orders");
  assert.equal(tabIdForPagePath("/what-if/returns"), "what-if-returns");
  assert.equal(tabIdForPagePath("/what-if/returns/products"), "what-if-returns");
  assert.equal(tabIdForPagePath("/what-if/gl"), "what-if-gl");
  assert.equal(tabIdForPagePath("/what-if/gl/statements/pl"), "what-if-gl");
  assert.equal(tabIdForPagePath("/what-if/ar"), "what-if-ar");
  assert.equal(tabIdForPagePath("/what-if/ar/open"), "what-if-ar");
  assert.equal(tabIdForPagePath("/what-if/ap"), "what-if-ap");
  assert.equal(tabIdForPagePath("/what-if/ap/payments"), "what-if-ap");
  assert.equal(tabIdForPagePath("/what-if/inventory"), "what-if-inventory");
  assert.equal(tabIdForPagePath("/what-if/inventory/shorts"), "what-if-inventory");
  assert.equal(tabIdForPagePath("/what-if/operations"), "what-if-operations");
  assert.equal(tabIdForPagePath("/what-if/operations/backorders"), "what-if-operations");
  assert.equal(tabIdForPagePath("/what-if/purchasing"), "what-if-purchasing");
  assert.equal(tabIdForPagePath("/what-if/purchasing/open-pos"), "what-if-purchasing");
  assert.equal(expandedSectionName("/what-if/invoice"), "Invoice");
  assert.equal(expandedSectionName("/what-if/invoice/overview"), "Invoice");
  assert.equal(expandedSectionName("/what-if/open-orders"), "Open Orders");
  assert.equal(expandedSectionName("/what-if/open-orders/backorders"), "Open Orders");
  assert.equal(expandedSectionName("/what-if/returns"), "Returns");
  assert.equal(expandedSectionName("/what-if/returns/lines"), "Returns");
  assert.equal(expandedSectionName("/what-if/gl"), "GL");
  assert.equal(expandedSectionName("/what-if/gl/cash-flow"), "GL");
  assert.equal(expandedSectionName("/what-if/ar"), "AR");
  assert.equal(expandedSectionName("/what-if/ap"), "AP");
  assert.equal(expandedSectionName("/what-if/inventory"), "Inventory");
  assert.equal(expandedSectionName("/what-if/operations"), "Operations");
  assert.equal(expandedSectionName("/what-if/operations/warehouse"), "Operations");
  assert.equal(expandedSectionName("/what-if/purchasing"), "Purchasing");
  assert.equal(expandedSectionName("/what-if/purchasing/late-inbound"), "Purchasing");
  assert.equal(canAccessTab({ isMaster: false, allowedTabs: ["what-if"] }, "what-if-invoice"), true);
  assert.equal(canAccessTab({ isMaster: false, allowedTabs: ["what-if"] }, "what-if-open-orders"), true);
  assert.equal(canAccessTab({ isMaster: false, allowedTabs: ["what-if"] }, "what-if-returns"), true);
  assert.equal(canAccessTab({ isMaster: false, allowedTabs: ["what-if"] }, "what-if-gl"), true);
  assert.equal(canAccessTab({ isMaster: false, allowedTabs: ["what-if"] }, "what-if-ar"), true);
  assert.equal(canAccessTab({ isMaster: false, allowedTabs: ["what-if"] }, "what-if-ap"), true);
  assert.equal(canAccessTab({ isMaster: false, allowedTabs: ["what-if"] }, "what-if-inventory"), true);
  assert.equal(canAccessTab({ isMaster: false, allowedTabs: ["what-if"] }, "what-if-operations"), true);
  assert.equal(canAccessTab({ isMaster: false, allowedTabs: ["what-if"] }, "what-if-purchasing"), true);
  assert.equal(canAccessTab({ isMaster: false, allowedTabs: ["invoice-dash"] }, "what-if-invoice"), false);
  assert.equal(
    GRANTABLE_TABS.filter(function (tab) {
      return tab.id === "what-if";
    }).length,
    1
  );
  assert.equal(
    GRANTABLE_TABS.filter(function (tab) {
      return (
        tab.id === "what-if-invoice" ||
        tab.id === "what-if-open-orders" ||
        tab.id === "what-if-returns" ||
        tab.id === "what-if-gl" ||
        tab.id === "what-if-ar" ||
        tab.id === "what-if-ap" ||
        tab.id === "what-if-inventory" ||
        tab.id === "what-if-operations" ||
        tab.id === "what-if-purchasing"
      );
    }).length,
    0
  );
});

test("Customer 360 route stays active under the Mike's 360 group", function () {
  assert.equal(tabIdForPagePath("/mikes-360/customer"), MIKES_360_TAB_ID);
  assert.equal(tabIdForPagePath("/mikes-360/customer?customer=1001"), MIKES_360_TAB_ID);
  assert.equal(tabIdForPagePath("/mikes-360/vendor"), MIKES_360_TAB_ID);
  assert.equal(expandedSectionName("/mikes-360/customer"), "Mike's 360");
  assert.equal(expandedSectionName("/mikes-360/salesman"), "Mike's 360");
  const group = navGroupForSectionId(tabIdForPagePath("/mikes-360/customer") || "");
  assert.equal(group && group.name, "Mike's 360");
  const section = navSectionById(MIKES_360_TAB_ID);
  assert.ok(section);
  const paths = (section && section.subtabs ? section.subtabs : []).map(function (tab) {
    return tab.path;
  });
  assert.ok(paths.indexOf("/mikes-360/customer") >= 0);
  assert.equal(navSubtabActive("/mikes-360/customer", "/mikes-360/customer", paths), true);
  assert.equal(navSubtabActive("/mikes-360/vendor", "/mikes-360/customer", paths), false);
});

test("Mike's 360 group follows the existing mikes-360 grant and drops when empty", function () {
  const master = groupByName({ isMaster: true, allowedTabs: [] }, "Mike's 360");
  assert.ok(master);
  assert.deepEqual(
    master &&
      master.sections.map(function (row) {
        return row.id;
      }),
    [MIKES_360_TAB_ID]
  );
  assert.equal(master && master.sections[0].name, "Mike's 360");

  const granted = groupByName({ isMaster: false, allowedTabs: [MIKES_360_TAB_ID] }, "Mike's 360");
  assert.ok(granted);
  assert.equal(granted && granted.sections.length, 1);
  assert.equal(granted && granted.sections[0].name, "Mike's 360");

  const demoAll = groupByName({ isMaster: false, allowedTabs: null }, "Mike's 360");
  assert.ok(demoAll);

  const noGrant = groupNames({ isMaster: false, allowedTabs: ["invoice-dash"] });
  assert.equal(noGrant.indexOf("Mike's 360"), -1);
  assert.ok(noGrant.indexOf("Sales") >= 0);

  const emptyGrants = groupNames({ isMaster: false, allowedTabs: [] });
  assert.equal(emptyGrants.indexOf("Mike's 360"), -1);
  assert.ok(emptyGrants.indexOf("Settings") >= 0);

  assert.equal(canAccessTab({ isMaster: false, allowedTabs: [MIKES_360_TAB_ID] }, MIKES_360_TAB_ID), true);
  assert.equal(canAccessTab({ isMaster: false, allowedTabs: ["invoice-dash"] }, MIKES_360_TAB_ID), false);
  assert.equal(canAccessTab({ isMaster: false, allowedTabs: null }, MIKES_360_TAB_ID), true);
  assert.equal(canAccessTab({ isMaster: true, allowedTabs: [] }, MIKES_360_TAB_ID), true);
});
