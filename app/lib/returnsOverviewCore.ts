// @ts-nocheck
import { getSql } from "./db";
import { presentReturnsOverviewForSession } from "./returnsOverviewPresent";
import { kpisFromSqlRow } from "./returnsMeasures";
import { isoDay, num, trendLabel } from "./returnsQuery";
import { resolveScopedTenantTags } from "./tenantScopeQuery";

/** Nested REPLACE is far cheaper than REGEXP_REPLACE on every invoice line. */
export const RETURNS_QTY_SQL = "NULLIF(REPLACE(REPLACE(TRIM(";

export const RETURNS_OVERVIEW_TODOS = [
  "TODO(backend): nte_invoice_d has no QTY.TO.SHIP; returns use QTY.SHP < 0.",
  "TODO(backend): nte_invoice_h / nte_invoice_d have no return reason or return-code column; /returns-dash/reasons is omitted.",
];

export const RETURNS_CORE_QUERY_CONTRACT = {
  usesRegexpReplace: false,
  usesCreateIndex: false,
  driveFromInvoiceHeader: true,
  invDatePredicate: "h.inv_date::date",
  qty: RETURNS_QTY_SQL,
  /** First paint scans the KPI / filter window only, not the 24-month chart range. */
  scanKpiWindowOnly: true,
  deferChartsAndCatalogs: true,
};

function todoNote(_todos) {
  return "";
}

/**
 * First-paint Returns Overview: return $ / lines / qty / GP vs sales for the
 * KPI window only. Drive from date-filtered headers, then nested-loop into lines.
 * Voided invoices (invoice number ending in V) are excluded.
 */
export async function loadReturnsOverviewCore(q) {
  const sql = getSql();
  const companyTag = q.companyTag == null ? null : q.companyTag;
  const tenantTags = resolveScopedTenantTags(q);
  const scanDates = [q.startDate, q.endDate, q.kpiStart, q.kpiEnd, q.prevStart, q.prevEnd].filter(Boolean).sort();
  const scanStart = scanDates[0];
  const scanEnd = scanDates[scanDates.length - 1];

  const bundled = await sql`
    WITH lines AS MATERIALIZED (
      SELECT
        h.inv_date::date as inv_date,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0) as qty,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) as ext,
        COALESCE(
          NULLIF(REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', ''), '')::numeric,
          NULLIF(REPLACE(REPLACE(TRIM(d."LINE.GP$"), ',', ''), ' ', ''), '')::numeric,
          0
        ) as gp
      FROM public.nte_invoice_h h
      INNER JOIN public.nte_invoice_d d
        ON d."INVOICE#" = h.invoice_num AND TRIM(d.tenant_id::text) = TRIM(h.tenant_id::text) AND UPPER(RIGHT(TRIM(h.invoice_num), 1)) <> 'V'
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date >= ${scanStart}::date
        AND h.inv_date::date <= ${scanEnd}::date
        AND (${q.salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.salesman}::text, ',')) AS x))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
        AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
        AND (
          ${q.customer}::text IS NULL
          OR LOWER(NULLIF(TRIM(h.cust_num), '')) = LOWER(${q.customer})
          OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer})
        )
        AND (${q.product}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${q.product}))
    )
    SELECT kind, label, n, sales, gp, qty, extra
    FROM (
      SELECT
        'kpi'::text as kind,
        'all'::text as label,
        COUNT(*) FILTER (WHERE qty < 0 AND (${q.startDate}::date IS NULL OR inv_date BETWEEN ${q.startDate}::date AND ${q.endDate}::date))::numeric as n,
        COALESCE(SUM(ABS(ext)) FILTER (WHERE qty < 0 AND (${q.startDate}::date IS NULL OR inv_date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)), 0) as sales,
        COALESCE(SUM(ABS(gp)) FILTER (WHERE qty < 0 AND (${q.startDate}::date IS NULL OR inv_date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)), 0) as gp,
        COALESCE(SUM(ABS(qty)) FILTER (WHERE qty < 0 AND (${q.startDate}::date IS NULL OR inv_date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)), 0) as qty,
        COALESCE(SUM(ext) FILTER (WHERE qty > 0 AND (${q.startDate}::date IS NULL OR inv_date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)), 0) as extra
      FROM lines
      UNION ALL
      SELECT 'yoy',
        'all',
        0::numeric,
        COALESCE(SUM(ABS(ext)) FILTER (WHERE qty < 0 AND inv_date BETWEEN ${q.kpiStart}::date AND ${q.kpiEnd}::date), 0),
        0::numeric,
        0::numeric,
        COALESCE(SUM(ABS(ext)) FILTER (WHERE qty < 0 AND inv_date BETWEEN ${q.prevStart}::date AND ${q.prevEnd}::date), 0)
      FROM lines
      UNION ALL
      SELECT
        'asof',
        COALESCE(MAX(inv_date)::text, ''),
        0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric
      FROM lines
      WHERE ${q.startDate}::date IS NULL OR inv_date BETWEEN ${q.startDate}::date AND ${q.endDate}::date
    ) x
  `;

  const windowRows = [];
  const yoyRows = [];
  const asOfRows = [];
  for (let i = 0; i < bundled.length; i++) {
    const row = bundled[i];
    const kind = String(row.kind || "");
    if (kind === "kpi") {
      windowRows.push({
        return_lines: row.n,
        return_sales: row.sales,
        return_gp: row.gp,
        return_qty: row.qty,
        gross_sales: row.extra,
      });
    } else if (kind === "yoy") {
      yoyRows.push({ current_sales: row.sales, prev_sales: row.extra });
    } else if (kind === "asof") {
      asOfRows.push({ as_of: row.label });
    }
  }

  const kpis = kpisFromSqlRow(windowRows[0] || {});
  const returnSales = kpis.returnSales;
  const grossSales = kpis.grossSales;
  const yoy = trendLabel(num(yoyRows[0]?.current_sales), num(yoyRows[0]?.prev_sales), q.vsLabel);
  const asOf = isoDay(asOfRows[0]?.as_of) || q.kpiEnd;

  return presentReturnsOverviewForSession({
    partial: "core",
    windows: {
      asOf,
      startDate: q.startDate,
      endDate: q.endDate,
      ytdStart: q.kpiStart,
      ytdEnd: q.kpiEnd,
      lytdStart: q.prevStart,
      lytdEnd: q.prevEnd,
    },
    catalogs: { customers: [], products: [] },
    todos: RETURNS_OVERVIEW_TODOS,
    ruleNote: todoNote(RETURNS_OVERVIEW_TODOS),
    qtyColumn: "QTY.SHP",
    hasReasons: false,
    kpis: {
      returnLines: kpis.returnLines,
      returnQty: kpis.returnQty,
      returnSales,
      returnGp: kpis.returnGp,
      grossSales,
      pctOfSales: kpis.pctOfSales,
      returnTrend: yoy.text,
      returnTrendUp: yoy.up === undefined ? undefined : !yoy.up,
    },
    monthly: [],
    topCustomers: [],
    topProducts: [],
    needsAttention: [],
  });
}
