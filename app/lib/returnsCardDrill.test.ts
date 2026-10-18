import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { formatDrilldownTotal } from "./drilldown";
import { packReturnsDrilldown } from "./loadReturnsDrilldown";
import { UNAVAILABLE_LABEL } from "./format/display";
import {
  RETURNS_GROSS_SALES_AGG,
  RETURNS_KPI_AGG_FRAGMENTS,
  RETURNS_OVERVIEW_METRICS,
  RETURNS_PARSE_FRAGMENTS,
  RETURNS_RETURN_SALES_AGG,
  applyReturnsScope,
  cardTotalFromSqlTotals,
  drillTotalForMetric,
  kpisFromLines,
  lineMatchesMetricSign,
  returnsMetricSpec,
} from "./returnsMeasures";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

const NOW_WINDOW = { startDate: "2026-01-01", endDate: "2026-10-18" };

/** Mixed shipped + credit lines for one salesman/tenant window. */
const FIXTURE_LINES = [
  { date: "2026-03-02", qty: 10, ext: 1000, gp: 200, salesman: "H", branch: "10", product: "THHN-1", productLine: "WIRE", customer: "CONTACT ELECTRIC", custNum: "0000137", companyTag: "yb" },
  { date: "2026-03-03", qty: 4, ext: 400, gp: 80, salesman: "H", branch: "10", product: "THHN-2", productLine: "WIRE", customer: "CONTACT ELECTRIC", custNum: "0000137", companyTag: "yb" },
  { date: "2026-03-04", qty: -2, ext: -150, gp: -30, salesman: "H", branch: "10", product: "THHN-1", productLine: "WIRE", customer: "CONTACT ELECTRIC", custNum: "0000137", companyTag: "yb" },
  { date: "2026-03-05", qty: -1, ext: 25, gp: 5, salesman: "H", branch: "10", product: "PIPE-9", productLine: "PIPE", customer: "CONTACT ELECTRIC", custNum: "0000137", companyTag: "yb" },
  { date: "2026-03-06", qty: 3, ext: -12, gp: -2, salesman: "H", branch: "10", product: "ADJ-1", productLine: "WIRE", customer: "CONTACT ELECTRIC", custNum: "0000137", companyTag: "yb" },
  { date: "2026-03-07", qty: 0, ext: 999, gp: 99, salesman: "H", branch: "10", product: "ZERO", productLine: "WIRE", customer: "CONTACT ELECTRIC", custNum: "0000137", companyTag: "yb" },
  { date: "2025-12-31", qty: 8, ext: 8000, gp: 800, salesman: "H", branch: "10", product: "OLD", productLine: "WIRE", customer: "CONTACT ELECTRIC", custNum: "0000137", companyTag: "yb" },
  { date: "2026-03-08", qty: 6, ext: 600, gp: 60, salesman: "CT", branch: "10", product: "OTHER-SM", productLine: "WIRE", customer: "CONTACT ELECTRIC", custNum: "0000137", companyTag: "yb" },
  { date: "2026-03-09", qty: 2, ext: 50, gp: 10, salesman: "H", branch: "10", product: "SP", productLine: "FRT", customer: "CONTACT ELECTRIC", custNum: "0000137", companyTag: "yb" },
  { date: "2026-03-10", qty: 5, ext: 500, gp: 50, salesman: "H", branch: "20", product: "BR20", productLine: "WIRE", customer: "CONTACT ELECTRIC", custNum: "0000137", companyTag: "yb" },
];

function sqlTotalsFromKpis(kpis: ReturnType<typeof kpisFromLines>, matching: number) {
  return {
    matching,
    returnSales: kpis.returnSales,
    returnGp: kpis.returnGp,
    returnLines: kpis.returnLines,
    returnQty: kpis.returnQty,
    grossSales: kpis.grossSales,
  };
}

function packFor(q: { startDate?: string; endDate?: string; salesman?: string; branch?: string; product?: string; companyTag?: string }, metric: string) {
  const scoped = applyReturnsScope(FIXTURE_LINES, Object.assign({}, NOW_WINDOW, q));
  const card = kpisFromLines(scoped);
  const spec = returnsMetricSpec(metric);
  const drillRows = [];
  for (let i = 0; i < scoped.length; i++) {
    if (!lineMatchesMetricSign(scoped[i].qty, spec.sign)) continue;
    drillRows.push({
      qty: scoped[i].qty,
      sales: spec.sign === "gross" ? Number(scoped[i].ext) : Math.abs(Number(scoped[i].ext)),
      gp: spec.sign === "gross" ? Number(scoped[i].gp) : Math.abs(Number(scoped[i].gp)),
    });
  }
  const packed = packReturnsDrilldown(
    { rows: drillRows, totals: sqlTotalsFromKpis(card, drillRows.length) },
    { metric: metric }
  );
  return { scoped, card, spec, drillRows, packed };
}

test("each Returns overview card total equals its drill total for the same filters", function () {
  const filters = [
    { salesman: "H", companyTag: "yb" },
    { salesman: "H", companyTag: "yb", branch: "10" },
    { salesman: "CT", companyTag: "yb" },
    { salesman: "H", companyTag: "yb", product: "THHN-1" },
    { salesman: "H,CT", companyTag: "yb", startDate: "2026-03-01", endDate: "2026-03-31" },
  ];
  for (let f = 0; f < filters.length; f++) {
    const q = filters[f];
    const scoped = applyReturnsScope(FIXTURE_LINES, Object.assign({}, NOW_WINDOW, q));
    const card = kpisFromLines(scoped);
    for (let m = 0; m < RETURNS_OVERVIEW_METRICS.length; m++) {
      const metric = RETURNS_OVERVIEW_METRICS[m];
      const spec = returnsMetricSpec(metric);
      const packed = packFor(q, metric).packed;
      const expected = drillTotalForMetric(card, metric);
      assert.equal(
        packed.totals.revenue,
        expected,
        metric + " card/drill drifted for " + JSON.stringify(q)
      );
      assert.equal(cardTotalFromSqlTotals(sqlTotalsFromKpis(card, 0), metric), expected);
      assert.equal(packed.amountLabel, spec.amountLabel);
      assert.equal(packed.amountFormat, spec.amountFormat);
      assert.equal(packed.dash, "returns");
    }
  }
});

test("gross sales uses positive shipped ext; returns/credits use ABS of negative qty", function () {
  const scoped = applyReturnsScope(FIXTURE_LINES, Object.assign({}, NOW_WINDOW, { salesman: "H", companyTag: "yb", branch: "10" }));
  const card = kpisFromLines(scoped);
  assert.equal(card.grossSales, 1000 + 400 + -12);
  assert.equal(card.returnSales, 150 + 25);
  assert.equal(card.returnGp, 30 + 5);
  assert.equal(card.returnQty, 2 + 1);
  assert.equal(card.returnLines, 2);
  assert.equal(card.pctOfSales, card.returnSales / card.grossSales);
  assert.equal(card.grossSales, 1388);
  const zeroQty = scoped.filter(function (line) {
    return Number(line.qty) === 0;
  });
  assert.equal(zeroQty.length, 1);
  const grossPacked = packFor({ salesman: "H", companyTag: "yb", branch: "10" }, "grossSales").packed;
  const returnPacked = packFor({ salesman: "H", companyTag: "yb", branch: "10" }, "returnSales").packed;
  assert.equal(grossPacked.totals.revenue, 1388);
  assert.equal(returnPacked.totals.revenue, 175);
  assert.notEqual(grossPacked.totals.revenue, returnPacked.totals.revenue);
  assert.equal(grossPacked.hideGp, true);
  assert.equal(returnPacked.amountLabel, "Return $");
  assert.equal(grossPacked.amountLabel, "Gross sales $");
  const grossRows = packFor({ salesman: "H", companyTag: "yb", branch: "10" }, "grossSales").drillRows;
  const returnRows = packFor({ salesman: "H", companyTag: "yb", branch: "10" }, "returnSales").drillRows;
  for (let i = 0; i < grossRows.length; i++) assert.equal(Number(grossRows[i].qty) > 0, true);
  for (let i = 0; i < returnRows.length; i++) assert.equal(Number(returnRows[i].qty) < 0, true);
});

test("salesman and period scope drop other reps, other years, and SP freight", function () {
  const scoped = applyReturnsScope(FIXTURE_LINES, Object.assign({}, NOW_WINDOW, { salesman: "H", companyTag: "yb" }));
  const products = scoped.map(function (line) {
    return line.product;
  });
  assert.equal(products.indexOf("OTHER-SM") >= 0, false);
  assert.equal(products.indexOf("OLD") >= 0, false);
  assert.equal(products.indexOf("SP") >= 0, false);
  assert.equal(products.indexOf("THHN-1") >= 0, true);
  const ct = kpisFromLines(applyReturnsScope(FIXTURE_LINES, Object.assign({}, NOW_WINDOW, { salesman: "CT", companyTag: "yb" })));
  assert.equal(ct.grossSales, 600);
  assert.equal(ct.returnSales, 0);
  assert.equal(ct.pctOfSales, 0);
});

test("return lines / qty / GP / rate drills publish that card's measure, not Return $", function () {
  const { card, packed: linesPacked } = packFor({ salesman: "H", companyTag: "yb", branch: "10" }, "returnLines");
  const qtyPacked = packFor({ salesman: "H", companyTag: "yb", branch: "10" }, "returnQty").packed;
  const gpPacked = packFor({ salesman: "H", companyTag: "yb", branch: "10" }, "returnGp").packed;
  const ratePacked = packFor({ salesman: "H", companyTag: "yb", branch: "10" }, "returnRate").packed;
  assert.equal(linesPacked.totals.revenue, card.returnLines);
  assert.equal(linesPacked.amountFormat, "number");
  assert.equal(qtyPacked.totals.revenue, card.returnQty);
  assert.equal(qtyPacked.amountFormat, "number");
  assert.equal(gpPacked.totals.revenue, card.returnGp);
  assert.equal(gpPacked.hideGp, true);
  assert.equal(ratePacked.totals.revenue, card.pctOfSales);
  assert.equal(ratePacked.amountFormat, "pct");
  assert.equal(formatDrilldownTotal("pct", ratePacked.totals.revenue), (Number(card.pctOfSales) * 100).toFixed(1) + "%");
  assert.equal(formatDrilldownTotal("number", linesPacked.totals.revenue), "2");
  assert.notEqual(linesPacked.totals.revenue, card.returnSales);
  assert.notEqual(qtyPacked.totals.revenue, card.returnSales);
});

test("missing SQL totals stay unavailable for every Returns card metric", function () {
  for (let i = 0; i < RETURNS_OVERVIEW_METRICS.length; i++) {
    const metric = RETURNS_OVERVIEW_METRICS[i];
    const packed = packReturnsDrilldown({ rows: [{ sales: 10, gp: 2 }] }, { metric: metric });
    assert.equal(packed.totals.revenue, null, metric);
    assert.equal(formatDrilldownTotal(returnsMetricSpec(metric).amountFormat, packed.totals.revenue), UNAVAILABLE_LABEL);
  }
});

test("card and drill SQL share the same qty/ext/gp parse and KPI aggregates", function () {
  const core = read("app/lib/returnsOverviewCore.ts");
  const lib = read("app/lib/returnsLib.ts");
  const overview = lib.slice(lib.indexOf("export async function loadReturnsOverview"), lib.indexOf("export async function loadReturnLines"));
  const lines = lib.slice(lib.indexOf("export async function loadReturnLines"), lib.indexOf("export async function loadReturnCustomers"));
  const files = [core, overview, lines];
  for (let f = 0; f < files.length; f++) {
    for (let i = 0; i < RETURNS_PARSE_FRAGMENTS.length; i++) {
      assert.equal(files[f].indexOf(RETURNS_PARSE_FRAGMENTS[i]) >= 0, true, "parse " + i + " missing in file " + f);
    }
    for (let i = 0; i < RETURNS_KPI_AGG_FRAGMENTS.length; i++) {
      assert.equal(files[f].indexOf(RETURNS_KPI_AGG_FRAGMENTS[i]) >= 0, true, "agg " + i + " missing in file " + f);
    }
    assert.equal(files[f].indexOf("h.inv_date") >= 0, true);
    assert.equal(files[f].indexOf("q.salesman") >= 0, true);
    assert.equal(files[f].indexOf("REGEXP_REPLACE("), -1);
    assert.equal(/ALTER\s+TABLE/i.test(files[f]), false);
  }
  assert.equal(RETURNS_GROSS_SALES_AGG.indexOf("ABS"), -1);
  assert.equal(RETURNS_RETURN_SALES_AGG.indexOf("ABS(ext)") >= 0, true);
  assert.equal(lines.indexOf("matchCardTotals") >= 0, true);
  assert.equal(lines.indexOf("signGross") >= 0, true);
});

test("Gross sales card drills to returns grossSales, not invoice totalRevenue", function () {
  const page = read("app/returns-dash/overview/page.tsx");
  const drill = read("app/lib/loadReturnsDrilldown.ts");
  const metrics = read("app/lib/drilldown.ts");
  assert.match(page, /metric:\s*["']returnSales["']/);
  assert.match(page, /metric:\s*["']returnRate["']/);
  assert.match(page, /metric:\s*["']returnLines["']/);
  assert.match(page, /metric:\s*["']returnQty["']/);
  assert.match(page, /metric:\s*["']returnGp["']/);
  assert.match(page, /dash:\s*["']returns["'],\s*metric:\s*["']grossSales["']/);
  assert.doesNotMatch(page, /dash:\s*["']invoice["'],\s*metric:\s*["']totalRevenue["']/);
  assert.match(metrics, /grossSales:\s*["']Gross sales \$["']/);
  assert.match(drill, /normalizeReturnsMetric/);
  assert.match(drill, /sign:\s*spec\.sign/);
  assert.match(drill, /matchCardTotals:\s*true/);
  assert.match(drill, /resolveDemoReturnsQuery/);
  assert.match(read("app/api/drilldown/route.ts"), /return demoJson\(data\)/);
  assert.match(read("app/api/drilldown/route.ts"), /salesmanScope:\s*scoped\.salesmanScope/);
});
