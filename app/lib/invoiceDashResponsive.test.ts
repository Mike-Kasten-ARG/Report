import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { formatMoney, formatMoneyCompact, formatMoneyExact } from "./format/display";

function read(rel: string) {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

const INVOICE_KPI_PAGES = [
  "app/invoice-dash/overview/page.tsx",
  "app/invoice-dash/detail/page.tsx",
  "app/invoice-dash/margin/page.tsx",
  "app/invoice-dash/freight/page.tsx",
  "app/invoice-dash/margin-leak/page.tsx",
  "app/invoice-dash/trends/page.tsx",
];

test("Invoice Dash KPIs use signed minus from the shared display layer, not accounting", function () {
  assert.equal(formatMoney(-36.61), "-$36.61");
  assert.equal(formatMoneyExact(-36.61), "-$36.61");
  assert.equal(String(formatMoney(-36.61)).indexOf("$-"), -1);
  assert.equal(formatMoneyCompact(97271139.23), "$97.27M");

  for (let i = 0; i < INVOICE_KPI_PAGES.length; i++) {
    const src = read(INVOICE_KPI_PAGES[i]);
    assert.equal(src.indexOf('formatMoneyExact(') >= 0 || src.indexOf("formatMoney(") >= 0, true, INVOICE_KPI_PAGES[i]);
    assert.equal(src.indexOf('"accounting"'), -1, INVOICE_KPI_PAGES[i]);
    assert.equal(src.indexOf("formatSignedMoney"), -1, INVOICE_KPI_PAGES[i]);
    assert.equal(src.indexOf("hermes-b2b"), -1, INVOICE_KPI_PAGES[i]);
    assert.equal(src.indexOf("NTE_"), -1, INVOICE_KPI_PAGES[i]);
    assert.equal(src.indexOf("ALTER TABLE"), -1, INVOICE_KPI_PAGES[i]);
  }
});

test("Invoice Overview cards abbreviate money and expose exact on hover", function () {
  const page = read("app/invoice-dash/overview/page.tsx");
  const card = read("app/components/KPICard.tsx");
  assert.equal(page.indexOf("formatMoneyCompact") >= 0, true);
  assert.equal(page.indexOf("exactValue={exactMoney") >= 0, true);
  assert.equal(page.indexOf("overflow-x-auto"), -1);
  assert.equal(page.indexOf("min-w-max"), -1);
  assert.equal(page.indexOf("ResponsiveBarStrip") >= 0, true);
  assert.equal(page.indexOf("CategoryBarChart") >= 0, true);
  assert.equal(card.indexOf("whitespace-nowrap") >= 0, true);
  assert.equal(card.indexOf("tabular-nums") >= 0, true);
  assert.equal(card.indexOf("break-words"), -1);
  assert.equal(card.indexOf("exactValue") >= 0, true);
});

test("Invoice Dash charts share density helpers and do not force a horizontal scroll on CSS bars", function () {
  const density = read("app/lib/charts/density.ts");
  const strip = read("app/components/charts/ResponsiveBarStrip.tsx");
  const category = read("app/components/charts/CategoryBarChart.tsx");
  const detail = read("app/invoice-dash/detail/page.tsx");
  assert.equal(density.indexOf("export function xTickInterval") >= 0, true);
  assert.equal(density.indexOf("export function clipChartLabel") >= 0, true);
  assert.equal(strip.indexOf("overflow-hidden") >= 0, true);
  assert.equal(strip.indexOf("flex-1") >= 0, true);
  assert.equal(strip.indexOf("min-w-max"), -1);
  assert.equal(category.indexOf("useChartDensity") >= 0, true);
  assert.equal(detail.indexOf("overflow-x-auto"), -1);
  assert.equal(detail.indexOf("ResponsiveBarStrip") >= 0, true);
});
