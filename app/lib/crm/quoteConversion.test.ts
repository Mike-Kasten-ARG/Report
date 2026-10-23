import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  averageNumber,
  buildQuoteConversionIntel,
  closedWinRatePct,
  compactQuoteConversionForAsk,
  conversionEmptyReason,
  conversionRatePct,
  emptyQuoteConversionIntel,
  emptyWarehouseQuoteSummary,
  formatConversionPct,
  formatDaysToConvert,
  mapQuoteConversion,
  medianNumber,
  orderValueHint,
  timeToConvertHint,
} from "./quoteConversion";
import { daysBetweenInformDates, mapWarehouseQuote } from "./quoteTruthModel";

const here = dirname(fileURLToPath(import.meta.url));

test("conversion rates stay null on an empty book and 0% when quotes exist", function () {
  assert.equal(conversionRatePct(0, 0), null);
  assert.equal(conversionRatePct(0, 10), 0);
  assert.equal(conversionRatePct(3, 10), 30);
  assert.equal(closedWinRatePct(0, 0), null);
  assert.equal(closedWinRatePct(4, 1), 80);
  assert.equal(formatConversionPct(null), "—");
  assert.equal(formatConversionPct(30), "30.0%");
});

test("days between Inform dates skip missing or inverted pairs", function () {
  assert.equal(daysBetweenInformDates("01/02/2025", "01/05/2025"), 3);
  assert.equal(daysBetweenInformDates("2025-01-02", "2025-01-02"), 0);
  assert.equal(daysBetweenInformDates("", "01/05/2025"), null);
  assert.equal(daysBetweenInformDates("01/10/2025", "01/05/2025"), null);
  assert.equal(formatDaysToConvert(null), "—");
  assert.equal(formatDaysToConvert(1), "1 day");
  assert.equal(formatDaysToConvert(4.5), "4.5 days");
  assert.equal(medianNumber([1, 8, 3]), 3);
  assert.equal(medianNumber([2, 4]), 3);
  assert.equal(medianNumber([]), null);
  assert.equal(averageNumber([2, 4, 6]), 4);
});

test("SO $ and days stay blank when the extract or dates are missing — not silent zeros", function () {
  const empty = buildQuoteConversionIntel({ total: 0, open: 0, expired: 0, converted: 0 });
  assert.equal(empty.conversionRatePct, null);
  assert.equal(empty.medianDaysToConvert, null);
  assert.equal(empty.convertedSoAmount, null);
  assert.match(conversionEmptyReason(empty), /No warehouse quotes/);

  const noneConverted = buildQuoteConversionIntel({
    total: 12,
    open: 10,
    expired: 2,
    converted: 0,
    convertedQuoteAmount: 0,
    expiredAmount: 400,
  });
  assert.equal(noneConverted.conversionRatePct, 0);
  assert.equal(noneConverted.medianDaysToConvert, null);
  assert.equal(noneConverted.convertedSoAmount, null);
  assert.match(timeToConvertHint(noneConverted), /not 0 days/);
  assert.match(orderValueHint(noneConverted), /not \$0/);

  const missingSo = buildQuoteConversionIntel({
    total: 5,
    open: 1,
    expired: 1,
    converted: 3,
    convertedQuoteAmount: 900,
    convertedWithSo: 0,
    convertedSoAmount: 0,
    datedConversions: 0,
    medianDaysToConvert: 0,
  });
  assert.equal(missingSo.convertedSoAmount, null);
  assert.equal(missingSo.medianDaysToConvert, null);
  assert.match(orderValueHint(missingSo), /Sales-order dollars are missing/);
  assert.match(timeToConvertHint(missingSo), /No usable quote date/);

  const ok = buildQuoteConversionIntel({
    total: 10,
    open: 4,
    expired: 2,
    converted: 4,
    convertedQuoteAmount: 1000,
    convertedSoAmount: 1100,
    convertedWithSo: 3,
    convertedWithoutSo: 1,
    convertedQuoteAmountWithSo: 800,
    datedConversions: 3,
    undatedConversions: 1,
    medianDaysToConvert: 6,
    avgDaysToConvert: 7.5,
  });
  assert.equal(ok.conversionRatePct, 40);
  assert.equal(ok.closedWinRatePct, 66.7);
  assert.equal(ok.convertedSoAmount, 1100);
  assert.equal(ok.medianDaysToConvert, 6);
  const compact = compactQuoteConversionForAsk(ok);
  assert.match(compact.note, /4 converted/);
  assert.match(compact.note, /Opportunity Lost/);
  assert.equal(mapQuoteConversion({ total: 2, converted: 1, open: 1, expired: 0 }).conversionRatePct, 50);
  assert.equal(emptyWarehouseQuoteSummary().conversion.conversionRatePct, emptyQuoteConversionIntel().conversionRatePct);
});

test("warehouse quote maps days to convert from Inform dates", function () {
  const quote = mapWarehouseQuote({
    quote_number: "Q057475",
    converted: true,
    so_order_num: "361064",
    quote_date: "01/02/2025",
    converted_entry_date: "01/06/2025",
    ord_val: "100",
  });
  assert.ok(quote);
  assert.equal(quote && quote.daysToConvert, 4);
  assert.equal(quote && quote.soAmount, null);
});

test("quotes UI and SQL expose conversion without undoing Pipeline vs Manager", function () {
  const truth = readFileSync(join(here, "quoteTruth.ts"), "utf8");
  const list = readFileSync(join(here, "../../crm/quotes/QuotesListClient.tsx"), "utf8");
  const dash = readFileSync(join(here, "../../crm/opportunities/dash/page.tsx"), "utf8");
  const pipeline = readFileSync(join(here, "../../crm/opportunities/page.tsx"), "utf8");
  assert.match(truth, /PERCENTILE_CONT\(0\.5\)/);
  assert.match(truth, /public\.nte_so_h/);
  assert.match(truth, /so\.ord_val/);
  assert.match(truth, /to_date\(NULLIF\(TRIM\(/);
  assert.match(truth, /conversion: true/);
  assert.match(list, /QuotesConversionPanel/);
  assert.match(dash, /QuotesConversionPanel/);
  assert.match(dash, /loadDashQuoteOrderPanel|summarizeWarehouseQuotes/);
  assert.doesNotMatch(dash, /QuotesTable/);
  assert.doesNotMatch(dash, /OpenOpportunitiesTable/);
  assert.doesNotMatch(pipeline, /QuotesConversionPanel/);
  assert.doesNotMatch(pipeline, /buildOpenOpportunitiesDash/);
});
