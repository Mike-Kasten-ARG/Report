import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { salesmanScopeFromSession } from "./auth/salesmanFilter";
import { SALESMAN_NONE_SENTINEL } from "./auth/userTypes";
import { overlaySalesmanCode, overlaySalesmanName } from "./demo/overlay";
import { invoiceKpiCompare } from "./years";
import {
  aggregateOverviewSalesmanRows,
  catalogFromInvoiceRows,
  drillInvoiceTotal,
  invoiceSalesmanDisplayName,
  invoiceSalesmanDrillValue,
  resolveInvoiceSalesmanTokens,
  scopedResolvedInvoiceSalesman,
  shapeInvoiceSalesRows,
} from "./invoiceSalesmanResolve";

const CATALOG = catalogFromInvoiceRows([
  { slsman: "SB", name: "SHLOMO BRAVER" },
  { slsman: "SB2", name: "SHLOMO BRAVER" },
  { slsman: "CT", name: "Chris Thompson" },
  { slsman: "H", name: "Hank" },
  { slsman: "76", name: "Other Rep" },
]);

const HEADERS = [
  { slsman: "SB", slmn_name_full: "SHLOMO BRAVER", mdse: 2000000 },
  { slsman: "SB2", slmn_name_full: "SHLOMO BRAVER", mdse: 1370000 },
  { slsman: "CT", slmn_name_full: "Chris Thompson", mdse: 800000 },
  { slsman: "H", slmn_name_full: "Hank", mdse: 400000 },
  { slsman: "76", slmn_name_full: "Other Rep", mdse: 50000 },
  { slsman: "SB ", slmn_name_full: "SHLOMO BRAVER", mdse: 10000 },
];

const ADMIN = salesmanScopeFromSession({ userType: "tenant_admin" });
const SALESMAN_MULTI = salesmanScopeFromSession({ userType: "salesman", slsmanCodes: ["SB", "SB2"] });
const SALESMAN_PARTIAL = salesmanScopeFromSession({ userType: "salesman", slsmanCodes: ["SB", "CT"] });
const DEMO = salesmanScopeFromSession({ forceDemo: true, userType: "salesman", slsmanCodes: ["CT"] });

function overviewTotalFor(name: string, scope: typeof ADMIN) {
  const rows = aggregateOverviewSalesmanRows(HEADERS, scope);
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].salesman.toLowerCase() === name.toLowerCase()) return rows[i];
  }
  return null;
}

test("display name prefers slmn_name_full and falls back to slsman", function () {
  assert.equal(invoiceSalesmanDisplayName("SB", "SHLOMO BRAVER"), "SHLOMO BRAVER");
  assert.equal(invoiceSalesmanDisplayName("SB", "  "), "SB");
  assert.equal(invoiceSalesmanDisplayName("", ""), "Unknown");
});

test("one name mapping to multiple codes includes all of them", function () {
  const codes = resolveInvoiceSalesmanTokens(["SHLOMO BRAVER"], CATALOG);
  assert.deepEqual(codes.slice().sort(), ["SB", "SB2"]);
  const padded = resolveInvoiceSalesmanTokens(["sb"], CATALOG);
  assert.deepEqual(padded, ["SB"]);
  const admin = scopedResolvedInvoiceSalesman(["SHLOMO BRAVER"], CATALOG, ADMIN);
  assert.equal(admin.forced, false);
  assert.equal(admin.salesman, "SB,SB2");
});

test("tenant_admin drill-through total equals Overview for a salesperson", function () {
  const overview = overviewTotalFor("SHLOMO BRAVER", ADMIN);
  assert.ok(overview);
  assert.deepEqual(overview.slsmanCodes.slice().sort(), ["SB", "SB2"]);
  const byName = drillInvoiceTotal(HEADERS, ["SHLOMO BRAVER"], CATALOG, ADMIN);
  const byCodes = drillInvoiceTotal(HEADERS, overview.slsmanCodes, CATALOG, ADMIN);
  assert.equal(byName, overview.total);
  assert.equal(byCodes, overview.total);
  assert.equal(byName, 3380000);
});

test("salesman with multi-code scope keeps every in-scope code for that name", function () {
  const overview = overviewTotalFor("SHLOMO BRAVER", SALESMAN_MULTI);
  assert.ok(overview);
  assert.equal(overview.total, 3380000);
  const drill = drillInvoiceTotal(HEADERS, overview.slsmanCodes, CATALOG, SALESMAN_MULTI);
  assert.equal(drill, overview.total);
  const byName = drillInvoiceTotal(HEADERS, ["SHLOMO BRAVER"], CATALOG, SALESMAN_MULTI);
  assert.equal(byName, overview.total);
});

test("salesman scope intersection is fail-closed and can drop a name to one code", function () {
  const overview = overviewTotalFor("SHLOMO BRAVER", SALESMAN_PARTIAL);
  assert.ok(overview);
  assert.deepEqual(overview.slsmanCodes, ["SB"]);
  const drill = drillInvoiceTotal(HEADERS, ["SHLOMO BRAVER"], CATALOG, SALESMAN_PARTIAL);
  assert.equal(drill, overview.total);
  assert.equal(drill, 2010000);
  const foreign = scopedResolvedInvoiceSalesman(["76"], CATALOG, SALESMAN_PARTIAL);
  assert.equal(foreign.salesman, SALESMAN_NONE_SENTINEL);
  assert.equal(drillInvoiceTotal(HEADERS, ["76"], CATALOG, SALESMAN_PARTIAL), 0);
  const unknown = scopedResolvedInvoiceSalesman(["NOT-A-CODE"], CATALOG, SALESMAN_PARTIAL);
  assert.equal(unknown.salesman, SALESMAN_NONE_SENTINEL);
  assert.equal(drillInvoiceTotal(HEADERS, ["NOT-A-CODE"], CATALOG, SALESMAN_PARTIAL), 0);
});

test("Demo disguised labels map back to real codes without leaking them to the client drill token", function () {
  const overview = overviewTotalFor("SHLOMO BRAVER", DEMO);
  assert.ok(overview);
  const demoName = overlaySalesmanName("SHLOMO BRAVER");
  const demoCodes = overview.slsmanCodes.map(overlaySalesmanCode);
  assert.notEqual(demoName, "SHLOMO BRAVER");
  assert.equal(demoName.indexOf("SHLOMO"), -1);
  assert.equal(demoCodes.join(",").indexOf("SB"), -1);

  const byLabel = drillInvoiceTotal(HEADERS, [demoName], CATALOG, DEMO, { demoMode: true });
  const byCodes = drillInvoiceTotal(HEADERS, demoCodes, CATALOG, DEMO, { demoMode: true });
  assert.equal(byLabel, overview.total);
  assert.equal(byCodes, overview.total);

  const clientRow = {
    salesman: demoName,
    slsmanCodes: demoCodes,
    total: overview.total,
  };
  const drillToken = invoiceSalesmanDrillValue(clientRow);
  assert.equal(drillToken, demoCodes.join(","));
  assert.equal(drillToken.indexOf("SB"), -1);
  assert.equal(drillToken.indexOf("SHLOMO"), -1);
});

test("tenant_admin has no salesman restriction; Chris drill still matches", function () {
  const overview = overviewTotalFor("Chris Thompson", ADMIN);
  assert.ok(overview);
  assert.equal(drillInvoiceTotal(HEADERS, ["Chris Thompson"], CATALOG, ADMIN), overview.total);
  assert.equal(drillInvoiceTotal(HEADERS, ["CT"], CATALOG, ADMIN), overview.total);
  assert.equal(ADMIN.mode, "unrestricted");
});

test("shapeInvoiceSalesRows carries codes for the Overview drill", function () {
  const rows = shapeInvoiceSalesRows([
    { salesman: "SHLOMO BRAVER", slsman_codes: "SB,SB2", total: 10, count: 2, avg: 5 },
  ]);
  assert.deepEqual(rows[0].slsmanCodes, ["SB", "SB2"]);
  assert.equal(invoiceSalesmanDrillValue(rows[0]), "SB,SB2");
});

test("KPI comparison period matches the displayed range and is labeled vs prior period", function () {
  const multi = invoiceKpiCompare("2024-01-01", "2026-10-17");
  assert.equal(multi.vsLabel, "prior period");
  assert.equal(multi.priorStart, "2021-03-16");
  assert.equal(multi.priorEnd, "2023-12-31");
  assert.equal(multi.tooltip, "Compared 2021-03-16 to 2023-12-31");
  assert.ok(multi.priorEnd < "2024-01-01");
  assert.notEqual(multi.vsLabel, "LYTD");
  assert.notEqual(multi.priorStart, "2025-01-01");
  assert.notEqual(multi.priorStart, "2023-01-01");

  const kpis = readFileSync(join(process.cwd(), "app/api/kpis/route.ts"), "utf8");
  assert.match(kpis, /invoiceKpiCompare/);
  assert.match(kpis, /invoiceKpiCompareWithCoverage/);
  assert.match(kpis, /invoiceKpiTrend/);
  assert.match(kpis, /MIN\(h\.inv_date::date\)/);
  assert.match(kpis, /firstDataDate/);
  assert.match(kpis, /priorIncomplete/);
  assert.match(kpis, /prior_period_mdse/);
  assert.match(kpis, /revenueTrendTitle/);
  assert.equal(kpis.indexOf("trendLabel(currentRevenue, previousRevenue, ytd.vsLabel)"), -1);
  assert.equal(kpis.indexOf("trendLabel(totalRev, priorPeriodRevenue, compare.vsLabel)"), -1);
  assert.match(kpis, /invoiceKpiTrend\(totalRev, priorPeriodRevenue, compare\)/);
  assert.equal(kpis.indexOf("ALTER "), -1);
  assert.equal(kpis.indexOf("INSERT "), -1);
  assert.equal(kpis.indexOf("UPDATE "), -1);
  assert.equal(kpis.indexOf("DELETE "), -1);

  const card = readFileSync(join(process.cwd(), "app/components/KPICard.tsx"), "utf8");
  assert.match(card, /trendTitle/);
  assert.match(card, /trendUp === true/);
  assert.match(card, /text-commentary/);

  const help = readFileSync(join(process.cwd(), "app/lib/help/bi/invoiceDash.ts"), "utf8");
  assert.match(help, /vs prior period/);
  assert.match(help, /YTD vs LYTD/);
  assert.match(help, /equal length/);
  assert.match(help, /No prior-period data/);
  assert.equal(help.indexOf("same dates one year earlier"), -1);
  assert.equal(help.indexOf("same calendar dates shifted back one year"), -1);
});

test("Overview, variance, and trends drill with codes and resolve names server-side", function () {
  const overview = readFileSync(join(process.cwd(), "app/invoice-dash/overview/page.tsx"), "utf8");
  assert.match(overview, /invoiceSalesmanDrillValue/);
  const sales = readFileSync(join(process.cwd(), "app/api/sales/route.ts"), "utf8");
  assert.match(sales, /STRING_AGG\(DISTINCT NULLIF\(TRIM\(h\.slsman\)/);
  assert.match(sales, /GROUP BY TRIM\(h\.tenant_id::text\), COALESCE\(NULLIF\(TRIM\(h\.slmn_name_full\)/);
  assert.equal(sales.indexOf("GROUP BY h.slmn_name_full, h.slsman"), -1);
  const drill = readFileSync(join(process.cwd(), "app/lib/loadInvoiceDrilldown.ts"), "utf8");
  assert.match(drill, /parseInvoiceYearMonth/);
  assert.match(drill, /requestedSalesman/);
  const variance = readFileSync(join(process.cwd(), "app/invoice-dash/variance/page.tsx"), "utf8");
  assert.match(variance, /invoiceSalesmanDrillValue/);
  const trends = readFileSync(join(process.cwd(), "app/invoice-dash/trends/page.tsx"), "utf8");
  assert.match(trends, /invoiceSalesmanDrillValue/);
  assert.match(trends, /YTD vs LYTD/);
  const resolve = readFileSync(join(process.cwd(), "app/lib/invoiceSalesmanResolve.ts"), "utf8");
  assert.doesNotMatch(resolve, /ALTER\s+TABLE/i);
  assert.match(resolve, /applySalesmanScope/);
});
