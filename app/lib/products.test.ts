import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  COLLECTIONS_LANDING_HREF,
  isBareProductPath,
  isCollectionsPath,
  isCrmPath,
  isLoginMasterOnlyPath,
  isMasterOnlyAppPath,
  productFromPath,
  PRODUCTS,
  productsForSession,
  sessionCanAccessProductPath,
  sessionIsMaster,
} from "./products";
import { CYCLE_COUNT_HREF, TRUCK_ROUTING_HREF } from "./comingSoon";
import {
  productSwitcherJsxClipsMenu,
  productSwitcherJsxTags,
  productSwitcherRootClass,
} from "./productSwitcherChrome";
import { expandedSectionName, NAV_SECTIONS, tabIdForPagePath } from "./nav/tabs";

test("product catalog is Ask Mike BI plus master-only CRM and Collections", function () {
  assert.deepEqual(
    PRODUCTS.map(function (p) {
      return {
        id: p.id,
        label: p.label,
        description: p.description,
        href: p.href,
        masterOnly: !!p.masterOnly,
        loginMasterOnly: !!p.loginMasterOnly,
      };
    }),
    [
      {
        id: "bi",
        label: "Ask Mike BI",
        description: "Business intelligence",
        href: "/",
        masterOnly: false,
        loginMasterOnly: false,
      },
      {
        id: "crm",
        label: "Ask Mike CRM",
        description: "CRM",
        href: "/crm",
        masterOnly: true,
        loginMasterOnly: false,
      },
      {
        id: "collections",
        label: "Ask Mike Collections",
        description: "Collections",
        href: COLLECTIONS_LANDING_HREF,
        masterOnly: true,
        loginMasterOnly: false,
      },
      {
        id: "cycle-count",
        label: "Ask Mike Cycle Count",
        description: "Coming soon",
        href: CYCLE_COUNT_HREF,
        masterOnly: false,
        loginMasterOnly: true,
      },
      {
        id: "truck-routing",
        label: "Ask Mike Truck Routing",
        description: "Coming soon",
        href: TRUCK_ROUTING_HREF,
        masterOnly: false,
        loginMasterOnly: true,
      },
    ]
  );
});

test("productFromPath uses pathPrefixes so new products can be added without a switcher rewrite", function () {
  assert.equal(productFromPath("/crm").id, "crm");
  assert.equal(productFromPath("/crm/").id, "crm");
  assert.equal(productFromPath("/crm/homepage").id, "crm");
  assert.equal(productFromPath("/crm/contacts").id, "crm");
  assert.equal(productFromPath("/crm/accounts").id, "crm");
  assert.equal(productFromPath("/crm/accounts/abc").id, "crm");
  assert.equal(productFromPath("/crm/contacts").id, "crm");
  assert.equal(productFromPath("/crm/prospects").id, "crm");
  assert.equal(productFromPath("/crm/prospects/p-1").id, "crm");
  assert.equal(productFromPath("/crm/opportunities").id, "crm");
  assert.equal(productFromPath("/crm/opportunities/dash").id, "crm");
  assert.equal(productFromPath("/crm/opportunities/opp-1").id, "crm");
  assert.equal(productFromPath("/crm/quotes").id, "crm");
  assert.equal(productFromPath("/crm/quotes/Q057475").id, "crm");
  assert.equal(productFromPath("/crm/orders/361064").id, "crm");
  assert.equal(productFromPath("/crm/activity").id, "crm");
  assert.equal(productFromPath("/crm/today").id, "crm");
  assert.equal(productFromPath("/crm/field").id, "crm");
  assert.equal(productFromPath("/crm/route").id, "crm");
  assert.equal(productFromPath("/crm/audit").id, "crm");
  assert.equal(productFromPath("/collections").id, "collections");
  assert.equal(productFromPath("/collections/homepage").id, "collections");
  assert.equal(productFromPath("/collections/task-list").id, "collections");
  assert.equal(productFromPath("/collections/letters").id, "collections");
  assert.equal(productFromPath("/collections/over-promise").id, "collections");
  assert.equal(productFromPath("/collections/letter-types").id, "collections");
  assert.equal(productFromPath("/collections/letterhead").id, "collections");
  assert.equal(productFromPath("/collections/notes").id, "collections");
  assert.equal(productFromPath("/collections/queue").id, "collections");
  assert.equal(productFromPath("/").id, "bi");
  assert.equal(productFromPath("/bi").id, "bi");
  assert.equal(productFromPath("/invoice-dash/overview").id, "bi");
  assert.equal(productFromPath("/login").id, "bi");
  assert.equal(productFromPath(CYCLE_COUNT_HREF).id, "cycle-count");
  assert.equal(productFromPath(CYCLE_COUNT_HREF + "/future").id, "cycle-count");
  assert.equal(productFromPath(TRUCK_ROUTING_HREF).id, "truck-routing");
  assert.equal(productFromPath(TRUCK_ROUTING_HREF + "/future").id, "truck-routing");
  assert.equal(isBareProductPath("/crm"), true);
  assert.equal(isBareProductPath("/crm/homepage"), true);
  assert.equal(isBareProductPath("/crm/accounts"), true);
  assert.equal(isBareProductPath("/crm/contacts"), true);
  assert.equal(isBareProductPath("/crm/prospects"), true);
  assert.equal(isBareProductPath("/crm/opportunities"), true);
  assert.equal(isBareProductPath("/crm/quotes"), true);
  assert.equal(isBareProductPath("/crm/quotes/Q057475"), true);
  assert.equal(isBareProductPath("/crm/orders/361064"), true);
  assert.equal(isBareProductPath("/crm/activity"), true);
  assert.equal(isBareProductPath("/crm/today"), true);
  assert.equal(isBareProductPath("/crm/field"), true);
  assert.equal(isBareProductPath("/crm/route"), true);
  assert.equal(isBareProductPath("/crm/audit"), true);
  assert.equal(isBareProductPath("/collections"), false);
  assert.equal(isBareProductPath("/collections/homepage"), false);
  assert.equal(isBareProductPath("/collections/task-list"), false);
  assert.equal(isBareProductPath("/collections/letters"), false);
  assert.equal(isBareProductPath("/collections/letter-types"), false);
  assert.equal(isBareProductPath("/collections/letterhead"), false);
  assert.equal(isBareProductPath("/collections/notes"), false);
  assert.equal(isBareProductPath("/invoice-dash"), false);
  assert.equal(isBareProductPath(CYCLE_COUNT_HREF), true);
  assert.equal(isBareProductPath(TRUCK_ROUTING_HREF), true);
});

test("productsForSession lists every product for master and BI-only by default for others", function () {
  assert.deepEqual(
    productsForSession({ isMaster: false }).map(function (p) {
      return p.id;
    }),
    ["bi"]
  );
  assert.deepEqual(
    productsForSession({ isMaster: true }).map(function (p) {
      return p.id;
    }),
    ["bi", "crm", "collections", "cycle-count", "truck-routing"]
  );
  assert.deepEqual(
    productsForSession({ is_master: true }).map(function (p) {
      return p.id;
    }),
    ["bi", "crm", "collections", "cycle-count", "truck-routing"]
  );
  assert.deepEqual(
    productsForSession(null).map(function (p) {
      return p.id;
    }),
    ["bi"]
  );
  assert.equal(sessionIsMaster({ isMaster: true }), true);
  assert.equal(sessionIsMaster({ is_master: true }), true);
  assert.equal(sessionIsMaster({ isMaster: false }), false);
  assert.equal(sessionIsMaster(undefined), false);
  assert.deepEqual(
    productsForSession({ isMaster: false, forceDemo: true }).map(function (p) {
      return p.id;
    }),
    ["bi", "crm", "collections"]
  );
  assert.equal(isLoginMasterOnlyPath(CYCLE_COUNT_HREF), true);
  assert.equal(isLoginMasterOnlyPath(TRUCK_ROUTING_HREF), true);
  assert.equal(isLoginMasterOnlyPath("/crm"), false);
  assert.equal(sessionCanAccessProductPath({ isMaster: true }, CYCLE_COUNT_HREF), true);
  assert.equal(sessionCanAccessProductPath({ isMaster: true }, TRUCK_ROUTING_HREF), true);
  assert.equal(sessionCanAccessProductPath({ isMaster: false, allowedProducts: ["bi", "crm"] }, CYCLE_COUNT_HREF), false);
  assert.equal(sessionCanAccessProductPath({ isMaster: false, allowedProducts: ["bi", "crm"] }, TRUCK_ROUTING_HREF), false);
});

test("master-only path helper covers CRM and Collections pages and APIs", function () {
  assert.equal(isMasterOnlyAppPath("/crm"), true);
  assert.equal(isMasterOnlyAppPath("/crm/homepage"), true);
  assert.equal(isMasterOnlyAppPath("/crm/future"), true);
  assert.equal(isMasterOnlyAppPath("/crm/accounts"), true);
  assert.equal(isMasterOnlyAppPath("/crm/accounts/abc"), true);
  assert.equal(isMasterOnlyAppPath("/crm/contacts"), true);
  assert.equal(isMasterOnlyAppPath("/crm/prospects"), true);
  assert.equal(isMasterOnlyAppPath("/crm/prospects/p-1"), true);
  assert.equal(isMasterOnlyAppPath("/crm/opportunities"), true);
  assert.equal(isMasterOnlyAppPath("/crm/activity"), true);
  assert.equal(isMasterOnlyAppPath("/crm/today"), true);
  assert.equal(isMasterOnlyAppPath("/crm/field"), true);
  assert.equal(isMasterOnlyAppPath("/crm/route"), true);
  assert.equal(isMasterOnlyAppPath("/crm/audit"), true);
  assert.equal(isMasterOnlyAppPath("/api/crm"), true);
  assert.equal(isMasterOnlyAppPath("/api/crm/accounts"), true);
  assert.equal(isMasterOnlyAppPath("/api/crm/contacts"), true);
  assert.equal(isMasterOnlyAppPath("/api/crm/contacts/1"), true);
  assert.equal(isMasterOnlyAppPath("/api/crm/prospects"), true);
  assert.equal(isMasterOnlyAppPath("/api/crm/prospects/p-1"), true);
  assert.equal(isMasterOnlyAppPath("/crm/quotes"), true);
  assert.equal(isMasterOnlyAppPath("/api/crm/opportunities"), true);
  assert.equal(isMasterOnlyAppPath("/api/crm/quotes"), true);
  assert.equal(isMasterOnlyAppPath("/api/crm/activity"), true);
  assert.equal(isMasterOnlyAppPath("/api/crm/audit"), true);
  assert.equal(isMasterOnlyAppPath("/collections"), true);
  assert.equal(isMasterOnlyAppPath("/collections/homepage"), true);
  assert.equal(isMasterOnlyAppPath("/collections/task-list"), true);
  assert.equal(isMasterOnlyAppPath("/collections/letters"), true);
  assert.equal(isMasterOnlyAppPath("/collections/letter-types"), true);
  assert.equal(isMasterOnlyAppPath("/collections/letterhead"), true);
  assert.equal(isMasterOnlyAppPath("/collections/over-promise"), true);
  assert.equal(isMasterOnlyAppPath("/api/collections"), true);
  assert.equal(isMasterOnlyAppPath("/api/collections/tasks"), true);
  assert.equal(isMasterOnlyAppPath("/api/collections/aging"), true);
  assert.equal(isMasterOnlyAppPath("/api/collections/aging/customers"), true);
  assert.equal(isMasterOnlyAppPath("/api/collections/aging/buckets"), true);
  assert.equal(isMasterOnlyAppPath("/api/collections/aging/invoices"), true);
  assert.equal(isMasterOnlyAppPath("/api/collections/letters"), true);
  assert.equal(isMasterOnlyAppPath("/api/collections/letter-types"), true);
  assert.equal(isMasterOnlyAppPath("/api/collections/letters/assign"), true);
  assert.equal(isMasterOnlyAppPath("/api/collections/letters/pdf"), true);
  assert.equal(isMasterOnlyAppPath("/api/collections/letters/history"), true);
  assert.equal(isMasterOnlyAppPath("/api/collections/letters/blast-email"), true);
  assert.equal(isMasterOnlyAppPath("/api/collections/letters/sends"), true);
  assert.equal(isMasterOnlyAppPath("/api/collections/letters/sends/bounce"), true);
  assert.equal(isMasterOnlyAppPath("/api/collections/chase-pause"), true);
  assert.equal(isMasterOnlyAppPath("/api/collections/promises"), true);
  assert.equal(isMasterOnlyAppPath("/api/collections/promises/summary"), true);
  assert.equal(isMasterOnlyAppPath("/api/collections/notes"), true);
  assert.equal(isMasterOnlyAppPath("/api/collections/manager-strip"), true);
  assert.equal(isMasterOnlyAppPath("/api/collections/over-promise"), true);
  assert.equal(isMasterOnlyAppPath("/api/collections/customer-logos"), true);
  assert.equal(isMasterOnlyAppPath("/api/collections/letterhead"), true);
  assert.equal(isMasterOnlyAppPath("/"), false);
  assert.equal(isMasterOnlyAppPath("/invoice-dash"), false);
  assert.equal(isMasterOnlyAppPath("/api/orders"), false);
  assert.equal(isMasterOnlyAppPath("/master-settings"), false);
  assert.equal(isMasterOnlyAppPath(CYCLE_COUNT_HREF), false);
  assert.equal(isMasterOnlyAppPath(TRUCK_ROUTING_HREF), false);
});

test("CRM and Collections are not BI sidebar tabs", function () {
  assert.equal(isCrmPath("/crm"), true);
  assert.equal(isCrmPath("/crm/homepage"), true);
  assert.equal(isCrmPath("/crm/future"), true);
  assert.equal(isCrmPath("/crm/accounts"), true);
  assert.equal(isCrmPath("/crm/contacts"), true);
  assert.equal(isCrmPath("/crm/prospects"), true);
  assert.equal(isCrmPath("/crm/opportunities"), true);
  assert.equal(isCrmPath("/crm/quotes"), true);
  assert.equal(isCrmPath("/crm/activity"), true);
  assert.equal(isCrmPath("/crm/today"), true);
  assert.equal(isCrmPath("/crm/field"), true);
  assert.equal(isCrmPath("/crm/route"), true);
  assert.equal(isCrmPath("/crm/audit"), true);
  assert.equal(isCrmPath("/"), false);
  assert.equal(isCrmPath("/invoice-dash"), false);
  assert.equal(isCollectionsPath("/collections"), true);
  assert.equal(isCollectionsPath("/collections/homepage"), true);
  assert.equal(isCollectionsPath("/collections/task-list"), true);
  assert.equal(isCollectionsPath("/collections/letters"), true);
  assert.equal(isCollectionsPath("/collections/letter-types"), true);
  assert.equal(isCollectionsPath("/collections/letterhead"), true);
  assert.equal(isCollectionsPath("/collections/over-promise"), true);
  assert.equal(tabIdForPagePath("/crm"), null);
  assert.equal(tabIdForPagePath("/crm/accounts"), null);
  assert.equal(tabIdForPagePath("/crm/contacts"), null);
  assert.equal(tabIdForPagePath("/crm/prospects"), null);
  assert.equal(tabIdForPagePath("/crm/activity"), null);
  assert.equal(tabIdForPagePath("/crm/today"), null);
  assert.equal(tabIdForPagePath("/crm/field"), null);
  assert.equal(tabIdForPagePath("/crm/route"), null);
  assert.equal(tabIdForPagePath("/crm/audit"), null);
  assert.equal(tabIdForPagePath("/collections"), null);
  assert.equal(tabIdForPagePath("/collections/homepage"), null);
  assert.equal(tabIdForPagePath("/collections/task-list"), null);
  assert.equal(tabIdForPagePath("/collections/letters"), null);
  assert.equal(tabIdForPagePath("/collections/letter-types"), null);
  assert.equal(tabIdForPagePath("/collections/letterhead"), null);
  assert.equal(tabIdForPagePath("/collections/over-promise"), null);
  assert.equal(expandedSectionName("/crm"), "");
  assert.equal(expandedSectionName("/crm/accounts"), "");
  assert.equal(expandedSectionName("/crm/contacts"), "");
  assert.equal(expandedSectionName("/crm/activity"), "");
  assert.equal(expandedSectionName("/crm/audit"), "");
  assert.equal(expandedSectionName("/collections"), "");
  assert.equal(expandedSectionName("/collections/homepage"), "");
  assert.equal(expandedSectionName("/collections/task-list"), "");
  assert.equal(expandedSectionName("/collections/letters"), "");
  assert.equal(expandedSectionName("/collections/letter-types"), "");
  assert.equal(expandedSectionName("/collections/letterhead"), "");
  assert.equal(expandedSectionName("/collections/over-promise"), "");
  const ids = NAV_SECTIONS.map(function (section) {
    return section.id;
  });
  assert.equal(ids.indexOf("crm"), -1);
  assert.equal(ids.indexOf("collections"), -1);
  assert.equal(ids.indexOf("cycle-count"), -1);
  assert.equal(ids.indexOf("truck-routing"), -1);
  assert.equal(tabIdForPagePath(CYCLE_COUNT_HREF), null);
  assert.equal(tabIdForPagePath(TRUCK_ROUTING_HREF), null);
});

test("logo product switcher menu is not clipped by Demo toggle chrome", function () {
  const root = process.cwd();
  const switcher = readFileSync(join(root, "app/components/ProductSwitcher.tsx"), "utf8");
  const sidebar = readFileSync(join(root, "app/components/Sidebar.tsx"), "utf8");
  const crm = readFileSync(join(root, "app/components/CrmChrome.tsx"), "utf8");
  const collections = readFileSync(join(root, "app/components/CollectionsShell.tsx"), "utf8");
  const comingSoon = readFileSync(join(root, "app/components/ComingSoonPage.tsx"), "utf8");
  const chromeFiles = [sidebar, crm, collections, comingSoon];

  assert.match(switcher, /productSwitcherRootClass/);
  assert.match(switcher, /aria-haspopup="menu"/);
  assert.match(switcher, /role="menu"/);
  assert.match(switcher, /aria-label="Products"/);
  assert.match(switcher, /data-testid="product-switcher-menu"/);
  assert.doesNotMatch(switcher, /NTE_|ALTER TABLE|hermes/i);

  assert.equal(
    productSwitcherRootClass("min-w-0 flex-1 overflow-hidden", false),
    "relative min-w-0 overflow-visible z-10 min-w-0 flex-1"
  );
  assert.equal(
    productSwitcherRootClass("min-w-0 max-w-[11rem] overflow-hidden sm:max-w-none", true),
    "relative min-w-0 overflow-visible z-[90] min-w-0 max-w-[11rem] sm:max-w-none"
  );

  for (let i = 0; i < chromeFiles.length; i++) {
    const tags = productSwitcherJsxTags(chromeFiles[i]);
    assert.ok(tags.length > 0, "expected ProductSwitcher in chrome " + i);
    for (let j = 0; j < tags.length; j++) {
      assert.equal(productSwitcherJsxClipsMenu(tags[j]), false, tags[j]);
    }
  }

  assert.match(sidebar, /DemoSidebarSlot/);
  assert.match(collections, /DemoSidebarSlot/);
  assert.doesNotMatch(sidebar, /showLabels \? <DemoChromeCluster/);
  assert.doesNotMatch(collections, /showLabels \? <DemoChromeCluster/);
});
