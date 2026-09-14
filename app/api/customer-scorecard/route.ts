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
import { ytdLytdWindow } from "../../lib/years";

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

export async function GET(request: Request) {
  try {
    const sql = getSql();
    const { searchParams } = new URL(request.url);
    const { startDate, endDate, salesman, branch, year, month } = parseYearMonth(request);
    const ytd = ytdLytdWindow(year, month);
    const ytdStart = ytd.ytdStart;
    const ytdEnd = ytd.ytdEnd;
    const lytdStart = ytd.lytdStart;
    const lytdEnd = ytd.lytdEnd;
    const scanStart = minIso(startDate, lytdStart);
    const scanEnd = maxIso(endDate, ytdEnd);
    const customer = emptyToNull(searchParams.get("customer"));
    const weights = parseCustomerScoreWeightsFromSearch(searchParams);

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
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN line.sales ELSE 0 END), 0) as lytd
          FROM (
            SELECT
              COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
              COALESCE(NULLIF(TRIM(h.cust_nm), ''), COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as name,
              h.inv_date::date as inv_date,
              COALESCE(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric, 0) as sales,
              COALESCE(NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric, 0) as gp
            FROM public.nte_invoice_h h
            WHERE h.inv_date IS NOT NULL
              AND h.inv_date::date BETWEEN ${scanStart}::date AND ${scanEnd}::date
              AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
              AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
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
          LEFT JOIN public.nte_invoice_h h ON NULLIF(TRIM(h.invoice_num), '') = NULLIF(TRIM(p.invoice_num), '')
          WHERE (${startDate}::date IS NULL OR (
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
            AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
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
          ) c ON c.quote_num = NULLIF(TRIM(h.order_num), '')
          WHERE (${startDate}::date IS NULL OR (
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
            AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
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

    let selectedKey = customer;
    if (!selectedKey || !peers[selectedKey]) {
      selectedKey = scored.length ? scored[0].cust : null;
    }

    const customers = scored.map(function (row) {
      return { cust: row.cust, name: row.name };
    });

    if (!selectedKey || !peers[selectedKey]) {
      return NextResponse.json({
        weights: weights,
        vsLabel: ytd.vsLabel,
        peers: keys.length,
        customers: customers,
        selected: null,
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

    return NextResponse.json({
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
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
