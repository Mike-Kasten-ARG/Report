import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PRODUCT_ACCESS_IDS } from "./auth/productAccess";
import {
  CYCLE_COUNT_BODY,
  CYCLE_COUNT_HEADING,
  CYCLE_COUNT_HREF,
  CYCLE_COUNT_PRODUCT_NAME,
  COMING_SOON_HEADING,
  TRUCK_ROUTING_BODY,
  TRUCK_ROUTING_HREF,
  TRUCK_ROUTING_PRODUCT_NAME,
} from "./comingSoon";
import {
  isBareProductPath,
  isLoginMasterOnlyPath,
  PRODUCTS,
  productFromPath,
  productsForSession,
  sessionCanAccessProductPath,
} from "./products";

const root = process.cwd();

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

/** Import-only `requireMasterPage` is not enough — the layout must await the call before render. */
function layoutAwaitsMasterGateBeforeRender(src: string, label: string) {
  const call = src.search(/await requireMasterPage\s*\(/);
  const render = src.search(/return children/);
  assert.ok(call >= 0, label + " must call await requireMasterPage(");
  assert.ok(render >= 0, label + " must return children");
  assert.ok(call < render, label + " must await requireMasterPage( before rendering");
}

const COMING_SOON_FILES = [
  "app/components/ComingSoonPage.tsx",
  "app/cycle-count/layout.tsx",
  "app/cycle-count/page.tsx",
  "app/truck-routing/layout.tsx",
  "app/truck-routing/page.tsx",
  "app/lib/comingSoon.ts",
  "app/lib/auth/requireMasterPage.ts",
];

test("Coming Soon copy matches the CRM placeholder tone", function () {
  assert.equal(CYCLE_COUNT_HREF, "/cycle-count");
  assert.equal(TRUCK_ROUTING_HREF, "/truck-routing");
  assert.equal(CYCLE_COUNT_PRODUCT_NAME, "Ask Mike Cycle Count");
  assert.equal(TRUCK_ROUTING_PRODUCT_NAME, "Ask Mike Truck Routing");
  assert.equal(COMING_SOON_HEADING, "Coming soon");
  assert.equal(CYCLE_COUNT_HEADING, "BRB");
  assert.equal(CYCLE_COUNT_BODY, "Be right back.");
  assert.match(TRUCK_ROUTING_BODY, /dedicated Truck Routing product is on the way/);
  assert.match(TRUCK_ROUTING_BODY, /own sign-in/);
  assert.match(TRUCK_ROUTING_BODY, /this page is a placeholder/);
});

test("master sees Coming Soon switcher entries; non-master does not", function () {
  assert.deepEqual(
    productsForSession({ isMaster: true }).map(function (p) {
      return p.id;
    }),
    ["bi", "crm", "collections", "service", "cycle-count", "truck-routing"]
  );
  assert.deepEqual(
    productsForSession({ isMaster: false, allowedProducts: ["bi", "crm", "collections"] }).map(function (p) {
      return p.id;
    }),
    ["bi", "crm", "collections"]
  );
  assert.equal(sessionCanAccessProductPath({ isMaster: true }, CYCLE_COUNT_HREF), true);
  assert.equal(sessionCanAccessProductPath({ isMaster: true }, TRUCK_ROUTING_HREF), true);
  assert.equal(sessionCanAccessProductPath({ isMaster: false, allowedProducts: ["bi", "crm"] }, CYCLE_COUNT_HREF), false);
  assert.equal(
    sessionCanAccessProductPath({ isMaster: false, allowedProducts: ["bi", "crm"] }, TRUCK_ROUTING_HREF),
    false
  );
  assert.equal(productFromPath(CYCLE_COUNT_HREF).chrome, "app");
  assert.equal(productFromPath(TRUCK_ROUTING_HREF).chrome, "app");
  assert.equal(isBareProductPath(CYCLE_COUNT_HREF), false);
  assert.equal(isBareProductPath(TRUCK_ROUTING_HREF), false);
});

test("Coming Soon pages reuse the CRM placeholder copy and theme tokens", function () {
  const shell = read("app/components/ComingSoonPage.tsx");
  const cyclePage = read("app/cycle-count/page.tsx");
  const truckPage = read("app/truck-routing/page.tsx");
  assert.doesNotMatch(shell, /ProductSwitcher/);
  assert.match(shell, /heading/);
  assert.match(shell, /COMING_SOON_HEADING/);
  assert.match(shell, /text-m-accent/);
  assert.match(shell, /text-m-text/);
  assert.match(shell, /text-m-text-muted/);
  assert.match(shell, /bg-m-accent-2\/20/);
  assert.match(shell, /bg-m-accent\/15/);
  assert.doesNotMatch(shell, /text-white/);
  assert.match(cyclePage, /ComingSoonPage/);
  assert.match(cyclePage, /CYCLE_COUNT_PRODUCT_NAME/);
  assert.match(cyclePage, /CYCLE_COUNT_HEADING/);
  assert.match(truckPage, /ComingSoonPage/);
  assert.match(truckPage, /TRUCK_ROUTING_PRODUCT_NAME/);
  assert.doesNotMatch(truckPage, /CYCLE_COUNT_HEADING/);
  const cycleLayout = read("app/cycle-count/layout.tsx");
  assert.match(cycleLayout, /CYCLE_COUNT_HEADING/);
  assert.doesNotMatch(cycleLayout, /Coming soon/);
});

test("Coming Soon routes are server-gated with requireMasterPage, not UI-hide only", function () {
  const cycleLayout = read("app/cycle-count/layout.tsx");
  const truckLayout = read("app/truck-routing/layout.tsx");
  const middleware = read("middleware.ts");
  const gate = read("app/lib/auth/requireMasterPage.ts");
  const masterSettings = read("app/master-settings/layout.tsx");
  layoutAwaitsMasterGateBeforeRender(cycleLayout, "app/cycle-count/layout.tsx");
  layoutAwaitsMasterGateBeforeRender(truckLayout, "app/truck-routing/layout.tsx");
  assert.doesNotMatch(cycleLayout, /requireProductPage/);
  assert.doesNotMatch(truckLayout, /requireProductPage/);
  assert.match(middleware, /isLoginMasterOnlyPath/);
  const excludes = read("e2e/combined/screens/excludes.ts");
  assert.match(excludes, /path: "\/cycle-count"/);
  assert.match(excludes, /path: "\/truck-routing"/);
  assert.match(excludes, /master-only Coming Soon shell/);
  assert.match(gate, /masterPageDenyHref/);
  assert.match(gate, /redirect\("\/login"\)|return "\/login"/);
  assert.match(gate, /return "\/"/);
  assert.match(masterSettings, /redirect\("\/login"\)/);
  assert.match(masterSettings, /redirect\("\/"\)/);
  assert.equal(isLoginMasterOnlyPath(CYCLE_COUNT_HREF), true);
  assert.equal(isLoginMasterOnlyPath(TRUCK_ROUTING_HREF), true);
  assert.equal(isLoginMasterOnlyPath("/crm"), false);
});

test("Coming Soon products are not tenant entitlements and stay off PRODUCT_ACCESS_IDS", function () {
  assert.deepEqual(PRODUCT_ACCESS_IDS.slice(), ["bi", "crm", "collections"]);
  const ids = PRODUCTS.map(function (p) {
    return p.id;
  });
  assert.equal(ids.indexOf("cycle-count") >= 0, true);
  assert.equal(ids.indexOf("truck-routing") >= 0, true);
  const accessIds = PRODUCT_ACCESS_IDS.slice();
  assert.equal(accessIds.indexOf("cycle-count"), -1);
  assert.equal(accessIds.indexOf("truck-routing"), -1);
  const store = read("app/lib/auth/productAccess.ts");
  const sql = read("app/lib/auth/productAccess.sql");
  assert.doesNotMatch(store, /cycle-count|truck-routing/);
  assert.doesNotMatch(sql, /cycle-count|truck-routing/);
});

test("Coming Soon files do not touch NTE tables, Hermes, or env vars", function () {
  for (let i = 0; i < COMING_SOON_FILES.length; i++) {
    const src = read(COMING_SOON_FILES[i]);
    assert.doesNotMatch(src, /NTE_/);
    assert.doesNotMatch(src, /hermes/i);
    assert.doesNotMatch(src, /process\.env/);
    assert.doesNotMatch(src, /ALTER TABLE|CREATE TABLE|DATABASE_URL/);
  }
});
