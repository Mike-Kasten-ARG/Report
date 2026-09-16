// @ts-nocheck
// Return line = nte_invoice_d."QTY.SHP" < 0.
// Live /api/schema has ORIG.ORD.QTY, QTY.SHP, QTY.BO — there is no QTY.TO.SHIP.
// No reason / return-code column exists on nte_invoice_h or nte_invoice_d.
import { getSql } from "./db";
import { trailingScoreMonths } from "./years";
import {
  CATALOG_MAX,
  LINE_ROW_MAX,
  MONTHLY_MONTHS,
  ROLLUP_ROW_MAX,
  TOP_N,
  clampRate,
  isoDay,
  lineSortDir,
  lineSortKey,
  num,
  pad2,
  text,
  trendLabel,
  uniqueSorted,
} from "./returnsQuery";

function todoNote(todos: string[]) {
  return todos.length ? todos.join(" ") : "";
}

function sortRows(rows: any[], sortRaw: string | null) {
  const key = lineSortKey(sortRaw);
  const dir = lineSortDir(sortRaw);
  const sign = dir === "asc" ? 1 : -1;
  const out = rows.slice();
  out.sort((a, b) => {
    const va = a[key];
    const vb = b[key];
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    if (typeof va === "number" && typeof vb === "number") return (va - vb) * sign;
    return String(va).localeCompare(String(vb)) * sign;
  });
  return out;
}

export async function loadReturnsOverview(q) {
  const sql = getSql();
  const companyTag = q.companyTag == null ? null : q.companyTag;
  const todos = [
    "TODO(backend): nte_invoice_d has no QTY.TO.SHIP; returns use QTY.SHP < 0.",
    "TODO(backend): nte_invoice_h / nte_invoice_d have no return reason or return-code column; /returns-dash/reasons is omitted.",
  ];
  const months = trailingScoreMonths(q.year, q.month, MONTHLY_MONTHS);
  const monthStart = months[0].year + "-" + pad2(months[0].month) + "-01";
  const priorMonths = trailingScoreMonths(q.year ? q.year - 1 : null, q.month, MONTHLY_MONTHS);
  const priorStart = priorMonths[0].year + "-" + pad2(priorMonths[0].month) + "-01";
  const last = months[months.length - 1];
  const priorLast = priorMonths[priorMonths.length - 1];
  const monthEnd = last.year + "-" + pad2(last.month) + "-28";
  const priorEnd = priorLast.year + "-" + pad2(priorLast.month) + "-28";

  const [
    windowRows,
    yoyRows,
    monthlyRows,
    priorMonthlyRows,
    asOfRows,
    topCustRows,
    topProdRows,
    riseCustNow,
    riseCustPrev,
    riseProdNow,
    riseProdPrev,
    custCatalog,
    prodCatalog,
  ] = await Promise.all([
    sql`
      SELECT
        COUNT(CASE WHEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0 THEN 1 END) as return_lines,
        COALESCE(SUM(CASE WHEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0 THEN ABS(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0)) ELSE 0 END), 0) as return_qty,
        COALESCE(SUM(CASE WHEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0 THEN ABS(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0)) ELSE 0 END), 0) as return_sales,
        COALESCE(SUM(CASE WHEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0 THEN ABS(COALESCE(
          NULLIF(REGEXP_REPLACE(TRIM(d."LINE.NET.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
          NULLIF(REGEXP_REPLACE(TRIM(d."LINE.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
          0
        )) ELSE 0 END), 0) as return_gp,
        COALESCE(SUM(CASE WHEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) > 0 THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as gross_sales
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
        AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
        AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
        AND (${q.product}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${q.product}))
    `,
    sql`
      SELECT
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${q.kpiStart}::date AND ${q.kpiEnd}::date THEN ABS(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0)) ELSE 0 END), 0) as current_sales,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${q.prevStart}::date AND ${q.prevEnd}::date THEN ABS(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0)) ELSE 0 END), 0) as prev_sales
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0
        AND h.inv_date::date BETWEEN ${q.prevStart}::date AND ${q.kpiEnd}::date
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
        AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
        AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
        AND (${q.product}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${q.product}))
    `,
    sql`
      SELECT
        TO_CHAR(h.inv_date::date, 'YYYY-MM') as yearmonth,
        COALESCE(SUM(ABS(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0))), 0) as return_sales
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date >= ${monthStart}::date
        AND h.inv_date::date <= (${monthEnd}::date + INTERVAL '1 month' - INTERVAL '1 day')
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
        AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
        AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
        AND (${q.product}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${q.product}))
      GROUP BY TO_CHAR(h.inv_date::date, 'YYYY-MM')
      ORDER BY yearmonth
    `,
    sql`
      SELECT
        TO_CHAR(h.inv_date::date, 'YYYY-MM') as yearmonth,
        COALESCE(SUM(ABS(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0))), 0) as return_sales
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date >= ${priorStart}::date
        AND h.inv_date::date <= (${priorEnd}::date + INTERVAL '1 month' - INTERVAL '1 day')
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
        AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
        AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
        AND (${q.product}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${q.product}))
      GROUP BY TO_CHAR(h.inv_date::date, 'YYYY-MM')
      ORDER BY yearmonth
    `,
    sql`
      SELECT MAX(h.inv_date)::text as as_of
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND ((${q.productLine}::text IS NULL AND ${q.priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
            AND (${companyTag}::text IS NULL OR TRIM(ddim.tenant_id::text) = ${companyTag})
            AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
            AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
        ))
    `,
    sql`
      SELECT
        COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as label,
        COALESCE(SUM(ABS(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0))), 0) as value
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
        AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
        AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
        AND (${q.product}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${q.product}))
      GROUP BY 1
      ORDER BY value DESC NULLS LAST
      LIMIT ${TOP_N}
    `,
    sql`
      SELECT
        COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as label,
        COALESCE(SUM(ABS(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0))), 0) as value
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
        AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
        AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
        AND (${q.product}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${q.product}))
      GROUP BY 1
      ORDER BY value DESC NULLS LAST
      LIMIT ${TOP_N}
    `,
    sql`
      SELECT
        COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as label,
        COALESCE(SUM(ABS(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0))), 0) as value
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0
        AND h.inv_date::date BETWEEN ${q.kpiStart}::date AND ${q.kpiEnd}::date
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
        AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
      GROUP BY 1
    `,
    sql`
      SELECT
        COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as label,
        COALESCE(SUM(ABS(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0))), 0) as value
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0
        AND h.inv_date::date BETWEEN ${q.prevStart}::date AND ${q.prevEnd}::date
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
        AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
      GROUP BY 1
    `,
    sql`
      SELECT
        COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as label,
        COALESCE(SUM(ABS(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0))), 0) as value
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0
        AND h.inv_date::date BETWEEN ${q.kpiStart}::date AND ${q.kpiEnd}::date
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
        AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
      GROUP BY 1
    `,
    sql`
      SELECT
        COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as label,
        COALESCE(SUM(ABS(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0))), 0) as value
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0
        AND h.inv_date::date BETWEEN ${q.prevStart}::date AND ${q.prevEnd}::date
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
        AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
      GROUP BY 1
    `,
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as label
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
        AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
      ORDER BY 1
      LIMIT ${CATALOG_MAX}
    `,
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as label
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
        AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
      ORDER BY 1
      LIMIT ${CATALOG_MAX}
    `,
  ]);

  const k = windowRows[0] || {};
  const returnSales = num(k.return_sales);
  const grossSales = num(k.gross_sales);
  const yoy = trendLabel(num(yoyRows[0]?.current_sales), num(yoyRows[0]?.prev_sales), q.vsLabel);
  const currentMap: Record<string, number> = {};
  for (let i = 0; i < monthlyRows.length; i++) currentMap[String(monthlyRows[i].yearmonth)] = num(monthlyRows[i].return_sales);
  const priorMap: Record<string, number> = {};
  for (let i = 0; i < priorMonthlyRows.length; i++) priorMap[String(priorMonthlyRows[i].yearmonth)] = num(priorMonthlyRows[i].return_sales);
  const monthly = [];
  for (let i = 0; i < months.length; i++) {
    const yearmonth = months[i].year + "-" + pad2(months[i].month);
    const priorKey = priorMonths[i].year + "-" + pad2(priorMonths[i].month);
    monthly.push({
      yearmonth,
      current: currentMap[yearmonth] || 0,
      prior: priorMap[priorKey] || 0,
    });
  }

  function rising(nowRows: any[], prevRows: any[], hrefKind: string) {
    const prev: Record<string, number> = {};
    for (let i = 0; i < prevRows.length; i++) prev[String(prevRows[i].label)] = num(prevRows[i].value);
    const out = [];
    for (let i = 0; i < nowRows.length; i++) {
      const label = text(nowRows[i].label, "");
      const nowVal = num(nowRows[i].value);
      const prevVal = prev[label] || 0;
      if (!label || !(nowVal > 0) || !(nowVal > prevVal) || !(nowVal >= 250)) continue;
      const href =
        hrefKind === "customer"
          ? "/returns-dash/lines?customer=" + encodeURIComponent(label)
          : "/returns-dash/lines?product=" + encodeURIComponent(label);
      out.push({
        id: hrefKind + "-" + label,
        title: label,
        detail:
          "Return $ " +
          nowVal.toLocaleString("en-US", { maximumFractionDigits: 0 }) +
          " vs " +
          prevVal.toLocaleString("en-US", { maximumFractionDigits: 0 }) +
          " " +
          q.vsLabel,
        href,
        value: nowVal - prevVal,
      });
    }
    out.sort((a, b) => b.value - a.value);
    return out.slice(0, 4);
  }

  const needsAttention = rising(riseCustNow, riseCustPrev, "customer").concat(
    rising(riseProdNow, riseProdPrev, "product")
  );
  needsAttention.sort((a, b) => b.value - a.value);
  const attention = needsAttention.slice(0, 6);

  const topCustomers = [];
  for (let i = 0; i < topCustRows.length; i++) {
    topCustomers.push({ label: text(topCustRows[i].label, "Unknown"), value: num(topCustRows[i].value) });
  }
  const topProducts = [];
  for (let i = 0; i < topProdRows.length; i++) {
    topProducts.push({ label: text(topProdRows[i].label, "Unknown"), value: num(topProdRows[i].value) });
  }

  const asOf = isoDay(asOfRows[0]?.as_of) || q.kpiEnd;
  return {
    windows: {
      asOf,
      startDate: q.startDate,
      endDate: q.endDate,
      ytdStart: q.kpiStart,
      ytdEnd: q.kpiEnd,
      lytdStart: q.prevStart,
      lytdEnd: q.prevEnd,
    },
    catalogs: {
      customers: uniqueSorted((custCatalog || []).map((r) => text(r.label, ""))),
      products: uniqueSorted((prodCatalog || []).map((r) => text(r.label, ""))),
    },
    todos,
    ruleNote: todoNote(todos),
    qtyColumn: "QTY.SHP",
    hasReasons: false,
    kpis: {
      returnLines: num(k.return_lines),
      returnQty: num(k.return_qty),
      returnSales,
      returnGp: num(k.return_gp),
      grossSales,
      pctOfSales: clampRate(returnSales, grossSales),
      returnTrend: yoy.text,
      returnTrendUp: yoy.up === undefined ? undefined : !yoy.up,
    },
    monthly,
    topCustomers,
    topProducts,
    needsAttention: attention,
  };
}

export async function loadReturnLines(q, options?: { allRows?: boolean; limit?: number }) {
  const sql = getSql();
  const companyTag = q.companyTag == null ? null : q.companyTag;
  const limit = options && options.allRows ? 100000 : options && options.limit ? options.limit : LINE_ROW_MAX;
  const [countRows, rows] = await Promise.all([
    sql`
      SELECT COUNT(*) as matching
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
        AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
        AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
        AND (${q.product}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${q.product}))
        AND (
          ${q.q}::text IS NULL
          OR LOWER(COALESCE(TRIM(h.invoice_num), '')) LIKE LOWER('%' || ${q.q} || '%')
          OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), '')) LIKE LOWER('%' || ${q.q} || '%')
          OR LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), '')) LIKE LOWER('%' || ${q.q} || '%')
          OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.DESC"), ''), '')) LIKE LOWER('%' || ${q.q} || '%')
        )
    `,
    sql`
      SELECT
        h.invoice_num,
        h.inv_date,
        COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as customer,
        COALESCE(NULLIF(TRIM(h.cust_num), ''), '') as cust_num,
        COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as salesman,
        COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') as branch,
        COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as product,
        COALESCE(NULLIF(TRIM(d."PROD.DESC"), ''), '') as prod_desc,
        COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), '') as product_line,
        COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) as qty,
        ABS(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0)) as abs_qty,
        COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0) as line_ext,
        ABS(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0)) as sales,
        ABS(COALESCE(
          NULLIF(REGEXP_REPLACE(TRIM(d."LINE.NET.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
          NULLIF(REGEXP_REPLACE(TRIM(d."LINE.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
          0
        )) as gp
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
        AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
        AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
        AND (${q.product}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${q.product}))
        AND (
          ${q.q}::text IS NULL
          OR LOWER(COALESCE(TRIM(h.invoice_num), '')) LIKE LOWER('%' || ${q.q} || '%')
          OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), '')) LIKE LOWER('%' || ${q.q} || '%')
          OR LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), '')) LIKE LOWER('%' || ${q.q} || '%')
          OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.DESC"), ''), '')) LIKE LOWER('%' || ${q.q} || '%')
        )
      ORDER BY h.inv_date DESC NULLS LAST, h.invoice_num DESC
      LIMIT ${limit}
    `,
  ]);

  const mapped = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    mapped.push({
      invoice: text(r.invoice_num, ""),
      date: isoDay(r.inv_date),
      customer: text(r.customer, "Unknown"),
      custNum: text(r.cust_num, ""),
      salesman: text(r.salesman, "Unknown"),
      branch: text(r.branch, "Unknown"),
      product: text(r.product, "Unknown"),
      prodDesc: text(r.prod_desc, ""),
      productLine: text(r.product_line, ""),
      qty: num(r.qty),
      absQty: num(r.abs_qty),
      sales: num(r.sales),
      gp: num(r.gp),
    });
  }
  const sorted = sortRows(mapped, q.sort);
  const [custCatalog, prodCatalog] = await Promise.all([
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as label
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
        AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
      ORDER BY 1
      LIMIT ${CATALOG_MAX}
    `,
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as label
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
        AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
      ORDER BY 1
      LIMIT ${CATALOG_MAX}
    `,
  ]);

  return {
    catalogs: {
      customers: uniqueSorted((custCatalog || []).map((r) => text(r.label, ""))),
      products: uniqueSorted((prodCatalog || []).map((r) => text(r.label, ""))),
    },
    qtyColumn: "QTY.SHP",
    totals: { matching: num(countRows[0]?.matching), loaded: sorted.length },
    rows: sorted,
  };
}

export async function loadReturnCustomers(q) {
  const sql = getSql();
  const companyTag = q.companyTag == null ? null : q.companyTag;
  const rows = await sql`
    SELECT
      COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as customer,
      MAX(COALESCE(NULLIF(TRIM(h.cust_num), ''), '')) as cust_num,
      COUNT(CASE WHEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0 THEN 1 END) as line_count,
      COALESCE(SUM(CASE WHEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0 THEN ABS(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0)) ELSE 0 END), 0) as return_qty,
      COALESCE(SUM(CASE WHEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0 THEN ABS(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0)) ELSE 0 END), 0) as return_sales,
      COALESCE(SUM(CASE WHEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) > 0 THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as sales,
      MAX(CASE WHEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0 THEN h.inv_date END) as last_return
    FROM public.nte_invoice_d d
    INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
    WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
      AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
      AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
      AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
      AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
      AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
      AND (${q.product}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${q.product}))
    GROUP BY 1
    HAVING COALESCE(SUM(CASE WHEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0 THEN ABS(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0)) ELSE 0 END), 0) > 0
    ORDER BY return_sales DESC NULLS LAST
    LIMIT ${ROLLUP_ROW_MAX}
  `;
  const mapped = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const returnSales = num(r.return_sales);
    const sales = num(r.sales);
    mapped.push({
      customer: text(r.customer, "Unknown"),
      custNum: text(r.cust_num, ""),
      lineCount: num(r.line_count),
      returnQty: num(r.return_qty),
      returnSales,
      sales,
      pctOfSales: clampRate(returnSales, sales),
      lastReturn: isoDay(r.last_return),
    });
  }
  const catalogs = { customers: uniqueSorted(mapped.map((r) => r.customer)), products: [] as string[] };
  return { catalogs, qtyColumn: "QTY.SHP", rows: mapped };
}

export async function loadReturnProducts(q) {
  const sql = getSql();
  const companyTag = q.companyTag == null ? null : q.companyTag;
  const rows = await sql`
    SELECT
      COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as product,
      MAX(COALESCE(NULLIF(TRIM(d."PROD.DESC"), ''), '')) as prod_desc,
      MAX(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), '')) as product_line,
      COUNT(CASE WHEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0 THEN 1 END) as line_count,
      COALESCE(SUM(CASE WHEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0 THEN ABS(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0)) ELSE 0 END), 0) as return_qty,
      COALESCE(SUM(CASE WHEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0 THEN ABS(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0)) ELSE 0 END), 0) as return_sales,
      COALESCE(SUM(CASE WHEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) > 0 THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as sales
    FROM public.nte_invoice_d d
    INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
    WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
      AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
      AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
      AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
      AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
      AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
      AND (${q.product}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${q.product}))
    GROUP BY 1
    HAVING COALESCE(SUM(CASE WHEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) < 0 THEN ABS(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0)) ELSE 0 END), 0) > 0
    ORDER BY return_sales DESC NULLS LAST
    LIMIT ${ROLLUP_ROW_MAX}
  `;
  const mapped = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const returnSales = num(r.return_sales);
    const sales = num(r.sales);
    mapped.push({
      product: text(r.product, "Unknown"),
      prodDesc: text(r.prod_desc, ""),
      productLine: text(r.product_line, ""),
      lineCount: num(r.line_count),
      returnQty: num(r.return_qty),
      returnSales,
      sales,
      pctOfSales: clampRate(returnSales, sales),
    });
  }
  return {
    catalogs: { customers: [] as string[], products: uniqueSorted(mapped.map((r) => r.product)) },
    qtyColumn: "QTY.SHP",
    rows: mapped,
  };
}
