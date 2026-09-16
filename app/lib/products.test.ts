import test from "node:test";
import assert from "node:assert/strict";
import { isCrmPath, productFromPath, PRODUCTS } from "./products";
import { expandedSectionName, NAV_SECTIONS, tabIdForPagePath } from "./nav/tabs";

test("product catalog is BI home plus CRM placeholder", function () {
  assert.deepEqual(
    PRODUCTS.map(function (p) {
      return { id: p.id, href: p.href };
    }),
    [
      { id: "bi", href: "/" },
      { id: "crm", href: "/crm" },
    ]
  );
});

test("productFromPath maps /crm to CRM and every BI route to BI", function () {
  assert.equal(productFromPath("/crm").id, "crm");
  assert.equal(productFromPath("/crm/").id, "crm");
  assert.equal(productFromPath("/").id, "bi");
  assert.equal(productFromPath("/invoice-dash/overview").id, "bi");
  assert.equal(productFromPath("/login").id, "bi");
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
