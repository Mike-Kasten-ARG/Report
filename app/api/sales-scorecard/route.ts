// @ts-nocheck
import { NextResponse } from "next/server";
import { getSql, parseYearMonth } from "../../lib/db";
import {
  SALES_SCORE_METRIC_IDS,
  buildSalesScore,
  gpPctDeltaToScore,
  parseSalesScoreWeightsFromSearch,
  salesLetterGrade,
  yoyPct,
  yoyPctToScore,
  type SalesScoreMetricId,
} from "../../lib/salesScorecard";
import { ytdLytdWindow } from "../../lib/years";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function num(value: unknown) {
  return Number(value) || 0;
}

function pct(part: number, whole: number): number | null {
  if (whole <= 0) return null;
  return Math.round((part / whole) * 1000) / 10;
}

export async function GET(request: Request) {
  try {
    const sql = getSql();
    const { salesman, branch, year, month } = parseYearMonth(request);
    const ytd = ytdLytdWindow(year, month);
    const ytdStart = ytd.ytdStart;
    const ytdEnd = ytd.ytdEnd;
    const lytdStart = ytd.lytdStart;
    const lytdEnd = ytd.lytdEnd;
    const weights = parseSalesScoreWeightsFromSearch(new URL(request.url).searchParams);

    const rows = await sql`
      SELECT
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as sales,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as sales_ly,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as gp,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as gp_ly,
        COUNT(CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN 1 END)::numeric as invoices,
        COUNT(CASE WHEN h.inv_date::date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN 1 END)::numeric as invoices_ly,
        COUNT(DISTINCT CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN NULLIF(TRIM(h.cust_num), '') END)::numeric as customers,
        COUNT(DISTINCT CASE WHEN h.inv_date::date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN NULLIF(TRIM(h.cust_num), '') END)::numeric as customers_ly
      FROM public.nte_invoice_h h
      WHERE h.inv_date IS NOT NULL
        AND h.inv_date::date BETWEEN ${lytdStart}::date AND ${ytdEnd}::date
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
    `;

    const row = rows[0] || {};
    const sales = num(row.sales);
    const salesLy = num(row.sales_ly);
    const gp = num(row.gp);
    const gpLy = num(row.gp_ly);
    const invoices = num(row.invoices);
    const invoicesLy = num(row.invoices_ly);
    const customers = num(row.customers);
    const customersLy = num(row.customers_ly);
    const gpPct = pct(gp, sales);
    const gpPctLy = pct(gpLy, salesLy);
    const avgInvoice = invoices > 0 ? sales / invoices : 0;
    const avgInvoiceLy = invoicesLy > 0 ? salesLy / invoicesLy : 0;

    const current: Record<SalesScoreMetricId, number | null> = {
      sales: sales,
      gp: gp,
      gpPct: gpPct,
      customers: customers,
      avgInvoice: invoices > 0 ? avgInvoice : null,
    };
    const previous: Record<SalesScoreMetricId, number | null> = {
      sales: salesLy,
      gp: gpLy,
      gpPct: gpPctLy,
      customers: customersLy,
      avgInvoice: invoicesLy > 0 ? avgInvoiceLy : null,
    };
    const yoy: Record<SalesScoreMetricId, number | null> = {
      sales: yoyPct(sales, salesLy),
      gp: yoyPct(gp, gpLy),
      gpPct: gpPct != null && gpPctLy != null ? Math.round((gpPct - gpPctLy) * 10) / 10 : null,
      customers: yoyPct(customers, customersLy),
      avgInvoice:
        invoices > 0 && invoicesLy > 0 ? yoyPct(avgInvoice, avgInvoiceLy) : null,
    };
    const scores: Record<SalesScoreMetricId, number | null> = {
      sales: yoyPctToScore(sales, salesLy),
      gp: yoyPctToScore(gp, gpLy),
      gpPct: gpPctDeltaToScore(gpPct, gpPctLy),
      customers: yoyPctToScore(customers, customersLy),
      avgInvoice:
        invoices > 0 && invoicesLy > 0 ? yoyPctToScore(avgInvoice, avgInvoiceLy) : null,
    };

    const built = buildSalesScore(scores, weights, current, previous, yoy);
    const grade = salesLetterGrade(built.score);

    const metrics: Record<string, any> = {};
    for (let i = 0; i < SALES_SCORE_METRIC_IDS.length; i++) {
      const id = SALES_SCORE_METRIC_IDS[i];
      metrics[id] = built.metrics[id];
    }

    return NextResponse.json({
      weights: weights,
      vsLabel: ytd.vsLabel,
      compareYear: ytd.compareYear,
      priorYear: ytd.priorYear,
      ytdStart: ytdStart,
      ytdEnd: ytdEnd,
      lytdStart: lytdStart,
      lytdEnd: lytdEnd,
      score: built.score,
      usableWeight: built.usableWeight,
      grade: grade.letter,
      gradeLabel: grade.label,
      invoices: invoices,
      invoicesLy: invoicesLy,
      metrics: metrics,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
