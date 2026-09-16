import test from "node:test";
import assert from "node:assert/strict";
import {
  COLLECTIONS_HOME_HREF,
  isBareProductPath,
  isCollectionsPath,
  isCrmPath,
  productFromPath,
  PRODUCTS,
} from "./products";
import { expandedSectionName, NAV_SECTIONS, tabIdForPagePath } from "./nav/tabs";
import { homeTiles } from "./nav/home";

test("product catalog is BI, Collections, and CRM in one switcher", function () {
  assert.deepEqual(
    PRODUCTS.map(function (p) {
      return { id: p.id, href: p.href };
    }),
    [
      { id: "bi", href: "/" },
      { id: "collections", href: COLLECTIONS_HOME_HREF },
      { id: "crm", href: "/crm" },
    ]
  );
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
