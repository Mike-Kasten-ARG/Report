import test from "node:test";
import assert from "node:assert/strict";
import {
  COLLECTIONS_HOME_HREF,
  isBareProductPath,
  isCollectionsPath,
  isCrmPath,
  isMasterOnlyAppPath,
  productFromPath,
  PRODUCTS,
  visibleProductFromPath,
  visibleProducts,
} from "./products";
import { expandedSectionName, NAV_SECTIONS, tabIdForPagePath } from "./nav/tabs";
import { homeTiles } from "./nav/home";

test("product catalog is BI, CRM, and Collections with masterOnly on CRM and Collections", function () {
  const flags: Record<string, boolean> = {};
  for (let i = 0; i < PRODUCTS.length; i++) {
    flags[PRODUCTS[i].id] = !!PRODUCTS[i].masterOnly;
  }
  assert.equal(flags.bi, false);
  assert.equal(flags.crm, true);
  assert.equal(flags.collections, true);
  assert.deepEqual(
    PRODUCTS.map(function (p) {
      return { id: p.id, href: p.href };
    }),
    [
      { id: "bi", href: "/" },
      { id: "crm", href: "/crm" },
      { id: "collections", href: COLLECTIONS_HOME_HREF },
    ]
  );
});

test("non-master switcher is BI-only", function () {
  assert.deepEqual(
    visibleProducts(false).map(function (p) {
      return p.id;
    }),
    ["bi"]
  );
  assert.equal(visibleProductFromPath("/crm", false).id, "bi");
  assert.equal(visibleProductFromPath("/collections/homepage", false).id, "bi");
});

test("master switcher includes CRM and MCubed Collections", function () {
  assert.deepEqual(
    visibleProducts(true).map(function (p) {
      return p.id;
    }),
    ["bi", "crm", "collections"]
  );
  assert.equal(visibleProductFromPath("/crm", true).id, "crm");
  assert.equal(visibleProductFromPath("/collections/homepage", true).id, "collections");
});

test("productFromPath maps collections and CRM; every other route is BI", function () {
  assert.equal(productFromPath("/collections/homepage").id, "collections");
  assert.equal(productFromPath("/collections").id, "collections");
  assert.equal(productFromPath("/collections/").id, "collections");
  assert.equal(productFromPath("/crm").id, "crm");
  assert.equal(productFromPath("/crm/future").id, "crm");
  assert.equal(productFromPath("/").id, "bi");
  assert.equal(productFromPath("/invoice-dash/overview").id, "bi");
  assert.equal(productFromPath("/login").id, "bi");
});

test("master-only path helper covers pages and APIs without wiring a second gate", function () {
  assert.equal(isMasterOnlyAppPath("/crm"), true);
  assert.equal(isMasterOnlyAppPath("/collections/homepage"), true);
  assert.equal(isMasterOnlyAppPath("/api/collections/tasks"), true);
  assert.equal(isMasterOnlyAppPath("/api/crm"), true);
  assert.equal(isMasterOnlyAppPath("/"), false);
  assert.equal(isMasterOnlyAppPath("/invoice-dash"), false);
  assert.equal(isMasterOnlyAppPath("/api/orders"), false);
});

test("Collections and CRM are not grantable BI sidebar tabs", function () {
  assert.equal(isCollectionsPath("/collections/homepage"), true);
  assert.equal(isCollectionsPath("/"), false);
  assert.equal(isCrmPath("/crm"), true);
  assert.equal(isBareProductPath("/login"), true);
  assert.equal(isBareProductPath("/crm"), true);
  assert.equal(isBareProductPath("/collections/homepage"), false);
  assert.equal(tabIdForPagePath("/collections/homepage"), null);
  assert.equal(tabIdForPagePath("/collections"), null);
  assert.equal(tabIdForPagePath("/crm"), null);
  assert.equal(expandedSectionName("/collections/homepage"), "");
  assert.equal(expandedSectionName("/crm"), "");
  const ids = NAV_SECTIONS.map(function (section) {
    return section.id;
  });
  assert.equal(ids.indexOf("collections"), -1);
  assert.equal(ids.indexOf("crm"), -1);
  assert.equal(
    homeTiles({ isMaster: true, allowedTabs: [] }).some(function (tile) {
      return tile.id === "collections" || tile.href === COLLECTIONS_HOME_HREF || tile.id === "crm";
    }),
    false
  );
});
