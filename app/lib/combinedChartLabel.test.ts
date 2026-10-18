import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  combinedChartLabel,
  combinedCustomerChartLabel,
  combinedProductChartLabel,
} from "./combinedChartLabel";

test("combined chart labels prefix tenant tag; single-tenant stays unchanged", function () {
  assert.equal(combinedCustomerChartLabel({ name: "Acme", cust: "0001677" }), "Acme");
  assert.equal(
    combinedCustomerChartLabel({ tenantTag: "cpg", cust: "0001677", name: "Name" }),
    "CPG · 0001677 Name"
  );
  assert.equal(
    combinedCustomerChartLabel({ tenantTag: "bf", cust: "0001677", name: "0001677 Name" }),
    "BF · 0001677 Name"
  );
  assert.equal(combinedProductChartLabel({ product: "SKU-1" }), "SKU-1");
  assert.equal(combinedProductChartLabel({ tenantTag: "cpg", product: "SKU-1" }), "CPG · SKU-1");
  assert.equal(combinedChartLabel({ tenantTag: "bf" }, "Widget"), "BF · Widget");
  assert.equal(combinedChartLabel({}, "Widget"), "Widget");
});

test("Top Customers / Top Products charts use combined labels in the UI", function () {
  const files = [
    "app/invoice-dash/top-products/page.tsx",
    "app/invoice-dash/bottom-products/page.tsx",
    "app/invoice-dash/margin/page.tsx",
  ];
  for (let i = 0; i < files.length; i++) {
    const src = readFileSync(files[i], "utf8");
    assert.match(src, /combinedCustomerChartLabel|combinedProductChartLabel/, files[i]);
  }
});
