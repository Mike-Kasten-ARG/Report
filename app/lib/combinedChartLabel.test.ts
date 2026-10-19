import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  combinedChartFill,
  combinedChartLabel,
  combinedCustomerChartLabel,
  combinedProductChartLabel,
  combinedSalesmanChartLabel,
  tenantChartColor,
  tenantChartLegendItems,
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
  assert.equal(combinedSalesmanChartLabel({ salesman: "MAYER ELLEN" }), "MAYER ELLEN");
  assert.equal(
    combinedSalesmanChartLabel({ tenantTag: "cpg", salesman: "MAYER ELLEN" }),
    "CPG · MAYER ELLEN"
  );
  assert.equal(
    combinedSalesmanChartLabel({ tenantTag: "bf", salesman: "ELLEN MAYES" }),
    "BF · ELLEN MAYES"
  );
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
    assert.match(src, /combinedChartFill/, files[i]);
    assert.match(src, /TenantChartLegend/, files[i]);
  }
});

test("Invoice overview salesman charts use combined labels like Top bars", function () {
  const src = readFileSync("app/invoice-dash/overview/page.tsx", "utf8");
  assert.match(src, /combinedSalesmanChartLabel/);
  assert.match(src, /combinedChartFill/);
  assert.match(src, /TenantChartLegend/);
});

test("combined chart data carries a stable tenant color; single-tenant data does not", function () {
  const fallback = "#c2185b";
  assert.equal(tenantChartColor("cpg"), tenantChartColor("CPG"));
  assert.equal(tenantChartColor("bf"), tenantChartColor("BF"));
  assert.notEqual(tenantChartColor("cpg"), tenantChartColor("bf"));
  assert.equal(tenantChartColor(""), null);
  assert.equal(combinedChartFill({ name: "Acme" }, fallback), fallback);
  assert.equal(combinedChartFill({ tenantTag: "cpg" }, fallback), tenantChartColor("cpg"));
  assert.equal(combinedChartFill({ tenantTag: "bf" }, fallback), tenantChartColor("bf"));
  assert.deepEqual(tenantChartLegendItems([{ name: "Acme" }]), []);
  const legend = tenantChartLegendItems([{ tenantTag: "bf" }, { tenantTag: "cpg" }, { tenantTag: "bf" }]);
  assert.equal(legend.length, 2);
  assert.equal(legend[0].tag, "bf");
  assert.equal(legend[1].tag, "cpg");
  assert.equal(legend[0].color, tenantChartColor("bf"));
  assert.equal(legend[1].color, tenantChartColor("cpg"));
});
