import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  clipCombinedLabel,
  combinedChartFill,
  combinedChartKey,
  combinedChartLabel,
  combinedCustomerChartLabel,
  combinedProductChartLabel,
  combinedSalesmanChartLabel,
  combinedVendorChartLabel,
  rowTenantTag,
  tenantChartColor,
  tenantChartLegendItems,
  withRowTenant,
} from "./combinedChartLabel";
import { buildDrilldownHref } from "./drilldown";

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
  assert.equal(combinedCustomerChartLabel({ tenant: "cpg", name: "00000001" }), "CPG · 00000001");
  assert.equal(combinedVendorChartLabel({ tenant: "bf", name: "Acme Steel" }), "BF · Acme Steel");
  assert.equal(combinedVendorChartLabel({ name: "Acme Steel" }), "Acme Steel");
  assert.equal(combinedChartKey({ tenant: "cpg" }, "00000001"), "cpg|00000001");
  assert.equal(combinedChartKey({ tenant: "bf" }, "00000001"), "bf|00000001");
  assert.equal(combinedChartKey({}, "00000001"), "00000001");
  assert.notEqual(combinedChartKey({ tenant: "cpg" }, "00000001"), combinedChartKey({ tenant: "bf" }, "00000001"));
});

test("withRowTenant adds tenant only when the row is combined", function () {
  assert.deepEqual(withRowTenant({ metric: "arPaid", customer: "1001" }, { name: "1001" }), {
    metric: "arPaid",
    customer: "1001",
  });
  assert.deepEqual(withRowTenant({ metric: "arPaid", customer: "1001" }, { tenant: "bf", name: "1001" }), {
    metric: "arPaid",
    customer: "1001",
    tenant: "bf",
  });
  assert.equal(rowTenantTag({ tenantTag: "CPG" }), "CPG");
  const combinedHref = buildDrilldownHref(
    withRowTenant({ dash: "ar-open", metric: "arOverdueAmt", customer: "00000001" }, { tenant: "bf" })
  );
  assert.match(combinedHref, /\/ar-ap-dash\/drilldown/);
  assert.match(combinedHref, /tenant=bf/);
  const singleHref = buildDrilldownHref(
    withRowTenant({ dash: "invoice", metric: "invoices", cust: "1001" }, { cust: "1001" })
  );
  assert.match(singleHref, /\/invoice-dash\/drilldown/);
  assert.doesNotMatch(singleHref, /tenant=/);
});

test("clipCombinedLabel keeps the space after · and clips only the body", function () {
  assert.equal(clipCombinedLabel("CPG · NameThatIsQuiteLong", 12), "CPG · NameT…");
  assert.equal(clipCombinedLabel("CPG · Name", 22), "CPG · Name");
  const tight = clipCombinedLabel("CPG · LongCustomerName", 8);
  assert.equal(tight.slice(0, 6), "CPG · ");
  assert.match(tight, /^CPG · /);
  assert.equal(clipCombinedLabel(combinedChartLabel({ tenant: "cpg" }, "NameThatIsQuiteLong"), 12), "CPG · NameT…");
  assert.equal(clipCombinedLabel("ShortNameOnly", 8), "ShortNa…");
  assert.equal(clipCombinedLabel("BF · Widget", 22), "BF · Widget");
});

test("open-order combined charts prefix labels and stamp row tenant on drills", function () {
  const files = [
    "app/open-order-dash/orders/page.tsx",
    "app/open-order-dash/quotes/page.tsx",
    "app/open-order-dash/customer-breakdown/page.tsx",
    "app/open-order-dash/backorders/page.tsx",
  ];
  for (let i = 0; i < files.length; i++) {
    const src = readFileSync(files[i], "utf8");
    assert.match(src, /combinedChartLabel|combinedCustomerChartLabel/, files[i]);
    assert.match(src, /withRowTenant/, files[i]);
  }
  const orders = readFileSync("app/open-order-dash/orders/page.tsx", "utf8");
  assert.match(orders, /branch: row\.branch \|\| row\.label/);
  assert.match(orders, /nameKey="displayLabel"/);
  const quotes = readFileSync("app/open-order-dash/quotes/page.tsx", "utf8");
  assert.match(quotes, /nameKey="displayLabel"/);
  const breakdown = readFileSync("app/open-order-dash/customer-breakdown/page.tsx", "utf8");
  assert.match(breakdown, /combinedCustomerChartLabel/);
  assert.match(breakdown, /clipCombinedLabel/);
  assert.match(breakdown, /customer = String\(row\?\.cust \|\| ""\)\.trim\(\)/);
  assert.doesNotMatch(breakdown, /row\?\.name \|\| ""/);
  const backorders = readFileSync("app/open-order-dash/backorders/page.tsx", "utf8");
  assert.match(backorders, /formatSeasonalSalesmanLabel/);
  assert.match(backorders, /combinedChartLabel/);
  assert.match(backorders, /withRowTenant/);
  assert.match(backorders, /formatWriterLabel/);
  const combinedHref = buildDrilldownHref(
    withRowTenant({ dash: "orders", metric: "openOrders", branch: "DAL" }, { tenant: "bf" })
  );
  assert.match(combinedHref, /tenant=bf/);
  const quoteHref = buildDrilldownHref(
    withRowTenant({ dash: "quotes", metric: "quoted", customer: "1001" }, { tenant: "cpg" })
  );
  assert.match(quoteHref, /tenant=cpg/);
});

test("AR/AP combined charts prefix labels and stamp row tenant on drills", function () {
  const files = [
    "app/ar-ap-dash/open/page.tsx",
    "app/ar-ap-dash/paid/page.tsx",
    "app/ar-ap-dash/ap-payments/page.tsx",
  ];
  for (let i = 0; i < files.length; i++) {
    const src = readFileSync(files[i], "utf8");
    assert.match(src, /combinedCustomerChartLabel|combinedVendorChartLabel/, files[i]);
    assert.match(src, /combinedChartKey/, files[i]);
    assert.match(src, /withRowTenant/, files[i]);
    assert.match(src, /clipCombinedLabel/, files[i]);
  }
  const open = readFileSync("app/ar-ap-dash/open/page.tsx", "utf8");
  assert.match(open, /customer = String\(row\?\.cust \|\| ""\)\.trim\(\)/);
  assert.doesNotMatch(open, /row\?\.name \|\| ""/);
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
  assert.match(src, /withRowTenant/);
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
