import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { applyDemoOverlay, overlayCustomerName } from "../demo/overlay";
import { parseYearMonth } from "../parseYearMonth";
import { explicitDateRange, parseExplicitIsoDay } from "../years";
import {
  buildCustomer360InvoiceHrefs,
  buildCustomer360SalesCards,
  customer360GpPct,
  customer360InvoiceDrillHref,
  customer360Period,
  scorecardDriverPeriod,
  sidebarScopeLabel,
  hrefFromTo,
  invoiceTotalsInRange,
  salesCardsFrom360Sources,
} from "./customer360Period";

const NOW = new Date("2026-10-18T16:00:00.000Z");
const CUST = "0000189";
const FILTERS = { year: "", month: "", salesman: "", branch: "" };

/** M.R. Electric-style mix: 3-year sidebar dollars vs calendar YTD. */
const MR_ELECTRIC_INVOICES = [
  { invDate: "2024-03-12", mdse: 2100000, gp: 420000 },
  { invDate: "2025-06-20", mdse: 3440000, gp: 701449.96 },
  { invDate: "2026-02-04", mdse: 400000, gp: 48000 },
  { invDate: "2026-08-19", mdse: 272000, gp: 32000 },
];

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

function req(qs: string) {
  return new Request("http://local.test/api/drilldown" + (qs ? "?" + qs : ""));
}

test("sidebar scope and scorecard drivers name different windows", function () {
  assert.match(sidebarScopeLabel("", "", NOW), /Last 3 years/);
  assert.match(sidebarScopeLabel("", "", NOW), /Jan 1, 2024/);
  assert.match(sidebarScopeLabel("", "", NOW), /Oct 18, 2026/);
  assert.equal(sidebarScopeLabel("2026", "", NOW), "Calendar year 2026");
  const drivers = scorecardDriverPeriod("", "", "YTD Jan 1, 2026 – Oct 18, 2026 vs Prior-year YTD Jan 1, 2025 – Oct 18, 2025", NOW);
  assert.match(drivers, /Last 3 years/);
  assert.match(drivers, /Growth · YTD Jan 1, 2026/);
  assert.match(drivers, /on-time/);
});

test("YTD card revenue, GP, and margin share the same calendar YTD range", function () {
  const period = customer360Period(null, null, NOW);
  assert.equal(period.currentKind, "YTD");
  assert.equal(period.ytdStart, "2026-01-01");
  assert.equal(period.ytdEnd, "2026-10-18");

  const threeYear = invoiceTotalsInRange(MR_ELECTRIC_INVOICES, "2024-01-01", "2026-10-18");
  const ytd = invoiceTotalsInRange(MR_ELECTRIC_INVOICES, period.ytdStart, period.ytdEnd);
  assert.equal(threeYear.revenue, 6212000);
  assert.equal(threeYear.count, 4);
  assert.equal(ytd.revenue, 672000);
  assert.equal(ytd.gp, 80000);
  assert.equal(ytd.count, 2);

  const mixedPct = customer360GpPct(ytd.revenue, threeYear.gp);
  assert.ok(mixedPct != null && mixedPct > 100);

  const cards = buildCustomer360SalesCards({
    period: period,
    ytd: ytd.revenue,
    lytd: 3440000,
    ytdGp: ytd.gp,
    lytdGp: 701449.96,
    ytdInvoices: ytd.count,
    lytdInvoices: 1,
  });
  assert.equal(cards.ytd, 672000);
  assert.equal(cards.gp, 80000);
  assert.equal(cards.invoices, 2);
  assert.equal(cards.gpPct != null ? Math.round(cards.gpPct * 10) / 10 : null, 11.9);
  assert.ok(cards.gpPct != null && cards.gpPct < 100);
  assert.equal(cards.salesTitle, "YTD sales");
  assert.equal(cards.gpTitle, "YTD GP");
  assert.equal(cards.priorSalesTitle, "LYTD sales");
  assert.equal(customer360GpPct(cards.ytd, cards.gp), cards.gpPct);
});

test("LYTD cards use the same day-of-year window last year", function () {
  const period = customer360Period(null, null, NOW);
  assert.equal(period.lytdStart, "2025-01-01");
  assert.equal(period.lytdEnd, "2025-10-18");
  assert.equal(period.ytdStart.slice(5), period.lytdStart.slice(5));
  assert.equal(period.ytdEnd.slice(5), period.lytdEnd.slice(5));

  const lytd = invoiceTotalsInRange(MR_ELECTRIC_INVOICES, period.lytdStart, period.lytdEnd);
  const cards = buildCustomer360SalesCards({
    period: period,
    ytd: 672000,
    lytd: lytd.revenue,
    ytdGp: 80000,
    lytdGp: lytd.gp,
    ytdInvoices: 2,
    lytdInvoices: lytd.count,
  });
  assert.equal(cards.lytd, 3440000);
  assert.equal(cards.lytdGp, 701449.96);
  assert.equal(cards.lytdInvoices, 1);
  assert.equal(cards.vsLabel, "LYTD");
});

test("every 360 invoice drill link carries matching from/to, and drill totals equal the card", function () {
  const period = customer360Period(null, null, NOW);
  const ytd = invoiceTotalsInRange(MR_ELECTRIC_INVOICES, period.ytdStart, period.ytdEnd);
  const lytd = invoiceTotalsInRange(MR_ELECTRIC_INVOICES, period.lytdStart, period.lytdEnd);
  const cards = buildCustomer360SalesCards({
    period: period,
    ytd: ytd.revenue,
    lytd: lytd.revenue,
    ytdGp: ytd.gp,
    lytdGp: lytd.gp,
    ytdInvoices: ytd.count,
    lytdInvoices: lytd.count,
  });
  const hrefs = buildCustomer360InvoiceHrefs(FILTERS, CUST, period);
  const ytdLink = hrefFromTo(hrefs.invoices);
  const lytdLink = hrefFromTo(hrefs.lytdInvoices);
  assert.equal(ytdLink.cust, CUST);
  assert.equal(ytdLink.from, period.ytdStart);
  assert.equal(ytdLink.to, period.ytdEnd);
  assert.equal(lytdLink.from, period.lytdStart);
  assert.equal(lytdLink.to, period.lytdEnd);

  const ytdParsed = parseYearMonth(req(hrefs.invoices.slice(hrefs.invoices.indexOf("?") + 1)), NOW);
  const lytdParsed = parseYearMonth(req(hrefs.lytdInvoices.slice(hrefs.lytdInvoices.indexOf("?") + 1)), NOW);
  assert.equal(ytdParsed.startDate, period.ytdStart);
  assert.equal(ytdParsed.endDate, period.ytdEnd);
  assert.equal(lytdParsed.startDate, period.lytdStart);
  assert.equal(lytdParsed.endDate, period.lytdEnd);

  const ytdDrill = invoiceTotalsInRange(MR_ELECTRIC_INVOICES, ytdParsed.startDate, ytdParsed.endDate);
  const lytdDrill = invoiceTotalsInRange(MR_ELECTRIC_INVOICES, lytdParsed.startDate, lytdParsed.endDate);
  assert.equal(ytdDrill.revenue, cards.ytd);
  assert.equal(ytdDrill.gp, cards.gp);
  assert.equal(ytdDrill.count, cards.invoices);
  assert.equal(lytdDrill.revenue, cards.lytd);
  assert.equal(lytdDrill.count, cards.lytdInvoices);

  const gpHref = customer360InvoiceDrillHref(FILTERS, CUST, period.ytdStart, period.ytdEnd);
  assert.equal(hrefFromTo(gpHref).from, ytdLink.from);
  assert.equal(hrefFromTo(gpHref).to, ytdLink.to);
});

test("sidebar month relabels cards MTD/LMTD and still dates the drills", function () {
  const period = customer360Period(2026, 10, NOW);
  assert.equal(period.currentKind, "MTD");
  assert.equal(period.ytdStart, "2026-10-01");
  assert.equal(period.ytdEnd, "2026-10-18");
  assert.equal(period.lytdStart, "2025-10-01");
  assert.equal(period.lytdEnd, "2025-10-18");
  const cards = buildCustomer360SalesCards({
    period: period,
    ytd: 10,
    lytd: 8,
    ytdGp: 2,
    ytdInvoices: 1,
  });
  assert.equal(cards.salesTitle, "MTD sales");
  assert.equal(cards.priorSalesTitle, "LMTD sales");
  assert.equal(cards.gpTitle, "MTD GP");
  const hrefs = buildCustomer360InvoiceHrefs(FILTERS, CUST, period);
  assert.equal(hrefFromTo(hrefs.invoices).from, "2026-10-01");
  assert.equal(hrefFromTo(hrefs.lytdInvoices).from, "2025-10-01");
});

test("explicit from/to win over the 3-year sidebar default on the drill route", function () {
  const threeYear = parseYearMonth(req(""), NOW);
  assert.equal(threeYear.startDate, "2024-01-01");
  assert.equal(threeYear.endDate, "2026-10-18");

  const dated = parseYearMonth(req("from=2026-01-01&to=2026-10-18"), NOW);
  assert.equal(dated.startDate, "2026-01-01");
  assert.equal(dated.endDate, "2026-10-18");

  const withYear = parseYearMonth(req("year=2024&from=2026-01-01&to=2026-10-18"), NOW);
  assert.equal(withYear.startDate, "2026-01-01");
  assert.equal(withYear.endDate, "2026-10-18");
  assert.equal(withYear.year, 2024);

  const backHref = parseYearMonth(req("from=/invoice-dash/overview&to=2026-10-18"), NOW);
  assert.equal(backHref.startDate, "2024-01-01");

  const salesman = parseYearMonth(req("from=2026-01-01&to=2026-10-18&salesman=CT"), NOW);
  assert.equal(salesman.startDate, "2026-01-01");
  assert.equal(salesman.salesman, "CT");
});

test("Demo disguise keeps M.R. Electric keys and from/to dates on 360 drills", function () {
  const period = customer360Period(null, null, NOW);
  const hrefs = buildCustomer360InvoiceHrefs(FILTERS, CUST, period);
  const real = "M.R. ELECTRIC";
  const payload = applyDemoOverlay({
    identity: { cust: CUST, name: real },
    hrefs: hrefs,
    sales: {
      ytd: 672000,
      gp: 80000,
      gpPct: 11.904,
      invoices: 2,
      ytdStart: period.ytdStart,
      ytdEnd: period.ytdEnd,
    },
  });
  assert.equal(payload.identity.cust, CUST);
  assert.equal(JSON.stringify(payload).indexOf(real), -1);
  assert.equal(payload.hrefs.invoices.indexOf("cust=" + CUST) >= 0, true);
  assert.equal(payload.hrefs.invoices.indexOf("from=" + period.ytdStart) >= 0, true);
  assert.equal(payload.hrefs.invoices.indexOf("to=" + period.ytdEnd) >= 0, true);
  assert.equal(payload.hrefs.lytdInvoices.indexOf("from=" + period.lytdStart) >= 0, true);
  assert.equal(payload.sales.ytd, 672000);
  assert.equal(payload.sales.gp, 80000);
  assert.equal(payload.sales.invoices, 2);
  assert.equal(payload.sales.ytdStart, "2026-01-01");
  assert.equal(overlayCustomerName(CUST) === real, false);
});

test("360 period wiring stays on card values and dated drills, off score/rank files", function () {
  const loader = read("app/lib/mikes360/customer360.ts");
  const page = read("app/mikes-360/customer/page.tsx");
  const parse = read("app/lib/parseYearMonth.ts");
  const drill = read("app/lib/loadInvoiceDrilldown.ts");
  const resolve = read("app/lib/invoiceSalesmanResolve.ts");
  const period = read("app/lib/mikes360/customer360Period.ts");

  assert.match(loader, /salesCardsFrom360Sources/);
  assert.match(loader, /buildCustomer360InvoiceHrefs/);
  assert.match(loader, /periodTotalsOf/);
  assert.match(loader, /from: period\.ytdStart/);
  assert.match(loader, /to: period\.ytdEnd/);
  assert.match(loader, /from: period\.lytdStart/);
  assert.match(loader, /to: period\.lytdEnd/);
  assert.equal(loader.indexOf("const gp = num(selected && selected.gp)"), -1);
  assert.equal(loader.indexOf("invoices: num(selected && selected.invoices)"), -1);
  assert.equal(loader.indexOf("selected.ytdGp"), -1);
  assert.equal(loader.indexOf("buildCustomerScore"), -1);
  assert.equal(loader.indexOf("percentileRank"), -1);

  assert.match(page, /hrefs\.lytdInvoices/);
  assert.match(page, /sales\.salesTitle/);
  assert.match(page, /sales\.gpTitle/);

  assert.match(period, /never sidebar-range gp/);
  assert.match(parse, /explicitDateRange/);
  assert.match(parse, /searchParams.get\("from"\)/);
  assert.match(parse, /applySalesmanScope/);
  assert.match(drill, /parseInvoiceYearMonth/);
  assert.match(resolve, /parseYearMonth/);
  assert.equal(loader.indexOf("ALTER "), -1);
  assert.equal(period.indexOf("customer-scorecard"), -1);
  assert.equal(period.indexOf("customerScorecard"), -1);
});

test("sales cards ignore range-scoped GP when dated drill totals are present", function () {
  const period = customer360Period(null, null, NOW);
  const ytd = invoiceTotalsInRange(MR_ELECTRIC_INVOICES, period.ytdStart, period.ytdEnd);
  const lytd = invoiceTotalsInRange(MR_ELECTRIC_INVOICES, period.lytdStart, period.lytdEnd);
  const mixedRangeGp = invoiceTotalsInRange(MR_ELECTRIC_INVOICES, "2024-01-01", "2026-10-18").gp;
  const cards = salesCardsFrom360Sources({
    period: period,
    selected: { ytd: ytd.revenue, lytd: lytd.revenue, growthPct: -80, gp: mixedRangeGp, invoices: 4 },
    ytdTotals: { revenue: ytd.revenue, gp: ytd.gp, rows: ytd.count },
    lytdTotals: { revenue: lytd.revenue, gp: lytd.gp, rows: lytd.count },
  });
  assert.equal(cards.gp, ytd.gp);
  assert.notEqual(cards.gp, mixedRangeGp);
  assert.ok(cards.gpPct != null && cards.gpPct < 100);
  assert.equal(cards.invoices, ytd.count);
  assert.equal(cards.lytd, lytd.revenue);
});

test("parseExplicitIsoDay rejects back-paths and honors a swapped from/to", function () {
  assert.equal(parseExplicitIsoDay("/invoice-dash/overview"), null);
  assert.equal(parseExplicitIsoDay("2026-02-31"), null);
  const swapped = explicitDateRange("2026-10-18", "2026-01-01", NOW);
  assert.deepEqual(swapped, { startDate: "2026-01-01", endDate: "2026-10-18" });
});
