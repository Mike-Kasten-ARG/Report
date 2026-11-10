import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildCustomerVariancePayload,
  buildVarianceSoftness,
  customer360VarianceApiHref,
  customerVariancePeriod,
  customerVarianceToneClass,
  defaultVarianceSort,
  filterVarianceRows,
  rollupVarianceProductLines,
  shapeVarianceRow,
  softnessFromVariancePayload,
  sortVarianceRows,
  tableOverflowsHorizontally,
  VARIANCE_OVERFLOW_HINT,
  varianceDelta,
  varianceListFootnote,
  varianceListTitle,
  varianceRowsForView,
  varianceDirection,
  variancePct,
} from "./customerVariance";
import { crmAccountVarianceApiHref } from "../crm/accountsRoutes";

test("variance math matches scorecard: pct null when prior is 0", function () {
  assert.equal(varianceDelta(120, 100), 20);
  assert.equal(varianceDelta(80, 100), -20);
  assert.equal(variancePct(120, 100), 20);
  assert.equal(variancePct(80, 100), -20);
  assert.equal(variancePct(50, 0), null);
  assert.equal(variancePct(0, 0), null);
  assert.equal(varianceDirection(-12), "down");
  assert.equal(varianceDirection(12), "up");
  assert.equal(varianceDirection(0), "flat");
});

test("period labels are YTD vs prior-year YTD with calendar dates", function () {
  const ytd = customerVariancePeriod(null, null, new Date("2026-09-18T16:00:00Z"));
  assert.equal(ytd.vsLabel, "LYTD");
  assert.equal(ytd.currentKind, "YTD");
  assert.equal(ytd.ytdStart, "2026-01-01");
  assert.equal(ytd.ytdEnd, "2026-09-18");
  assert.equal(ytd.lytdStart, "2025-01-01");
  assert.equal(ytd.lytdEnd, "2025-09-18");
  assert.equal(ytd.currentLabel, "YTD Jan 1, 2026 – Sep 18, 2026");
  assert.equal(ytd.priorLabel, "Prior-year YTD Jan 1, 2025 – Sep 18, 2025");
});

test("sidebar month uses MTD vs prior-year MTD labels", function () {
  const mtd = customerVariancePeriod(2026, 9, new Date("2026-09-18T16:00:00Z"));
  assert.equal(mtd.vsLabel, "LMTD");
  assert.equal(mtd.currentKind, "MTD");
  assert.equal(mtd.currentLabel, "MTD Sep 1, 2026 – Sep 18, 2026");
  assert.equal(mtd.priorLabel, "Prior-year MTD Sep 1, 2025 – Sep 18, 2025");
});

test("default sort puts the biggest dollar downs first", function () {
  const rows = [
    shapeVarianceRow({ key: "up", label: "Up", ytd: 150, lytd: 100, productLine: "A" }),
    shapeVarianceRow({ key: "down-big", label: "Big down", ytd: 10, lytd: 100, productLine: "B" }),
    shapeVarianceRow({ key: "down-small", label: "Small down", ytd: 90, lytd: 100, productLine: "A" }),
  ].sort(defaultVarianceSort);
  assert.equal(rows[0].key, "down-big");
  assert.equal(rows[1].key, "down-small");
  assert.equal(rows[2].key, "up");
});

test("product-line rollup and tone filter stay local to customer variance", function () {
  const payload = buildCustomerVariancePayload({
    customer: "1001",
    customerName: "Acme",
    invoices: 4,
    period: customerVariancePeriod(2026, null, new Date("2026-09-18T16:00:00Z")),
    products: [
      { product: "SKU-1", description: "Wire", productLine: "WIRE", ytd: 20, lytd: 100 },
      { product: "SKU-2", description: "More wire", productLine: "WIRE", ytd: 10, lytd: 40 },
      { product: "SKU-3", description: "Pipe", productLine: "PIPE", ytd: 80, lytd: 50 },
    ],
  });
  assert.equal(payload.source, "invoice-line-ext");
  assert.equal(payload.customerTotal.ytd, 110);
  assert.equal(payload.customerTotal.lytd, 190);
  assert.equal(payload.customerTotal.delta, -80);
  assert.equal(payload.customerTotal.pct, -42.1);
  assert.equal(payload.customerTotal.direction, "down");
  assert.equal(payload.customerTotal.invoices, 4);
  assert.equal(payload.products[0].sku, "SKU-1");
  assert.equal(payload.products[0].direction, "down");
  const downs = filterVarianceRows(payload.products, "down");
  assert.equal(downs.length, 2);
  const lines = rollupVarianceProductLines(payload.products);
  assert.equal(lines[0].productLine, "WIRE");
  assert.equal(lines[0].delta, -110);
  assert.equal(lines[1].productLine, "PIPE");
  assert.equal(lines[1].direction, "up");
  const byPct = sortVarianceRows(payload.products, "pct", "asc");
  assert.ok((byPct[0].pct || 0) <= (byPct[1].pct || 0));
  assert.equal(varianceListTitle("product", "down"), "Products they are down on");
  assert.equal(varianceListTitle("product", "up"), "Products they are up on");
  assert.equal(varianceListTitle("line", "up"), "Product lines they are up on");
  assert.equal(varianceListTitle("product", "all"), "Products");
  assert.equal(varianceListFootnote("down", false), "Top downs first · click headers to sort");
  assert.equal(varianceListFootnote("up", false), "Top ups first · click headers to sort");
  const ups = varianceRowsForView(payload.products, "up", null, "asc");
  assert.ok(ups.length > 0);
  assert.ok(ups[0].delta >= ups[ups.length - 1].delta);
});

test("softness summary keeps the worst-down product line next to the total", function () {
  const payload = buildCustomerVariancePayload({
    customer: "1001",
    customerName: "Acme",
    invoices: 3,
    period: customerVariancePeriod(2026, null, new Date("2026-09-18T16:00:00Z")),
    products: [
      { product: "SKU-1", description: "Wire", productLine: "WIRE", ytd: 20, lytd: 100 },
      { product: "SKU-2", description: "Pipe", productLine: "PIPE", ytd: 80, lytd: 50 },
    ],
  });
  const softness = softnessFromVariancePayload(payload);
  assert.equal(softness.direction, "down");
  assert.equal(softness.topDownLine && softness.topDownLine.label, "WIRE");
  assert.equal(softness.linesDown, 1);
  const fromLines = buildVarianceSoftness({
    customer: "1001",
    period: payload.period,
    lines: [
      { productLine: "WIRE", ytd: 20, lytd: 100 },
      { productLine: "PIPE", ytd: 80, lytd: 50 },
    ],
  });
  assert.equal(fromLines.delta, softness.delta);
  assert.equal(fromLines.topDownLine && fromLines.topDownLine.label, "WIRE");
});

test("account total stays on invoice headers when the SKU list is capped", function () {
  const products = [];
  for (let i = 0; i < 5; i++) {
    products.push({
      product: "SKU-" + i,
      description: "Item " + i,
      productLine: i < 2 ? "DOWN" : "UP",
      ytd: i < 2 ? 10 : 1000,
      lytd: i < 2 ? 500 : 100,
    });
  }
  const payload = buildCustomerVariancePayload({
    customer: "0000238",
    customerName: "NET POWER",
    invoices: 4,
    period: customerVariancePeriod(2026, null, new Date("2026-10-21T16:00:00Z")),
    products: products,
    productLimit: 2,
    account: { ytd: 1194624.67, lytd: 2188322, invoices: 1013 },
    lineTotals: { ytd: 2020, lytd: 1200, invoices: 1009 },
    productLine: "",
    priceGroup: "",
  });
  assert.equal(payload.customerTotal.ytd, 1194624.67);
  assert.equal(payload.customerTotal.invoices, 1013);
  assert.equal(payload.customerTotal.pct, -45.4);
  assert.equal(payload.products.length, 2);
  assert.equal(payload.coverage.lineYtd, 2020);
  assert.equal(payload.coverage.lineInvoices, 1009);
  assert.equal(payload.coverage.excludedInvoices, 4);
  assert.ok(payload.coverage.omittedYtd !== 0);
  assert.equal(payload.coverage.skuShown, 2);
  assert.equal(payload.coverage.skuRows, 5);
});

test("API hrefs stay on customer-360 / CRM account — not /api/invoice/variance", function () {
  assert.equal(customer360VarianceApiHref("1001"), "/api/mikes-360/customers/1001/variance");
  assert.equal(customer360VarianceApiHref("Acme / East"), "/api/mikes-360/customers/Acme%20%2F%20East/variance");
  assert.equal(crmAccountVarianceApiHref("a1b2"), "/api/crm/accounts/a1b2/variance");
  assert.ok(customer360VarianceApiHref("1001").indexOf("/api/invoice/") < 0);
  assert.ok(crmAccountVarianceApiHref("a1").indexOf("/api/invoice/") < 0);
});

test("variance downs use alert-critical ink and the SKU table fits or cards on small screens", function () {
  assert.equal(customerVarianceToneClass("down"), "text-alert-critical");
  assert.equal(customerVarianceToneClass("up"), "text-alert-ok");
  assert.equal(customerVarianceToneClass("flat"), "text-m-text-muted");
  assert.equal(VARIANCE_OVERFLOW_HINT, "Scroll sideways for more columns");
  assert.equal(tableOverflowsHorizontally({ scrollWidth: 700, clientWidth: 529 }), true);
  assert.equal(tableOverflowsHorizontally({ scrollWidth: 529, clientWidth: 529 }), false);
  assert.equal(tableOverflowsHorizontally({ scrollWidth: 530, clientWidth: 529 }), false);
  assert.equal(tableOverflowsHorizontally({ scrollWidth: 531, clientWidth: 529 }), true);
  assert.equal(tableOverflowsHorizontally(null), false);
  const src = readFileSync(join(process.cwd(), "app/components/mikes360/CustomerVarianceSection.tsx"), "utf8");
  const cards = src.slice(src.indexOf('data-testid="variance-cards"'), src.indexOf("hidden md:block"));
  assert.match(src, /customerVarianceToneClass/);
  assert.match(src, /data-testid="variance-cards"/);
  assert.match(src, /min-\[100rem\]:grid-cols-2/);
  assert.match(src, /hidden md:block/);
  assert.match(src, /VARIANCE_OVERFLOW_HINT/);
  assert.match(cards, /money\(row\.lytd\)/);
  assert.match(cards, /priorLabel/);
  assert.match(cards, /row\.productLine/);
  assert.equal(src.indexOf("hidden lg:table-cell"), -1);
  assert.equal(src.indexOf("min-w-[40rem]"), -1);
  assert.equal(src.indexOf("text-red-400"), -1);
  assert.equal(src.indexOf("xl:grid-cols-2"), -1);
  assert.match(src, /overflows \? "\. " \+ VARIANCE_OVERFLOW_HINT/);
  assert.match(src, /overflows \? <p className="text-\[11px\] text-m-text-muted mt-2">\{VARIANCE_OVERFLOW_HINT\}<\/p>/);
  assert.match(src, /ro\.observe\(el\)/);
  assert.match(src, /el\.querySelector\("table"\)/);
  assert.match(src, /if \(table\) ro\.observe\(table\)/);
});
