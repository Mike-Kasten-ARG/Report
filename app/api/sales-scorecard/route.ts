// @ts-nocheck
import { getSql, parseYearMonth } from "../../lib/db";
import {
  SALES_SCORE_METRIC_IDS,
  SALES_SCORE_METRICS,
  salesScoreFromTotals,
  salesLetterGrade,
  parseSalesScoreWeightsFromSearch,
} from "../../lib/salesScorecard";
import { trailingScoreWindows, trendScanBounds, ytdLytdWindow } from "../../lib/years";
import { requireApiTenant } from "../../lib/auth/sessionTenant";
import { gpPctFromSums } from "../../lib/askToolShape";
import { AUDIT_ACTIONS } from "../../lib/audit";
import { parseExportFormat, respondTableExport } from "../../lib/export";
import { demoJson } from "../../lib/demo/session";
import { resolveScopedTenantTags } from "../../lib/tenantScopeQuery";
import { internalErrorResponse } from "../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function num(value: unknown) {
  return Number(value) || 0;
}

function windowTotals(row: any, i: number) {
  return {
    sales: num(row["s" + i]),
    salesLy: num(row["sly" + i]),
    gp: num(row["g" + i]),
    gpLy: num(row["gly" + i]),
    invoices: num(row["i" + i]),
    invoicesLy: num(row["ily" + i]),
    customers: num(row["c" + i]),
    customersLy: num(row["cly" + i]),
  };
}

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const tenantTags = resolveScopedTenantTags({ companyTag: companyTag });
    const sql = getSql();
    const { salesman, branch, year, month } = parseYearMonth(request, undefined, scoped.salesmanScope);
    const ytd = ytdLytdWindow(year, month);
    const ytdStart = ytd.ytdStart;
    const ytdEnd = ytd.ytdEnd;
    const lytdStart = ytd.lytdStart;
    const lytdEnd = ytd.lytdEnd;
    const weights = parseSalesScoreWeightsFromSearch(new URL(request.url).searchParams);
    const windows = trailingScoreWindows(year, month, new Date(), false);
    const scan = trendScanBounds(windows);
    const trendStart = scan.start;
    const trendEnd = scan.end;
    const w0s = windows[0].start;
    const w0e = windows[0].end;
    const w0ls = windows[0].lyStart;
    const w0le = windows[0].lyEnd;
    const w1s = windows[1].start;
    const w1e = windows[1].end;
    const w1ls = windows[1].lyStart;
    const w1le = windows[1].lyEnd;
    const w2s = windows[2].start;
    const w2e = windows[2].end;
    const w2ls = windows[2].lyStart;
    const w2le = windows[2].lyEnd;
    const w3s = windows[3].start;
    const w3e = windows[3].end;
    const w3ls = windows[3].lyStart;
    const w3le = windows[3].lyEnd;
    const w4s = windows[4].start;
    const w4e = windows[4].end;
    const w4ls = windows[4].lyStart;
    const w4le = windows[4].lyEnd;
    const w5s = windows[5].start;
    const w5e = windows[5].end;
    const w5ls = windows[5].lyStart;
    const w5le = windows[5].lyEnd;

    const [rows, trendRows, salesmanRows] = await Promise.all([
      sql`
        SELECT
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as sales,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as sales_ly,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as gp,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as gp_ly,
          COUNT(CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN 1 END)::numeric as invoices,
          COUNT(CASE WHEN h.inv_date::date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN 1 END)::numeric as invoices_ly,
          COUNT(DISTINCT CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN NULLIF(TRIM(h.cust_num), '') END)::numeric as customers,
          COUNT(DISTINCT CASE WHEN h.inv_date::date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN NULLIF(TRIM(h.cust_num), '') END)::numeric as customers_ly
        FROM public.nte_invoice_h h
        WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        AND h.inv_date IS NOT NULL
          AND h.inv_date::date BETWEEN ${lytdStart}::date AND ${ytdEnd}::date
          AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
      `,
      sql`
        SELECT
          COALESCE(SUM(CASE WHEN z.inv_date BETWEEN ${w0s}::date AND ${w0e}::date THEN z.sales ELSE 0 END), 0) as s0,
          COALESCE(SUM(CASE WHEN z.inv_date BETWEEN ${w0ls}::date AND ${w0le}::date THEN z.sales ELSE 0 END), 0) as sly0,
          COALESCE(SUM(CASE WHEN z.inv_date BETWEEN ${w0s}::date AND ${w0e}::date THEN z.gp ELSE 0 END), 0) as g0,
          COALESCE(SUM(CASE WHEN z.inv_date BETWEEN ${w0ls}::date AND ${w0le}::date THEN z.gp ELSE 0 END), 0) as gly0,
          COUNT(CASE WHEN z.inv_date BETWEEN ${w0s}::date AND ${w0e}::date THEN 1 END)::numeric as i0,
          COUNT(CASE WHEN z.inv_date BETWEEN ${w0ls}::date AND ${w0le}::date THEN 1 END)::numeric as ily0,
          COUNT(DISTINCT CASE WHEN z.inv_date BETWEEN ${w0s}::date AND ${w0e}::date THEN z.cust END)::numeric as c0,
          COUNT(DISTINCT CASE WHEN z.inv_date BETWEEN ${w0ls}::date AND ${w0le}::date THEN z.cust END)::numeric as cly0,
          COALESCE(SUM(CASE WHEN z.inv_date BETWEEN ${w1s}::date AND ${w1e}::date THEN z.sales ELSE 0 END), 0) as s1,
          COALESCE(SUM(CASE WHEN z.inv_date BETWEEN ${w1ls}::date AND ${w1le}::date THEN z.sales ELSE 0 END), 0) as sly1,
          COALESCE(SUM(CASE WHEN z.inv_date BETWEEN ${w1s}::date AND ${w1e}::date THEN z.gp ELSE 0 END), 0) as g1,
          COALESCE(SUM(CASE WHEN z.inv_date BETWEEN ${w1ls}::date AND ${w1le}::date THEN z.gp ELSE 0 END), 0) as gly1,
          COUNT(CASE WHEN z.inv_date BETWEEN ${w1s}::date AND ${w1e}::date THEN 1 END)::numeric as i1,
          COUNT(CASE WHEN z.inv_date BETWEEN ${w1ls}::date AND ${w1le}::date THEN 1 END)::numeric as ily1,
          COUNT(DISTINCT CASE WHEN z.inv_date BETWEEN ${w1s}::date AND ${w1e}::date THEN z.cust END)::numeric as c1,
          COUNT(DISTINCT CASE WHEN z.inv_date BETWEEN ${w1ls}::date AND ${w1le}::date THEN z.cust END)::numeric as cly1,
          COALESCE(SUM(CASE WHEN z.inv_date BETWEEN ${w2s}::date AND ${w2e}::date THEN z.sales ELSE 0 END), 0) as s2,
          COALESCE(SUM(CASE WHEN z.inv_date BETWEEN ${w2ls}::date AND ${w2le}::date THEN z.sales ELSE 0 END), 0) as sly2,
          COALESCE(SUM(CASE WHEN z.inv_date BETWEEN ${w2s}::date AND ${w2e}::date THEN z.gp ELSE 0 END), 0) as g2,
          COALESCE(SUM(CASE WHEN z.inv_date BETWEEN ${w2ls}::date AND ${w2le}::date THEN z.gp ELSE 0 END), 0) as gly2,
          COUNT(CASE WHEN z.inv_date BETWEEN ${w2s}::date AND ${w2e}::date THEN 1 END)::numeric as i2,
          COUNT(CASE WHEN z.inv_date BETWEEN ${w2ls}::date AND ${w2le}::date THEN 1 END)::numeric as ily2,
          COUNT(DISTINCT CASE WHEN z.inv_date BETWEEN ${w2s}::date AND ${w2e}::date THEN z.cust END)::numeric as c2,
          COUNT(DISTINCT CASE WHEN z.inv_date BETWEEN ${w2ls}::date AND ${w2le}::date THEN z.cust END)::numeric as cly2,
          COALESCE(SUM(CASE WHEN z.inv_date BETWEEN ${w3s}::date AND ${w3e}::date THEN z.sales ELSE 0 END), 0) as s3,
          COALESCE(SUM(CASE WHEN z.inv_date BETWEEN ${w3ls}::date AND ${w3le}::date THEN z.sales ELSE 0 END), 0) as sly3,
          COALESCE(SUM(CASE WHEN z.inv_date BETWEEN ${w3s}::date AND ${w3e}::date THEN z.gp ELSE 0 END), 0) as g3,
          COALESCE(SUM(CASE WHEN z.inv_date BETWEEN ${w3ls}::date AND ${w3le}::date THEN z.gp ELSE 0 END), 0) as gly3,
          COUNT(CASE WHEN z.inv_date BETWEEN ${w3s}::date AND ${w3e}::date THEN 1 END)::numeric as i3,
          COUNT(CASE WHEN z.inv_date BETWEEN ${w3ls}::date AND ${w3le}::date THEN 1 END)::numeric as ily3,
          COUNT(DISTINCT CASE WHEN z.inv_date BETWEEN ${w3s}::date AND ${w3e}::date THEN z.cust END)::numeric as c3,
          COUNT(DISTINCT CASE WHEN z.inv_date BETWEEN ${w3ls}::date AND ${w3le}::date THEN z.cust END)::numeric as cly3,
          COALESCE(SUM(CASE WHEN z.inv_date BETWEEN ${w4s}::date AND ${w4e}::date THEN z.sales ELSE 0 END), 0) as s4,
          COALESCE(SUM(CASE WHEN z.inv_date BETWEEN ${w4ls}::date AND ${w4le}::date THEN z.sales ELSE 0 END), 0) as sly4,
          COALESCE(SUM(CASE WHEN z.inv_date BETWEEN ${w4s}::date AND ${w4e}::date THEN z.gp ELSE 0 END), 0) as g4,
          COALESCE(SUM(CASE WHEN z.inv_date BETWEEN ${w4ls}::date AND ${w4le}::date THEN z.gp ELSE 0 END), 0) as gly4,
          COUNT(CASE WHEN z.inv_date BETWEEN ${w4s}::date AND ${w4e}::date THEN 1 END)::numeric as i4,
          COUNT(CASE WHEN z.inv_date BETWEEN ${w4ls}::date AND ${w4le}::date THEN 1 END)::numeric as ily4,
          COUNT(DISTINCT CASE WHEN z.inv_date BETWEEN ${w4s}::date AND ${w4e}::date THEN z.cust END)::numeric as c4,
          COUNT(DISTINCT CASE WHEN z.inv_date BETWEEN ${w4ls}::date AND ${w4le}::date THEN z.cust END)::numeric as cly4,
          COALESCE(SUM(CASE WHEN z.inv_date BETWEEN ${w5s}::date AND ${w5e}::date THEN z.sales ELSE 0 END), 0) as s5,
          COALESCE(SUM(CASE WHEN z.inv_date BETWEEN ${w5ls}::date AND ${w5le}::date THEN z.sales ELSE 0 END), 0) as sly5,
          COALESCE(SUM(CASE WHEN z.inv_date BETWEEN ${w5s}::date AND ${w5e}::date THEN z.gp ELSE 0 END), 0) as g5,
          COALESCE(SUM(CASE WHEN z.inv_date BETWEEN ${w5ls}::date AND ${w5le}::date THEN z.gp ELSE 0 END), 0) as gly5,
          COUNT(CASE WHEN z.inv_date BETWEEN ${w5s}::date AND ${w5e}::date THEN 1 END)::numeric as i5,
          COUNT(CASE WHEN z.inv_date BETWEEN ${w5ls}::date AND ${w5le}::date THEN 1 END)::numeric as ily5,
          COUNT(DISTINCT CASE WHEN z.inv_date BETWEEN ${w5s}::date AND ${w5e}::date THEN z.cust END)::numeric as c5,
          COUNT(DISTINCT CASE WHEN z.inv_date BETWEEN ${w5ls}::date AND ${w5le}::date THEN z.cust END)::numeric as cly5
        FROM (
          SELECT
            h.inv_date::date as inv_date,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) as sales,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric, 0) as gp,
            NULLIF(TRIM(h.cust_num), '') as cust
          FROM public.nte_invoice_h h
          WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        AND h.inv_date IS NOT NULL
            AND h.inv_date::date BETWEEN ${trendStart}::date AND ${trendEnd}::date
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        ) z
      `,
      sql`
        SELECT
          COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as salesman,
          COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as name,
          COALESCE(NULLIF(TRIM(h.slsman), ''), '') as code,
          COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0)), 0) as sales,
          COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric, 0)), 0) as gp,
          COUNT(*)::numeric as invoices
        FROM public.nte_invoice_h h
        WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        AND h.inv_date IS NOT NULL
          AND h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date
          AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        GROUP BY COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown'), COALESCE(NULLIF(TRIM(h.slsman), ''), '')
        ORDER BY sales DESC NULLS LAST
        LIMIT 2000
      `,
    ]);

    const row = rows[0] || {};
    const built = salesScoreFromTotals(
      {
        sales: num(row.sales),
        salesLy: num(row.sales_ly),
        gp: num(row.gp),
        gpLy: num(row.gp_ly),
        invoices: num(row.invoices),
        invoicesLy: num(row.invoices_ly),
        customers: num(row.customers),
        customersLy: num(row.customers_ly),
      },
      weights
    );
    const grade = salesLetterGrade(built.score);

    const metrics: Record<string, any> = {};
    for (let i = 0; i < SALES_SCORE_METRIC_IDS.length; i++) {
      const id = SALES_SCORE_METRIC_IDS[i];
      metrics[id] = built.metrics[id];
    }

    const trendRow = trendRows[0] || {};
    const trend = [];
    for (let i = 0; i < windows.length; i++) {
      const scored = salesScoreFromTotals(windowTotals(trendRow, i), weights);
      trend.push({
        year: windows[i].year,
        month: windows[i].month,
        label: windows[i].label,
        score: scored.score,
      });
    }

    const lastPt = trend.length ? trend[trend.length - 1] : null;
    const prior = trend.length >= 2 ? trend[trend.length - 2] : null;
    const sixAgo = trend.length ? trend[0] : null;
    const lastScore = lastPt && lastPt.score != null ? lastPt.score : null;
    const priorScore = prior && prior.score != null ? prior.score : null;
    const sixScore = sixAgo && sixAgo.score != null ? sixAgo.score : null;
    const momDelta =
      lastScore != null && priorScore != null ? Math.round((lastScore - priorScore) * 10) / 10 : null;
    const sixDelta =
      lastScore != null && sixScore != null && trend.length >= 6
        ? Math.round((lastScore - sixScore) * 10) / 10
        : null;

    const trendSubtitle =
      "Each point is that calendar month vs the same month last year, using the current slider mix.";
    const momHint = "Last month compares this calendar month to the prior calendar month.";
    const sixHint = "Last 6 months compares this calendar month to the score from 6 months ago.";

    const format = parseExportFormat(request);
    if (format) {
      const exportRows = [];
      for (let i = 0; i < SALES_SCORE_METRICS.length; i++) {
        const meta = SALES_SCORE_METRICS[i];
        const row = metrics[meta.id];
        exportRows.push({
          metric: meta.name,
          current: row ? row.current : null,
          previous: row ? row.previous : null,
          yoyPct: row ? row.yoyPct : null,
          score: row ? row.score : null,
          weight: row ? row.weight : 0,
          contribution: row ? row.contribution : null,
        });
      }
      exportRows.push({
        metric: "Overall",
        current: built.score,
        previous: null,
        yoyPct: momDelta,
        score: built.score,
        weight: 100,
        contribution: built.score,
      });
      return respondTableExport({
        request: request,
        tenant: scoped.tenant,
        format: format,
        action: AUDIT_ACTIONS.EXPORT_SALES_SCORECARD,
        entityId: "sales-scorecard",
        filenameBase: "sales-scorecard",
        sheetName: "Sales scorecard",
        columns: [
          { key: "metric", label: "Metric" },
          { key: "current", label: "This year", format: "number" },
          { key: "previous", label: "Last year", format: "number" },
          { key: "yoyPct", label: "vs last year", format: "number" },
          { key: "score", label: "Score", format: "number" },
          { key: "weight", label: "Slider weight", format: "number" },
          { key: "contribution", label: "Points", format: "number" },
        ],
        rows: exportRows,
        note: "Overall grade " + grade.letter + " · " + (ytd.vsLabel || ""),
      });
    }

    const periodRows = [];
    const salesmanList = Array.isArray(salesmanRows) ? salesmanRows : [];
    for (let i = 0; i < salesmanList.length; i++) {
      const peer = salesmanList[i] || {};
      const sales = num(peer.sales);
      const gp = num(peer.gp);
      periodRows.push({
        salesman: peer.salesman,
        name: peer.name,
        code: peer.code,
        rank: i + 1,
        sales: sales,
        gp: gp,
        gpPct: gpPctFromSums(gp, sales),
        invoices: num(peer.invoices),
      });
    }

    return demoJson({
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
      invoices: num(row.invoices),
      invoicesLy: num(row.invoices_ly),
      metrics: metrics,
      rows: periodRows,
      mom: {
        delta: momDelta,
        priorScore: priorScore,
        priorLabel: prior ? prior.label : null,
        hint: momHint,
      },
      six: {
        delta: sixDelta,
        priorScore: sixScore,
        priorLabel: sixAgo ? sixAgo.label : null,
        hint: sixHint,
      },
      trend: trend,
      trendSubtitle: trendSubtitle,
    });
  } catch (e: any) {
    return internalErrorResponse(e, "sales-scorecard");
  }
}
