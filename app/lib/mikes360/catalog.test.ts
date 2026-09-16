import assert from "node:assert/strict";
import { test } from "node:test";
import { MIKES_360_TYPES, mikes360NavSubtabs, shippedMikes360Types } from "./catalog";

test("Product 360 and Product Line 360 both ship as distinct routes", function () {
  const ids = MIKES_360_TYPES.map(function (row) {
    return row.id;
  });
  assert.ok(ids.indexOf("product") >= 0);
  assert.ok(ids.indexOf("product-line") >= 0);
  const shipped = shippedMikes360Types().map(function (row) {
    return row.id;
  });
  assert.ok(shipped.indexOf("product") >= 0);
  assert.ok(shipped.indexOf("product-line") >= 0);
  const product = MIKES_360_TYPES.filter(function (row) {
    return row.id === "product";
  })[0];
  assert.equal(product.href, "/mikes-360/product");
  const line = MIKES_360_TYPES.filter(function (row) {
    return row.id === "product-line";
  })[0];
  assert.equal(line.href, "/mikes-360/product-line");
  assert.equal(line.shipped, true);
  const nav = mikes360NavSubtabs().map(function (row) {
    return row.path;
  });
  assert.ok(nav.indexOf("/mikes-360/product") >= 0);
  assert.ok(nav.indexOf("/mikes-360/product-line") >= 0);
});
