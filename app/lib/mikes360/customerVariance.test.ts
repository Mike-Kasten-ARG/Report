import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  CUSTOMER_VARIANCE_PRODUCT_DISPLAY_LIMIT,
  buildCustomerVariancePayload,
  buildVarianceSoftness,
  customer360VarianceApiHref,
  customerVariancePeriod,
  defaultVarianceSort,
  displayVarianceRows,
  filterVarianceRows,
  rollupVarianceProductLines,
  shapeVarianceRow,
  softnessFromVariancePayload,
  sortVarianceRows,
  varianceDelta,
  varianceDirection,
  variancePct,
  varianceToneCounts,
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

test("tone filter runs on the full SKU set before the display row limit", function () {
  const products: { product: string; description: string; productLine: string; ytd: number; lytd: number }[] = [];
  for (let i = 0; i < 430; i++) {
    products.push({
      product: "DOWN-" + String(i + 1),
      description: "Down " + String(i + 1),
      productLine: "WIRE",
      ytd: 10,
      lytd: 100 + i,
    });
  }
  for (let i = 0; i < 30; i++) {
    products.push({
      product: "UP-" + String(i + 1),
      description: "Up " + String(i + 1),
      productLine: "PIPE",
      ytd: 80 + i,
      lytd: 50,
    });
  }
  const payload = buildCustomerVariancePayload({
    customer: "0000189",
    customerName: "M.R. Electric",
    invoices: 12,
    period: customerVariancePeriod(2026, null, new Date("2026-09-18T16:00:00Z")),
    products: products,
  });
  assert.equal(payload.customerTotal.products, 460);
  assert.equal(payload.products.length, 460);
  const counts = varianceToneCounts(payload.products);
  assert.equal(counts.all, 460);
  assert.equal(counts.down, 430);
  assert.equal(counts.up, 30);
  const upShown = displayVarianceRows(payload.products, { tone: "up" });
  assert.equal(upShown.length, 30);
  assert.equal(upShown[0].direction, "up");
  const downShown = displayVarianceRows(payload.products, { tone: "down" });
  assert.equal(downShown.length, CUSTOMER_VARIANCE_PRODUCT_DISPLAY_LIMIT);
  assert.equal(downShown[0].direction, "down");
  const allShown = displayVarianceRows(payload.products, { tone: "all" });
  assert.equal(allShown.length, CUSTOMER_VARIANCE_PRODUCT_DISPLAY_LIMIT);
  const upLines = displayVarianceRows(payload.productLines, { tone: "up", limit: null });
  assert.ok(upLines.length >= 1);
  assert.equal(upLines[0].productLine, "PIPE");
});

test("explicit productLimit still slices, but display helper recovers ups from a full list", function () {
  const products = [];
  for (let i = 0; i < 5; i++) {
    products.push({ product: "D-" + i, productLine: "A", ytd: 1, lytd: 20 + i });
  }
  products.push({ product: "U-1", productLine: "B", ytd: 40, lytd: 10 });
  const sliced = buildCustomerVariancePayload({
    customer: "1001",
    period: customerVariancePeriod(2026, null, new Date("2026-09-18T16:00:00Z")),
    products: products,
    productLimit: 5,
  });
  assert.equal(sliced.products.length, 5);
  assert.equal(filterVarianceRows(sliced.products, "up").length, 0);
  const full = buildCustomerVariancePayload({
    customer: "1001",
    period: sliced.period,
    products: products,
  });
  assert.equal(displayVarianceRows(full.products, { tone: "up" }).length, 1);
});

test("Customer 360 and CRM account variance tables share displayVarianceRows", function () {
  const section = readFileSync(join(process.cwd(), "app/components/mikes360/CustomerVarianceSection.tsx"), "utf8");
  assert.match(section, /displayVarianceRows/);
  assert.match(section, /varianceToneCounts/);
  assert.doesNotMatch(section, /filterVarianceRows\(rows,\s*tone\)/);
  const crm = readFileSync(join(process.cwd(), "app/crm/accounts/[id]/page.tsx"), "utf8");
  const mike = readFileSync(join(process.cwd(), "app/mikes-360/customer/page.tsx"), "utf8");
  assert.match(crm, /CustomerVarianceSection/);
  assert.match(mike, /CustomerVarianceSection/);
});

test("API hrefs stay on customer-360 / CRM account — not /api/invoice/variance", function () {
  assert.equal(customer360VarianceApiHref("1001"), "/api/mikes-360/customers/1001/variance");
  assert.equal(customer360VarianceApiHref("Acme / East"), "/api/mikes-360/customers/Acme%20%2F%20East/variance");
  assert.equal(crmAccountVarianceApiHref("a1b2"), "/api/crm/accounts/a1b2/variance");
  assert.ok(customer360VarianceApiHref("1001").indexOf("/api/invoice/") < 0);
  assert.ok(crmAccountVarianceApiHref("a1").indexOf("/api/invoice/") < 0);
});
