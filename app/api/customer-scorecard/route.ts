// @ts-nocheck
import { NextResponse } from "next/server";
import {
  CUSTOMER_SCORE_METRIC_IDS,
  buildCustomerScore,
  parseCustomerScoreWeightsFromSearch,
  percentileRank,
  type CustomerScoreMetricId,
} from "../../lib/customerScorecard";
import { getSql, parseYearMonth } from "../../lib/db";
import { trailingScoreWindows, trendScanBounds, ytdLytdWindow } from "../../lib/years";
import { requireApiTenant } from "../../lib/auth/sessionTenant";
import { AUDIT_ACTIONS } from "../../lib/audit";
import { parseExportFormat, respondTableExport } from "../../lib/export";
import { demoJson } from "../../lib/demo/session";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type PeerRow = {
  cust: string;
  name: string;
  sales: number;
  gp: number;
  gpPct: number | null;
  invoices: number;
  ytd: number;
  lytd: number;
  growth: number;
  growthPct: number | null;
  onTimePct: number | null;
  paid: number;
  conversionPct: number | null;
  quotes: number;
  monthSales: number[];
  monthGp: number[];
  monthSalesLy: number[];
  monthGpLy: number[];
};

function num(value: unknown) {
  return Number(value) || 0;
}

function nullNum(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function minIso(a: string, b: string) {
  return a < b ? a : b;
}

function maxIso(a: string, b: string) {
  return a > b ? a : b;
}

function emptyToNull(value: string | null) {
  const text = (value || "").trim();
  return text && text !== "all" ? text : null;
}

function collect(values: number[]) {
  return values.slice().sort(function (a, b) {
    return a - b;
  });
}

function monthSeries(row: any, prefix: string) {
  const out: number[] = [];
  for (let i = 0; i < 6; i++) out.push(num(row[prefix + i]));
  return out;
}

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const sql = getSql();
    const { searchParams } = new URL(request.url);
    const { startDate, endDate, salesman, branch, year, month } = parseYearMonth(request, undefined, scoped.salesmanScope);
    const ytd = ytdLytdWindow(year, month);
    const ytdStart = ytd.ytdStart;
    const ytdEnd = ytd.ytdEnd;
    const lytdStart = ytd.lytdStart;
    const lytdEnd = ytd.lytdEnd;
    const windows = trailingScoreWindows(year, month, new Date(), false);
    const trendBounds = trendScanBounds(windows);
    let scanStart = minIso(startDate, lytdStart);
    let scanEnd = maxIso(endDate, ytdEnd);
    scanStart = minIso(scanStart, trendBounds.start);
    scanEnd = maxIso(scanEnd, trendBounds.end);
    const customer = emptyToNull(searchParams.get("customer"));
    const singleOnly = searchParams.get("single") === "1";
    const customerMatch = singleOnly ? customer : null;
    const weights = parseCustomerScoreWeightsFromSearch(searchParams);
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

    const [invoiceRows, paidRows, quoteRows] = await Promise.all([
      sql`
        SELECT
          x.cust,
          x.name,
          x.sales,
          x.gp,
          x.invoices,
          x.ytd,
          x.lytd,
          x.s0, x.g0, x.sly0, x.gly0,
          x.s1, x.g1, x.sly1, x.gly1,
          x.s2, x.g2, x.sly2, x.gly2,
          x.s3, x.g3, x.sly3, x.gly3,
          x.s4, x.g4, x.sly4, x.gly4,
          x.s5, x.g5, x.sly5, x.gly5,
          (x.ytd - x.lytd) as growth,
          CASE WHEN x.lytd > 0 THEN ROUND(((x.ytd - x.lytd) / x.lytd) * 100, 1) ELSE NULL END as growth_pct,
          CASE WHEN x.sales > 0 THEN ROUND((x.gp / x.sales) * 100, 1) ELSE NULL END as gp_pct
        FROM (
          SELECT
            line.cust,
            MAX(line.name) as name,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${startDate}::date AND ${endDate}::date THEN line.sales ELSE 0 END), 0) as sales,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${startDate}::date AND ${endDate}::date THEN line.gp ELSE 0 END), 0) as gp,
            COUNT(CASE WHEN line.inv_date BETWEEN ${startDate}::date AND ${endDate}::date THEN 1 END) as invoices,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.sales ELSE 0 END), 0) as ytd,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN line.sales ELSE 0 END), 0) as lytd,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w0s}::date AND ${w0e}::date THEN line.sales ELSE 0 END), 0) as s0,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w0s}::date AND ${w0e}::date THEN line.gp ELSE 0 END), 0) as g0,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w0ls}::date AND ${w0le}::date THEN line.sales ELSE 0 END), 0) as sly0,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w0ls}::date AND ${w0le}::date THEN line.gp ELSE 0 END), 0) as gly0,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w1s}::date AND ${w1e}::date THEN line.sales ELSE 0 END), 0) as s1,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w1s}::date AND ${w1e}::date THEN line.gp ELSE 0 END), 0) as g1,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w1ls}::date AND ${w1le}::date THEN line.sales ELSE 0 END), 0) as sly1,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w1ls}::date AND ${w1le}::date THEN line.gp ELSE 0 END), 0) as gly1,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w2s}::date AND ${w2e}::date THEN line.sales ELSE 0 END), 0) as s2,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w2s}::date AND ${w2e}::date THEN line.gp ELSE 0 END), 0) as g2,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w2ls}::date AND ${w2le}::date THEN line.sales ELSE 0 END), 0) as sly2,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w2ls}::date AND ${w2le}::date THEN line.gp ELSE 0 END), 0) as gly2,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w3s}::date AND ${w3e}::date THEN line.sales ELSE 0 END), 0) as s3,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w3s}::date AND ${w3e}::date THEN line.gp ELSE 0 END), 0) as g3,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w3ls}::date AND ${w3le}::date THEN line.sales ELSE 0 END), 0) as sly3,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w3ls}::date AND ${w3le}::date THEN line.gp ELSE 0 END), 0) as gly3,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w4s}::date AND ${w4e}::date THEN line.sales ELSE 0 END), 0) as s4,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w4s}::date AND ${w4e}::date THEN line.gp ELSE 0 END), 0) as g4,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w4ls}::date AND ${w4le}::date THEN line.sales ELSE 0 END), 0) as sly4,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w4ls}::date AND ${w4le}::date THEN line.gp ELSE 0 END), 0) as gly4,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w5s}::date AND ${w5e}::date THEN line.sales ELSE 0 END), 0) as s5,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w5s}::date AND ${w5e}::date THEN line.gp ELSE 0 END), 0) as g5,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w5ls}::date AND ${w5le}::date THEN line.sales ELSE 0 END), 0) as sly5,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w5ls}::date AND ${w5le}::date THEN line.gp ELSE 0 END), 0) as gly5
          FROM (
            SELECT
              COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
              COALESCE(NULLIF(TRIM(h.cust_nm), ''), COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as name,
              h.inv_date::date as inv_date,
              COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) as sales,
              COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric, 0) as gp
            FROM public.nte_invoice_h h
            WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND h.inv_date IS NOT NULL
              AND h.inv_date::date BETWEEN ${scanStart}::date AND ${scanEnd}::date
              AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
              AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
              AND (${customerMatch}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${customerMatch}))
          ) line
          GROUP BY line.cust
        ) x
        WHERE x.sales > 0 OR x.ytd > 0 OR x.lytd > 0
        ORDER BY x.sales DESC
        LIMIT 8000
      `,
      sql`
        SELECT
          x.cust,
          MAX(x.name) as name,
          COUNT(*)::numeric as paid,
          CASE
            WHEN COUNT(*) > 0 THEN ROUND(
              (SUM(CASE WHEN x.paid_date IS NOT NULL AND x.due_date IS NOT NULL AND x.paid_date <= x.due_date THEN 1 ELSE 0 END)::numeric / COUNT(*)) * 100,
              1
            )
            ELSE NULL
          END as on_time_pct
        FROM (
          SELECT
            COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
            COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as name,
            CASE
              WHEN NULLIF(TRIM(p.paid_date), '') IS NULL THEN NULL
              WHEN TRIM(p.paid_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(p.paid_date)::timestamp::date
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END as paid_date,
            CASE
              WHEN NULLIF(TRIM(h.due_date::text), '') IS NULL THEN NULL
              WHEN TRIM(h.due_date::text) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.due_date::text)::timestamp::date
              WHEN TRIM(h.due_date::text) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h.due_date::text) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              ELSE NULL
            END as due_date
          FROM public.nte_accounting_invoice_paid p
          LEFT JOIN public.nte_invoice_h h ON NULLIF(TRIM(h.invoice_num), '') = NULLIF(TRIM(p.invoice_num), '') AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
          WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(p.tenant_id::text) = ${companyTag})
        AND (${startDate}::date IS NULL OR (
            CASE
              WHEN NULLIF(TRIM(p.paid_date), '') IS NULL THEN NULL
              WHEN TRIM(p.paid_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(p.paid_date)::timestamp::date
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END
          ) BETWEEN ${startDate}::date AND ${endDate}::date)
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND (${customerMatch}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${customerMatch}))
        ) x
        WHERE x.paid_date IS NOT NULL
        GROUP BY x.cust
        LIMIT 8000
      `,
      sql`
        SELECT
          x.cust,
          x.name,
          x.quotes,
          x.converted,
          CASE WHEN x.quotes > 0 THEN ROUND((x.converted / x.quotes) * 100, 1) ELSE NULL END as conversion_pct
        FROM (
          SELECT
            COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
            MAX(COALESCE(NULLIF(TRIM(h.cust_name), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as name,
            COUNT(*)::numeric as quotes,
            COUNT(c.quote_num)::numeric as converted
          FROM public.nte_quotes_h h
          LEFT JOIN (
            SELECT DISTINCT NULLIF(TRIM(quote_num), '') as quote_num
            FROM public.nte_quotes_converted
            WHERE (${companyTag}::text IS NULL OR TRIM(tenant_id::text) = ${companyTag})
          ) c ON c.quote_num = NULLIF(TRIM(h.order_num), '')
          WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND (${startDate}::date IS NULL OR (
            CASE
              WHEN NULLIF(TRIM(h.quote_date), '') IS NULL THEN NULL
              WHEN TRIM(h.quote_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.quote_date)::timestamp::date
              WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(h.quote_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END
          ) BETWEEN ${startDate}::date AND ${endDate}::date)
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND (${customerMatch}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${customerMatch}))
          GROUP BY COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')
        ) x
        WHERE x.quotes > 0
        LIMIT 8000
      `,
    ]);

    const peers: Record<string, PeerRow> = {};
    for (let i = 0; i < invoiceRows.length; i++) {
      const row = invoiceRows[i] as any;
      const cust = String(row.cust || "Unknown");
      peers[cust] = {
        cust: cust,
        name: String(row.name || cust),
        sales: num(row.sales),
        gp: num(row.gp),
        gpPct: nullNum(row.gp_pct),
        invoices: num(row.invoices),
        ytd: num(row.ytd),
        lytd: num(row.lytd),
        growth: num(row.growth),
        growthPct: nullNum(row.growth_pct),
        onTimePct: null,
        paid: 0,
        conversionPct: null,
        quotes: 0,
        monthSales: monthSeries(row, "s"),
        monthGp: monthSeries(row, "g"),
        monthSalesLy: monthSeries(row, "sly"),
        monthGpLy: monthSeries(row, "gly"),
      };
    }

    for (let i = 0; i < paidRows.length; i++) {
      const row = paidRows[i] as any;
      const cust = String(row.cust || "Unknown");
      if (!peers[cust]) continue;
      peers[cust].paid = num(row.paid);
      peers[cust].onTimePct = nullNum(row.on_time_pct);
    }

    for (let i = 0; i < quoteRows.length; i++) {
      const row = quoteRows[i] as any;
      const cust = String(row.cust || "Unknown");
      if (!peers[cust]) continue;
      peers[cust].quotes = num(row.quotes);
      peers[cust].conversionPct = nullNum(row.conversion_pct);
    }

    const keys = Object.keys(peers);
    const salesVals: number[] = [];
    const gpVals: number[] = [];
    const growthVals: number[] = [];
    const onTimeVals: number[] = [];
    const conversionVals: number[] = [];

    for (let i = 0; i < keys.length; i++) {
      const row = peers[keys[i]];
      if (row.sales > 0) salesVals.push(row.sales);
      if (row.gpPct != null && row.sales >= 1000) gpVals.push(row.gpPct);
      if (row.ytd !== 0 || row.lytd !== 0) growthVals.push(row.growth);
      if (row.onTimePct != null && row.paid >= 3) onTimeVals.push(row.onTimePct);
      if (row.conversionPct != null && row.quotes >= 3) conversionVals.push(row.conversionPct);
    }

    const salesSorted = collect(salesVals);
    const gpSorted = collect(gpVals);
    const growthSorted = collect(growthVals);
    const onTimeSorted = collect(onTimeVals);
    const conversionSorted = collect(conversionVals);

    function percentilesFor(row: PeerRow): Record<CustomerScoreMetricId, number | null> {
      return {
        sales: row.sales > 0 && salesSorted.length ? percentileRank(salesSorted, row.sales) : null,
        gpPct: row.gpPct != null && gpSorted.length ? percentileRank(gpSorted, row.gpPct) : null,
        growth: (row.ytd !== 0 || row.lytd !== 0) && growthSorted.length ? percentileRank(growthSorted, row.growth) : null,
        onTime: row.onTimePct != null && onTimeSorted.length ? percentileRank(onTimeSorted, row.onTimePct) : null,
        conversion: row.conversionPct != null && conversionSorted.length ? percentileRank(conversionSorted, row.conversionPct) : null,
      };
    }

    const peerCounts: Record<CustomerScoreMetricId, number> = {
      sales: salesSorted.length,
      gpPct: gpSorted.length,
      growth: growthSorted.length,
      onTime: onTimeSorted.length,
      conversion: conversionSorted.length,
    };

    const scored: { cust: string; name: string; sales: number; score: number }[] = [];
    for (let i = 0; i < keys.length; i++) {
      const row = peers[keys[i]];
      const built = buildCustomerScore({
        percentiles: percentilesFor(row),
        weights: weights,
        peers: peerCounts,
        raw: {
          sales: row.sales,
          gpPct: row.gpPct,
          growth: row.growthPct != null ? row.growthPct : row.growth,
          onTime: row.onTimePct,
          conversion: row.conversionPct,
        },
      });
      scored.push({ cust: row.cust, name: row.name, sales: row.sales, score: built.score });
    }

    scored.sort(function (a, b) {
      if (b.sales !== a.sales) return b.sales - a.sales;
      return a.name < b.name ? -1 : 1;
    });

    const byScore = scored.slice().sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return b.sales - a.sales;
    });

    const format = parseExportFormat(request);
    if (format) {
      const exportRows = [];
      for (let i = 0; i < byScore.length; i++) {
        const row = byScore[i];
        const peer = peers[row.cust];
        exportRows.push({
          rank: i + 1,
          cust: row.cust,
          name: row.name,
          score: row.score,
          sales: row.sales,
          gp: peer ? peer.gp : null,
          gpPct: peer ? peer.gpPct : null,
          ytd: peer ? peer.ytd : null,
          lytd: peer ? peer.lytd : null,
          growthPct: peer ? peer.growthPct : null,
          onTimePct: peer ? peer.onTimePct : null,
          conversionPct: peer ? peer.conversionPct : null,
          invoices: peer ? peer.invoices : null,
        });
      }
      return respondTableExport({
        request: request,
        tenant: scoped.tenant,
        format: format,
        action: AUDIT_ACTIONS.EXPORT_CUSTOMER_SCORECARD,
        entityId: "customer-scorecard-peers",
        filenameBase: "customer-scorecard-peers",
        sheetName: "Customer peers",
        columns: [
          { key: "rank", label: "Rank", format: "number" },
          { key: "cust", label: "Customer #" },
          { key: "name", label: "Customer" },
          { key: "score", label: "Score", format: "number" },
          { key: "sales", label: "Sales $", format: "money" },
          { key: "gp", label: "GP $", format: "money" },
          { key: "gpPct", label: "GP %", format: "number" },
          { key: "ytd", label: "YTD $", format: "money" },
          { key: "lytd", label: "LYTD $", format: "money" },
          { key: "growthPct", label: "Growth %", format: "number" },
          { key: "onTimePct", label: "On-time %", format: "number" },
          { key: "conversionPct", label: "Quote conv %", format: "number" },
          { key: "invoices", label: "Invoices", format: "number" },
        ],
        rows: exportRows,
      });
    }

    let selectedKey = customer;
    if (!selectedKey || !peers[selectedKey]) {
      selectedKey = scored.length ? scored[0].cust : null;
    }

    const customers = scored.map(function (row) {
      return { cust: row.cust, name: row.name };
    });

    function scoreSelectedMonth(monthIndex: number, row: PeerRow) {
      const salesValsM: number[] = [];
      const gpValsM: number[] = [];
      const growthValsM: number[] = [];
      for (let i = 0; i < keys.length; i++) {
        const peer = peers[keys[i]];
        const salesM = peer.monthSales[monthIndex] || 0;
        const gpM = peer.monthGp[monthIndex] || 0;
        const salesLyM = peer.monthSalesLy[monthIndex] || 0;
        const gpPctM = salesM > 0 ? Math.round((gpM / salesM) * 1000) / 10 : null;
        if (salesM > 0) salesValsM.push(salesM);
        if (gpPctM != null && salesM >= 1000) gpValsM.push(gpPctM);
        if (salesM !== 0 || salesLyM !== 0) growthValsM.push(salesM - salesLyM);
      }
      const salesSortedM = collect(salesValsM);
      const gpSortedM = collect(gpValsM);
      const growthSortedM = collect(growthValsM);
      const salesM = row.monthSales[monthIndex] || 0;
      const gpM = row.monthGp[monthIndex] || 0;
      const salesLyM = row.monthSalesLy[monthIndex] || 0;
      const gpPctM = salesM > 0 ? Math.round((gpM / salesM) * 1000) / 10 : null;
      const growthM = salesM - salesLyM;
      const currentPct = percentilesFor(row);
      return buildCustomerScore({
        percentiles: {
          sales: salesM > 0 && salesSortedM.length ? percentileRank(salesSortedM, salesM) : null,
          gpPct: gpPctM != null && gpSortedM.length ? percentileRank(gpSortedM, gpPctM) : null,
          growth:
            (salesM !== 0 || salesLyM !== 0) && growthSortedM.length
              ? percentileRank(growthSortedM, growthM)
              : null,
          onTime: currentPct.onTime,
          conversion: currentPct.conversion,
        },
        weights: weights,
        peers: {
          sales: salesSortedM.length,
          gpPct: gpSortedM.length,
          growth: growthSortedM.length,
          onTime: peerCounts.onTime,
          conversion: peerCounts.conversion,
        },
        raw: {
          sales: salesM,
          gpPct: gpPctM,
          growth: growthM,
          onTime: row.onTimePct,
          conversion: row.conversionPct,
        },
      });
    }

    function trendFor(row: PeerRow | null) {
      const trend = [];
      if (!row) return trend;
      for (let i = 0; i < windows.length; i++) {
        const scoredMonth = scoreSelectedMonth(i, row);
        trend.push({
          year: windows[i].year,
          month: windows[i].month,
          label: windows[i].label,
          score: scoredMonth.score,
        });
      }
      return trend;
    }

    const trendSubtitle =
      "Each point is that calendar month vs the same peers on sales, GP%, and growth; on-time and quotes stay this period's values, current slider mix.";
    const momHint = "Last month compares this calendar month to the prior calendar month.";
    const sixHint = "Last 6 months compares this calendar month to the score from 6 months ago.";

    if (!selectedKey || !peers[selectedKey]) {
      return demoJson({
        weights: weights,
        vsLabel: ytd.vsLabel,
        peers: keys.length,
        customers: customers,
        selected: null,
        mom: { delta: null, priorScore: null, priorLabel: null, hint: momHint },
        six: { delta: null, priorScore: null, priorLabel: null, hint: sixHint },
        trend: [],
        trendSubtitle: trendSubtitle,
      });
    }

    const selectedRow = peers[selectedKey];
    const selectedPct = percentilesFor(selectedRow);
    const built = buildCustomerScore({
      percentiles: selectedPct,
      weights: weights,
      peers: peerCounts,
      raw: {
        sales: selectedRow.sales,
        gpPct: selectedRow.gpPct,
        growth: selectedRow.growthPct != null ? selectedRow.growthPct : selectedRow.growth,
        onTime: selectedRow.onTimePct,
        conversion: selectedRow.conversionPct,
      },
    });

    let rank = 0;
    for (let i = 0; i < byScore.length; i++) {
      if (byScore[i].cust === selectedKey) {
        rank = i + 1;
        break;
      }
    }

    const metrics: Record<string, any> = {};
    for (let i = 0; i < CUSTOMER_SCORE_METRIC_IDS.length; i++) {
      const id = CUSTOMER_SCORE_METRIC_IDS[i];
      metrics[id] = built.metrics[id];
    }

    const trend = trendFor(selectedRow);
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

    return demoJson({
      weights: weights,
      vsLabel: ytd.vsLabel,
      peers: keys.length,
      customers: customers,
      selected: {
        cust: selectedRow.cust,
        name: selectedRow.name,
        score: built.score,
        rank: rank,
        usableWeight: built.usableWeight,
        invoices: selectedRow.invoices,
        paid: selectedRow.paid,
        quotes: selectedRow.quotes,
        ytd: selectedRow.ytd,
        lytd: selectedRow.lytd,
        growth: selectedRow.growth,
        growthPct: selectedRow.growthPct,
        gp: selectedRow.gp,
        metrics: metrics,
      },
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
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
