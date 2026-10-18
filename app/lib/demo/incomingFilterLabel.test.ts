import test from "node:test";
import assert from "node:assert/strict";
import {
  displayFilterLabel,
  incomingDimensionLabels,
  incomingFilterLabel,
  incomingFilterLabels,
  incomingRequestLabel,
} from "./incomingFilterLabel";

test("incomingFilterLabel skips empty and all", function () {
  const params = new URLSearchParams("vendor=RIDGE-43C2&productLine=all&customer=");
  assert.equal(incomingFilterLabel(params, "vendor"), "RIDGE-43C2");
  assert.equal(incomingFilterLabel(params, "productLine"), null);
  assert.equal(incomingFilterLabel(params, "customer"), null);
  assert.equal(incomingFilterLabel(params, "missing"), null);
});

test("displayFilterLabel prefers the inbound alias over a decoded warehouse name", function () {
  assert.equal(displayFilterLabel("RIDGE-43C2", "ALL STAR LIGHTING"), "RIDGE-43C2");
  assert.equal(displayFilterLabel(null, "ALL STAR LIGHTING"), "ALL STAR LIGHTING");
  assert.equal(displayFilterLabel("all", "ALL STAR LIGHTING"), "ALL STAR LIGHTING");
  assert.equal(displayFilterLabel(null, null), null);
});

test("incoming dimension labels keep the raw product-line and price-group params", function () {
  const params = new URLSearchParams("productLine=VALE-3F9A&priceGroup=KEEL-1111");
  const dims = incomingDimensionLabels(params);
  assert.equal(dims.productLine, "VALE-3F9A");
  assert.equal(dims.priceGroup, "KEEL-1111");
  assert.equal(incomingFilterLabels(params, ["product", "prod"]), null);
  assert.equal(incomingRequestLabel(new Request("http://local.test/x?sku=VALE-AAAA"), "sku"), "VALE-AAAA");
});
