import { NextResponse } from "next/server";
import { getSql } from "../../lib/db";
import { pickAsOfStamp } from "../../lib/format/display";
import { calendarIsoDay, invoiceKpiCompare, invoiceKpiCompareWithCoverage, invoiceKpiTrend, ytdLytdWindow } from "../../lib/years";
import { querySalesmanScope, requireApiTenantScope, withProductExclusions } from "../../lib/tenant-scope";
import { kpiFromTotals, nteScopeFrag, nteTenantFrag, scopedSql } from "../../lib/scope-sql";
import { scaleGp, scaleMoney } from "../../lib/whatIf/apply";
import { loadWhatIfScales } from "../../lib/whatIf/loadScales";
import { sessionDemoEnabled } from "../../lib/demo/session";
import { parseInvoiceYearMonth } from "../../lib/invoiceSalesmanResolve";
import { internalErrorResponse } from "../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const scope = scoped.scope;
    const companyTag = scope.primary.tag;
    const sql = scopedSql(getSql() as any);
    const demoMode = await sessionDemoEnabled();
    const { startDate, endDate, salesman, branch, year, month, productLine, priceGroup } = await parseInvoiceYearMonth(
      request,
      undefined,
      querySalesmanScope(scope),
      { sql: getSql() as any, companyTag: companyTag, demoMode: demoMode, scope: scope }
    );
    const ytd = ytdLytdWindow(year, month);
    const compareYear = ytd.compareYear;
    const yoyStart = ytd.ytdStart;
    const yoyEnd = ytd.ytdEnd;
    const prevStart = ytd.lytdStart;
    const prevEnd = ytd.lytdEnd;
    const window = invoiceKpiCompare(startDate, endDate);
    const priorStart = window.priorStart;
    const priorEnd = window.priorEnd;
    const scanDates = [startDate, endDate, yoyStart, yoyEnd, prevStart, prevEnd, priorStart, priorEnd].filter(Boolean).sort();
    const scanStart = scanDates[0] || priorStart;
    const scanEnd = scanDates[scanDates.length - 1] || yoyEnd;

    const [totals, m, firstInvoice] = await Promise.all([
      sql`
      SELECT
        COUNT(*) FILTER (WHERE ${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date) as invoice_count,
        COALESCE(SUM(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric) FILTER (WHERE ${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date), 0) as mdse_amt,
        COUNT(DISTINCT CASE WHEN (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date) THEN TRIM(h.tenant_id::text) || '|' || NULLIF(TRIM(h.cust_num), '') END) AS active_customers,
        COALESCE(SUM(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric) FILTER (WHERE ${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date), 0) as total_gp,
        COALESCE(SUM(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric) FILTER (WHERE h.inv_date::date BETWEEN ${yoyStart}::date AND ${yoyEnd}::date), 0) as current_mdse,
        COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${yoyStart}::date AND ${yoyEnd}::date) as current_count,
        COALESCE(SUM(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric) FILTER (WHERE h.inv_date::date BETWEEN ${prevStart}::date AND ${prevEnd}::date), 0) as prev_mdse,
        COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${prevStart}::date AND ${prevEnd}::date) as prev_count,
        COALESCE(SUM(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric) FILTER (WHERE h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date), 0) as prior_period_mdse,
        COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date) as prior_period_count,
        MAX(h.inv_date) FILTER (WHERE ${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date) as max_inv_date
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND ${nteScopeFrag("h", scope)}
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date BETWEEN ${scanStart}::date AND ${scanEnd}::date
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
          AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
            AND ${nteTenantFrag("ddim", scope)}
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        ))
      `,
      sql`
      SELECT
        TO_CHAR(h.inv_date::date, 'YYYY-MM') as month,
        COALESCE(SUM(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric), 0) as revenue,
        COUNT(*) as invoices
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND ${nteScopeFrag("h", scope)}
        AND h.inv_date IS NOT NULL AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
          AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
            AND ${nteTenantFrag("ddim", scope)}
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        ))
      GROUP BY TO_CHAR(h.inv_date::date, 'YYYY-MM')
      ORDER BY month ASC
      `,
      sql`
      SELECT MIN(h.inv_date::date) as first_inv_date
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND ${nteScopeFrag("h", scope)}
        AND h.inv_date IS NOT NULL
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
          AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
            AND ${nteTenantFrag("ddim", scope)}
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        ))
      `,
    ]);
    const kpi = totals;
    const gp = totals;
    const yoy = totals;
    const firstDataDate = calendarIsoDay(firstInvoice[0]?.first_inv_date);
    const compare = invoiceKpiCompareWithCoverage(startDate, endDate, firstDataDate);

    const shaped = kpiFromTotals({
      invoiceCount: Number(kpi[0]?.invoice_count) || 0,
      totalRevenue: Number(kpi[0]?.mdse_amt) || 0,
      totalGp: Number(gp[0]?.total_gp) || 0,
      activeCustomers: Number(kpi[0]?.active_customers) || 0,
    });
    const invCount = shaped.invoiceCount;
    const scales = await loadWhatIfScales(request);
    let totalRev = shaped.totalRevenue;
    let totalGp = shaped.totalGp;
    let currentRevenue = Number(yoy[0]?.current_mdse) || 0;
    let previousRevenue = Number(yoy[0]?.prev_mdse) || 0;
    const currentInvoices = Number(yoy[0]?.current_count) || 0;
    const previousInvoices = Number(yoy[0]?.prev_count) || 0;
    let priorPeriodRevenue = Number(yoy[0]?.prior_period_mdse) || 0;
    const priorPeriodInvoices = Number(yoy[0]?.prior_period_count) || 0;
    let monthlyRevenue = m.map((row: any) => ({
      month: row.month,
      revenue: Number(row.revenue) || 0,
      invoices: Number(row.invoices) || 0,
    }));
    if (scales) {
      const actualRev = totalRev;
      totalRev = scaleMoney(actualRev, scales.window.salesFactor);
      totalGp = scaleGp(actualRev, totalGp, scales.window);
      currentRevenue = scaleMoney(currentRevenue, scales.ytd.salesFactor);
      previousRevenue = scaleMoney(previousRevenue, scales.lytd.salesFactor);
      priorPeriodRevenue = scaleMoney(priorPeriodRevenue, scales.prior.salesFactor);
      monthlyRevenue = monthlyRevenue.map((row: { month: string; revenue: number; invoices: number }) => ({
        month: row.month,
        revenue: scaleMoney(row.revenue, scales.window.salesFactor),
        invoices: row.invoices,
      }));
    }
    const restated = kpiFromTotals({
      invoiceCount: invCount,
      totalRevenue: totalRev,
      totalGp: totalGp,
      activeCustomers: shaped.activeCustomers,
    });
    const revTrend = invoiceKpiTrend(totalRev, priorPeriodRevenue, compare);
    const invTrend = invoiceKpiTrend(invCount, priorPeriodInvoices, compare);
    const periodSuffix = year && month ? `-${String(month).padStart(2, "0")}` : "";
    return NextResponse.json(withProductExclusions({
      totalRevenue: totalRev,
      invoiceCount: invCount,
      avgInvoiceValue: restated.avgInvoiceValue,
      activeCustomers: shaped.activeCustomers,
      grossProfitPct: restated.grossProfitPct,
      revenueTrend: revTrend.text,
      revenueTrendUp: revTrend.up,
      revenueTrendTitle: revTrend.title,
      invoiceTrend: invTrend.text,
      invoiceTrendUp: invTrend.up,
      invoiceTrendTitle: invTrend.title,
      compareLabel: compare.vsLabel,
      firstDataDate: compare.firstDataDate,
      priorIncomplete: compare.priorIncomplete,
      compareStart: startDate,
      compareEnd: endDate,
      priorPeriodStart: compare.priorStart,
      priorPeriodEnd: compare.priorEnd,
      priorPeriodRevenue,
      priorPeriodInvoices,
      compareYear,
      previousYear: compareYear - 1,
      currentPeriod: `${compareYear}${periodSuffix}`,
      previousPeriod: `${compareYear - 1}${periodSuffix}`,
      currentRevenue,
      previousRevenue,
      currentInvoices,
      previousInvoices,
      monthlyRevenue: monthlyRevenue,
      asOf: pickAsOfStamp([kpi[0]?.max_inv_date, yoyEnd, endDate]),
      windows: { asOf: pickAsOfStamp([kpi[0]?.max_inv_date, yoyEnd, endDate]) },
      cacheKey: scope.cacheKey,
    }, scoped.productExclusions));
  } catch (e: any) {
    return internalErrorResponse(e, "kpis");
  }
}
