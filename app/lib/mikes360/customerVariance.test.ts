import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  buildCustomerVariancePayload,
  buildVarianceSoftness,
  capVarianceRowsByDirection,
  customer360VarianceApiHref,
  customerVariancePeriod,
  customerVarianceToneClass,
  defaultVarianceSort,
  filterVarianceRows,
  rollupVarianceProductLines,
  shapeVarianceRow,
  softnessFromVariancePayload,
  sortVarianceRows,
  sortVarianceRowsByAbsDelta,
  tableOverflowsHorizontally,
  VARIANCE_OVERFLOW_HINT,
  varianceDelta,
  varianceListFootnote,
  varianceListTitle,
  variancePayloadRowsForTone,
  varianceRowsForView,
  varianceTabChipLabel,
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
  assert.equal(varianceListFootnote("all", false), "Biggest $ change first · click headers to sort");
  assert.equal(varianceTabChipLabel("all", 12, 12), "All (12)");
  assert.equal(varianceTabChipLabel("all", 400, 1418), "All (400 of 1,418)");
  assert.equal(varianceTabChipLabel("down", 400, 700), "Down (400 of 700)");
  assert.equal(varianceTabChipLabel("up", 400, 700), "Up (400 of 700)");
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
  assert.equal(payload.customerTotal.products, 5);
  assert.equal(payload.coverage.skuDown, 2);
  assert.equal(payload.coverage.skuUp, 3);
  assert.equal(payload.products.length, 2);
  assert.equal(filterVarianceRows(payload.products, "up").length, 2);
  assert.equal(variancePayloadRowsForTone(payload, "down").length, 2);
  assert.equal(variancePayloadRowsForTone(payload, "up").length, 2);
  assert.equal(varianceTabChipLabel("all", payload.products.length, payload.coverage.skuRows), "All (2 of 5)");
  assert.equal(payload.coverage.lineYtd, 2020);
  assert.equal(payload.coverage.lineInvoices, 1009);
  assert.equal(payload.coverage.excludedInvoices, 4);
  assert.ok(payload.coverage.omittedYtd !== 0);
  assert.equal(payload.coverage.skuShown, 2);
  assert.equal(payload.coverage.skuRows, 5);
  assert.ok(payload.coverage.skuShown < payload.coverage.skuRows);
});

test("down-heavy accounts keep Up SKUs after the 400-row cap (BI-07 / CRM-02)", function () {
  const products = [];
  for (let i = 0; i < 420; i++) {
    products.push({
      product: "DOWN-" + i,
      description: "Down " + i,
      productLine: "WIRE",
      ytd: 10,
      lytd: 100 + i,
    });
  }
  for (let i = 0; i < 30; i++) {
    products.push({
      product: "UP-" + i,
      description: "Up " + i,
      productLine: "PIPE",
      ytd: 80 + i * 10,
      lytd: 10,
    });
  }
  const payload = buildCustomerVariancePayload({
    customer: "0000189",
    customerName: "M.R. Electric",
    invoices: 40,
    period: customerVariancePeriod(2026, null, new Date("2026-09-18T16:00:00Z")),
    products: products,
    productLimit: 400,
  });
  assert.equal(payload.customerTotal.products, 450);
  assert.equal(payload.coverage.skuRows, 450);
  assert.equal(payload.coverage.skuDown, 420);
  assert.equal(payload.coverage.skuUp, 30);
  assert.ok(payload.products.length <= 400);
  assert.equal(payload.products.length, 400);
  assert.equal(payload.coverage.skuShown, 400);
  assert.ok(payload.coverage.skuShown < payload.coverage.skuRows);
  const downsFirst = sortVarianceRows(
    products.map(function (row) {
      return shapeVarianceRow({
        key: String(row.product),
        label: String(row.product),
        sku: String(row.product),
        productLine: String(row.productLine),
        ytd: row.ytd,
        lytd: row.lytd,
      });
    })
  );
  assert.equal(filterVarianceRows(downsFirst.slice(0, 400), "up").length, 0);
  assert.equal(variancePayloadRowsForTone(payload, "all").length, 400);
  assert.equal(variancePayloadRowsForTone(payload, "down").length, 400);
  const ups = varianceRowsForView(variancePayloadRowsForTone(payload, "up"), "up");
  assert.equal(ups.length, 30);
  assert.equal(ups[0].sku, "UP-29");
  const linesUp = filterVarianceRows(payload.productLines, "up");
  assert.equal(linesUp.length, 1);
  assert.equal(linesUp[0].productLine, "PIPE");
  const softness = softnessFromVariancePayload(payload);
  assert.equal(softness.productsDown, 420);
  assert.equal(softness.linesDown, 1);
  assert.equal(filterVarianceRows(payload.upProducts || [], "up").length, 30);
  const capped = capVarianceRowsByDirection(downsFirst, 400);
  assert.equal(capped.skuDown, 420);
  assert.equal(capped.skuUp, 30);
  assert.equal(capped.all.length, 400);
  assert.equal(capped.down.length, 400);
  assert.equal(capped.up.length, 30);
});

test("All tab stays at 400 while Up still lists growth SKUs (BI-07 / CRM-02)", function () {
  const products = [];
  for (let i = 0; i < 420; i++) {
    products.push({
      product: "DOWN-" + i,
      description: "Down " + i,
      productLine: "WIRE",
      ytd: 10,
      lytd: 100 + i,
    });
  }
  for (let i = 0; i < 30; i++) {
    products.push({
      product: "GROWTH-" + i,
      description: "Growth " + i,
      productLine: "PIPE",
      ytd: 200 + i * 10,
      lytd: 10,
    });
  }
  const payload = buildCustomerVariancePayload({
    customer: "0000189",
    customerName: "M.R. Electric",
    invoices: 40,
    period: customerVariancePeriod(2026, null, new Date("2026-09-18T16:00:00Z")),
    products: products,
    productLimit: 400,
  });
  const allRows = variancePayloadRowsForTone(payload, "all");
  const upRows = variancePayloadRowsForTone(payload, "up");
  assert.ok(allRows.length <= 400);
  assert.equal(allRows.length, 400);
  assert.ok(filterVarianceRows(allRows, "up").length >= 1);
  assert.equal(upRows.length, 30);
  assert.ok(upRows.some(function (row) { return row.sku === "GROWTH-29"; }));
  assert.equal(payload.customerTotal.products, 450);
  assert.equal(payload.coverage.skuDown, 420);
  assert.equal(softnessFromVariancePayload(payload).productsDown, 420);
  assert.ok(payload.coverage.skuShown < payload.coverage.skuRows);
});

test("All tab caps 1,418 SKUs at 400 by |delta|; growth SKUs rank in All; Down and Up keep 400", function () {
  const products = [];
  for (let i = 0; i < 700; i++) {
    products.push({
      product: "DOWN-" + i,
      description: "Down " + i,
      productLine: "WIRE",
      ytd: 10,
      lytd: 510 + i,
    });
  }
  for (let i = 0; i < 700; i++) {
    products.push({
      product: "UP-" + i,
      description: "Up " + i,
      productLine: "PIPE",
      ytd: 810 + i,
      lytd: 10,
    });
  }
  for (let i = 0; i < 18; i++) {
    products.push({
      product: "FLAT-" + i,
      description: "Flat " + i,
      productLine: "MISC",
      ytd: 50,
      lytd: 50,
    });
  }
  assert.equal(products.length, 1418);
  const payload = buildCustomerVariancePayload({
    customer: "0000189",
    customerName: "M.R. Electric",
    invoices: 80,
    period: customerVariancePeriod(2026, null, new Date("2026-09-18T16:00:00Z")),
    products: products,
    productLimit: 400,
  });
  const allRows = variancePayloadRowsForTone(payload, "all");
  const downRows = variancePayloadRowsForTone(payload, "down");
  const upRows = variancePayloadRowsForTone(payload, "up");
  const growthInAll = filterVarianceRows(allRows, "up").length;
  const allChip = varianceTabChipLabel("all", allRows.length, payload.coverage.skuRows);
  const downChip = varianceTabChipLabel("down", downRows.length, payload.coverage.skuDown);
  const upChip = varianceTabChipLabel("up", upRows.length, payload.coverage.skuUp);
  console.log(
    [
      "Variance tab counts — 1,418 SKUs (700 down / 700 up / 18 flat), cap 400",
      "  tab   returned  expected  of_header  chip",
      "  All   " + allRows.length + "       400       " + payload.customerTotal.products + "       " + allChip,
      "  Down  " + downRows.length + "       400       " + payload.coverage.skuDown + "        " + downChip,
      "  Up    " + upRows.length + "       400       " + payload.coverage.skuUp + "        " + upChip,
      "  All first=" +
        allRows[0].sku +
        " delta=" +
        allRows[0].delta +
        "  last=" +
        allRows[allRows.length - 1].sku +
        " delta=" +
        allRows[allRows.length - 1].delta,
      "  growth SKUs in All=" + growthInAll,
    ].join("\n")
  );
  assert.equal(payload.customerTotal.products, 1418);
  assert.equal(payload.coverage.skuRows, 1418);
  assert.equal(payload.coverage.skuDown, 700);
  assert.equal(payload.coverage.skuUp, 700);
  assert.equal(allRows.length, 400);
  assert.equal(downRows.length, 400);
  assert.equal(upRows.length, 400);
  assert.equal(payload.coverage.skuShown, 400);
  assert.equal(allRows[0].sku, "UP-699");
  assert.equal(allRows[0].delta, 1499);
  assert.equal(allRows[399].sku, "UP-350");
  assert.equal(allRows[399].delta, 1150);
  assert.ok(growthInAll >= 1);
  assert.equal(growthInAll, 350);
  assert.equal(allChip, "All (400 of 1,418)");
  assert.equal(downChip, "Down (400 of 700)");
  assert.equal(upChip, "Up (400 of 700)");
  const byAbs = sortVarianceRowsByAbsDelta(
    products.map(function (row) {
      return shapeVarianceRow({
        key: String(row.product),
        label: String(row.product),
        sku: String(row.product),
        productLine: String(row.productLine),
        ytd: row.ytd,
        lytd: row.lytd,
      });
    })
  );
  assert.equal(allRows[0].sku, byAbs[0].sku);
  for (let i = 0; i < allRows.length; i++) {
    assert.equal(allRows[i].sku, byAbs[i].sku);
    if (i > 0) assert.ok(Math.abs(allRows[i - 1].delta) >= Math.abs(allRows[i].delta));
  }
  assert.equal(downRows[0].sku, "DOWN-699");
  assert.ok(upRows[0].delta >= upRows[upRows.length - 1].delta);
  assert.equal(upRows[0].sku, "UP-699");
});

test("API hrefs stay on customer-360 / CRM account — not /api/invoice/variance", function () {
  assert.equal(customer360VarianceApiHref("1001"), "/api/mikes-360/customers/1001/variance");
  assert.equal(customer360VarianceApiHref("Acme / East"), "/api/mikes-360/customers/Acme%20%2F%20East/variance");
  assert.equal(crmAccountVarianceApiHref("a1b2"), "/api/crm/accounts/a1b2/variance");
  assert.ok(customer360VarianceApiHref("1001").indexOf("/api/invoice/") < 0);
  assert.ok(crmAccountVarianceApiHref("a1").indexOf("/api/invoice/") < 0);
});

test("Customer 360, CRM account, and CRM opportunity share the same variance table", function () {
  const files = [
    "app/mikes-360/customer/page.tsx",
    "app/crm/accounts/[id]/page.tsx",
    "app/crm/opportunities/[id]/page.tsx",
  ];
  for (let i = 0; i < files.length; i++) {
    const src = readFileSync(join(process.cwd(), files[i]), "utf8");
    assert.match(src, /CustomerVarianceSection/);
  }
  const table = readFileSync(join(process.cwd(), "app/components/mikes360/CustomerVarianceSection.tsx"), "utf8");
  assert.match(table, /varianceRowsForView/);
  assert.match(table, /downRows=\{data\.downProducts\}/);
  assert.match(table, /upRows=\{data\.upProducts\}/);
  assert.match(table, /varianceTabChipLabel/);
  assert.match(table, /allTotal=\{data\.coverage \? data\.coverage\.skuRows/);
  assert.match(table, /skuShown < coverage\.skuRows/);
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
