import test from "node:test";
import assert from "node:assert/strict";
import {
  isBareProductPath,
  isCrmPath,
  productFromPath,
  PRODUCTS,
  productsForSession,
  sessionIsMaster,
} from "./products";
import { expandedSectionName, NAV_SECTIONS, tabIdForPagePath } from "./nav/tabs";

test("product catalog is an extensible list with BI home plus master-only CRM", function () {
  assert.deepEqual(
    PRODUCTS.map(function (p) {
      return { id: p.id, label: p.label, href: p.href, masterOnly: !!p.masterOnly };
    }),
    [
      { id: "bi", label: "MCubed BI", href: "/", masterOnly: false },
      { id: "crm", label: "MCubed CRM", href: "/crm", masterOnly: true },
    ]
  );
});

test("productFromPath uses pathPrefixes so new products can be added without a switcher rewrite", function () {
  assert.equal(productFromPath("/crm").id, "crm");
  assert.equal(productFromPath("/crm/").id, "crm");
  assert.equal(productFromPath("/").id, "bi");
  assert.equal(productFromPath("/invoice-dash/overview").id, "bi");
  assert.equal(productFromPath("/login").id, "bi");
  assert.equal(isBareProductPath("/crm"), true);
  assert.equal(isBareProductPath("/invoice-dash"), false);
});

test("productsForSession hides masterOnly entries unless isMaster / is_master", function () {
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
    ["bi", "crm"]
  );
  assert.deepEqual(
    productsForSession({ is_master: true }).map(function (p) {
      return p.id;
    }),
    ["bi", "crm"]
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
});

test("CRM is not a BI sidebar tab and is not tenant-permissioned", function () {
  assert.equal(isCrmPath("/crm"), true);
  assert.equal(isCrmPath("/crm/future"), true);
  assert.equal(isCrmPath("/"), false);
  assert.equal(isCrmPath("/invoice-dash"), false);
  assert.equal(tabIdForPagePath("/crm"), null);
  assert.equal(expandedSectionName("/crm"), "");
  const ids = NAV_SECTIONS.map(function (section) {
    return section.id;
  });
  assert.equal(ids.indexOf("crm"), -1);
});
