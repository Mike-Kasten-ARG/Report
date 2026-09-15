// @ts-nocheck
// Margin dash: company KPIs from nte_invoice_h (mdse_amt, inv_net_gp_dollar) — same as /api/kpis.
// Product rollups from nte_invoice_d LINE.EXT + LINE.NET.GP$ (fallback LINE.GP$).
// Customer rollups from invoice headers unless a product filter is set, then line-level.
// No list-price / standard-cost column exists on these extracts; COGS is sales − GP$.
import { getSql } from "./db";
import { trailingScoreMonths } from "./years";
import {
  CATALOG_MAX,
  EROSION_MIN_PTS,
  MIN_SALES_FOR_PCT,
  MONTHLY_MONTHS,
  ROLLUP_ROW_MAX,
  TOP_N,
  erosionDollars,
  gpPct,
  isoDay,
  num,
  pad2,
  ptsDelta,
  text,
  trendLabel,
  uniqueSorted,
} from "./marginQuery";

function todoNote(todos) {
  return todos.length ? todos.join(" ") : "";
}

function ptsTrend(currentPct, previousPct, vsLabel) {
  if (currentPct == null || previousPct == null) {
    return { text: undefined, up: undefined };
  }
  const d = Math.round((currentPct - previousPct) * 10) / 10;
  return {
    text: (d >= 0 ? "+" : "") + d + " pts vs " + vsLabel,
    up: d >= 0,
  };
}

function mapProduct(r) {
  const sales = num(r.sales);
  const gp = num(r.gp);
  const units = num(r.units);
  const pct = gpPct(gp, sales);
  return {
    product: text(r.product, "Unknown"),
    prodDesc: text(r.description || r.prod_desc, ""),
    productLine: text(r.product_line, ""),
    sales,
    gp,
    gpPct: pct,
    cost: Math.round((sales - gp) * 100) / 100,
    units,
    hits: num(r.hits),
    asp: units !== 0 ? Math.round((sales / units) * 100) / 100 : null,
  };
}

function mapCustomer(r) {
  const sales = num(r.sales);
  const gp = num(r.gp);
  const pct = gpPct(gp, sales);
  return {
    customer: text(r.customer || r.name, "Unknown"),
    custNum: text(r.cust_num || r.cust, ""),
    invoices: num(r.invoices),
    sales,
    gp,
    gpPct: pct,
    cost: Math.round((sales - gp) * 100) / 100,
  };
}

function risingErosion(nowRows, prevRows, hrefKind, vsLabel) {
  const prev = {};
  for (let i = 0; i < prevRows.length; i++) {
    const label = text(prevRows[i].label, "");
    if (!label) continue;
    prev[label] = {
      sales: num(prevRows[i].sales),
      gp: num(prevRows[i].gp),
      cust: text(prevRows[i].cust, ""),
    };
  }
  const out = [];
  for (let i = 0; i < nowRows.length; i++) {
    const label = text(nowRows[i].label, "");
    const sales = num(nowRows[i].sales);
    const gp = num(nowRows[i].gp);
    const nowPct = gpPct(gp, sales);
    const prior = prev[label] || { sales: 0, gp: 0, cust: "" };
    const prevPct = gpPct(prior.gp, prior.sales);
    const lost = erosionDollars(sales, nowPct, prevPct);
    const pts = ptsDelta(nowPct, prevPct);
    if (!label || !(sales >= MIN_SALES_FOR_PCT) || pts == null || !(pts <= -EROSION_MIN_PTS) || !(lost > 0)) continue;
    const cust = text(nowRows[i].cust, "") || prior.cust;
    const href =
      hrefKind === "customer"
        ? "/margin-dash/customers?customer=" + encodeURIComponent(label)
        : "/margin-dash/products?product=" + encodeURIComponent(label);
    out.push({
      id: hrefKind + "-" + label,
      title: label,
      detail:
        "GP% " +
        nowPct.toFixed(1) +
        " vs " +
        prevPct.toFixed(1) +
        " " +
        vsLabel +
        " · " +
        lost.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }) +
        " given up at this year's sales",
      href,
      value: lost,
      pts,
      kind: hrefKind,
      product: hrefKind === "product" ? label : "",
      customer: hrefKind === "customer" ? label : "",
      cust,
    });
  }
  out.sort((a, b) => b.value - a.value);
  return out.slice(0, 6);
}

export async function loadMarginOverview(q) {
  const sql = getSql();
  const companyTag = q.companyTag == null ? null : q.companyTag;
  const todos = [
    "Company KPIs use nte_invoice_h.mdse_amt and inv_net_gp_dollar (same source as /api/kpis grossProfitPct).",
    "Product margin uses nte_invoice_d LINE.EXT and LINE.NET.GP$ (fallback LINE.GP$).",
    "COGS is sales − GP$ — there is no stored cost column on these invoices.",
    "No list-price column exists on nte_invoice_h / nte_invoice_d, so list-vs-invoice price variance is omitted.",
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
    topProdGp,
    bottomProdPct,
    topCustGp,
    bottomCustPct,
    riseProdNow,
    riseProdPrev,
    riseCustNow,
    riseCustPrev,
    custCatalog,
    prodCatalog,
  ] = await Promise.all([
    sql`
      SELECT
        COUNT(*) as invoice_count,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric), 0) as sales,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric), 0) as gp
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
    `,
    sql`
      SELECT
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${q.kpiStart}::date AND ${q.kpiEnd}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as current_sales,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${q.kpiStart}::date AND ${q.kpiEnd}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as current_gp,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${q.prevStart}::date AND ${q.prevEnd}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as prev_sales,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${q.prevStart}::date AND ${q.prevEnd}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as prev_gp
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND h.inv_date::date BETWEEN ${q.prevStart}::date AND ${q.kpiEnd}::date
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
    `,
    sql`
      SELECT
        TO_CHAR(h.inv_date::date, 'YYYY-MM') as yearmonth,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric), 0) as sales,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric), 0) as gp
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date >= ${monthStart}::date
        AND h.inv_date::date <= (${monthEnd}::date + INTERVAL '1 month' - INTERVAL '1 day')
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
      GROUP BY TO_CHAR(h.inv_date::date, 'YYYY-MM')
      ORDER BY yearmonth
    `,
    sql`
      SELECT
        TO_CHAR(h.inv_date::date, 'YYYY-MM') as yearmonth,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric), 0) as sales,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric), 0) as gp
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date >= ${priorStart}::date
        AND h.inv_date::date <= (${priorEnd}::date + INTERVAL '1 month' - INTERVAL '1 day')
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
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
    `,
    sql`
      SELECT
        x.product as label,
        x.sales,
        x.gp,
        CASE WHEN x.sales > 0 THEN ROUND((x.gp / x.sales) * 100, 1) ELSE NULL END as gp_pct
      FROM (
        SELECT
          COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as product,
          COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as sales,
          COALESCE(SUM(COALESCE(
            NULLIF(REGEXP_REPLACE(TRIM(d."LINE.NET.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
            NULLIF(REGEXP_REPLACE(TRIM(d."LINE.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
            0
          )), 0) as gp
        FROM public.nte_invoice_d d
        INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        WHERE 1=1
          AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
          AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
          AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
          AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
          AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
          AND (${q.product}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${q.product}))
        GROUP BY 1
      ) x
      ORDER BY x.gp DESC NULLS LAST
      LIMIT ${TOP_N}
    `,
    sql`
      SELECT
        x.product as label,
        x.sales,
        x.gp,
        CASE WHEN x.sales > 0 THEN ROUND((x.gp / x.sales) * 100, 1) ELSE NULL END as gp_pct
      FROM (
        SELECT
          COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as product,
          COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as sales,
          COALESCE(SUM(COALESCE(
            NULLIF(REGEXP_REPLACE(TRIM(d."LINE.NET.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
            NULLIF(REGEXP_REPLACE(TRIM(d."LINE.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
            0
          )), 0) as gp
        FROM public.nte_invoice_d d
        INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        WHERE 1=1
          AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
          AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
          AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
          AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
          AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
          AND (${q.product}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${q.product}))
        GROUP BY 1
      ) x
      WHERE x.sales >= ${MIN_SALES_FOR_PCT}
      ORDER BY (x.gp / x.sales) ASC NULLS LAST
      LIMIT ${TOP_N}
    `,
    sql`
      SELECT
        COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as label,
        COALESCE(NULLIF(TRIM(h.cust_num), ''), '') as cust,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric), 0) as sales,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric), 0) as gp
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
      GROUP BY 1, 2
      ORDER BY gp DESC NULLS LAST
      LIMIT ${TOP_N}
    `,
    sql`
      SELECT
        x.label,
        x.cust,
        x.sales,
        x.gp
      FROM (
        SELECT
          COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as label,
          COALESCE(NULLIF(TRIM(h.cust_num), ''), '') as cust,
          COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric), 0) as sales,
          COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric), 0) as gp
        FROM public.nte_invoice_h h
        WHERE 1=1
          AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
          AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
          AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
          AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
          AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
        GROUP BY 1, 2
      ) x
      WHERE x.sales >= ${MIN_SALES_FOR_PCT}
      ORDER BY (x.gp / x.sales) ASC NULLS LAST
      LIMIT ${TOP_N}
    `,
    sql`
      SELECT
        COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as label,
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as sales,
        COALESCE(SUM(COALESCE(
          NULLIF(REGEXP_REPLACE(TRIM(d."LINE.NET.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
          NULLIF(REGEXP_REPLACE(TRIM(d."LINE.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
          0
        )), 0) as gp
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND h.inv_date::date BETWEEN ${q.kpiStart}::date AND ${q.kpiEnd}::date
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
      GROUP BY 1
    `,
    sql`
      SELECT
        COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as label,
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as sales,
        COALESCE(SUM(COALESCE(
          NULLIF(REGEXP_REPLACE(TRIM(d."LINE.NET.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
          NULLIF(REGEXP_REPLACE(TRIM(d."LINE.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
          0
        )), 0) as gp
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND h.inv_date::date BETWEEN ${q.prevStart}::date AND ${q.prevEnd}::date
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
      GROUP BY 1
    `,
    sql`
      SELECT
        COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as label,
        COALESCE(NULLIF(TRIM(h.cust_num), ''), '') as cust,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric), 0) as sales,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric), 0) as gp
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND h.inv_date::date BETWEEN ${q.kpiStart}::date AND ${q.kpiEnd}::date
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
      GROUP BY 1, 2
    `,
    sql`
      SELECT
        COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as label,
        COALESCE(NULLIF(TRIM(h.cust_num), ''), '') as cust,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric), 0) as sales,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric), 0) as gp
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND h.inv_date::date BETWEEN ${q.prevStart}::date AND ${q.prevEnd}::date
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
      GROUP BY 1, 2
    `,
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as label
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
      ORDER BY 1
      LIMIT ${CATALOG_MAX}
    `,
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as label
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
      ORDER BY 1
      LIMIT ${CATALOG_MAX}
    `,
  ]);

  const k = windowRows[0] || {};
  const sales = num(k.sales);
  const gp = num(k.gp);
  const invoices = num(k.invoice_count);
  const currentSales = num(yoyRows[0]?.current_sales);
  const currentGp = num(yoyRows[0]?.current_gp);
  const prevSales = num(yoyRows[0]?.prev_sales);
  const prevGp = num(yoyRows[0]?.prev_gp);
  const salesTrend = trendLabel(currentSales, prevSales, q.vsLabel);
  const gpTrend = trendLabel(currentGp, prevGp, q.vsLabel);
  const pctNow = gpPct(currentGp, currentSales);
  const pctPrev = gpPct(prevGp, prevSales);
  const pctTrend = ptsTrend(pctNow, pctPrev, q.vsLabel);

  const currentMap = {};
  for (let i = 0; i < monthlyRows.length; i++) {
    currentMap[String(monthlyRows[i].yearmonth)] = {
      sales: num(monthlyRows[i].sales),
      gp: num(monthlyRows[i].gp),
    };
  }
  const priorMap = {};
  for (let i = 0; i < priorMonthlyRows.length; i++) {
    priorMap[String(priorMonthlyRows[i].yearmonth)] = {
      sales: num(priorMonthlyRows[i].sales),
      gp: num(priorMonthlyRows[i].gp),
    };
  }
  const monthly = [];
  for (let i = 0; i < months.length; i++) {
    const yearmonth = months[i].year + "-" + pad2(months[i].month);
    const priorKey = priorMonths[i].year + "-" + pad2(priorMonths[i].month);
    const cur = currentMap[yearmonth] || { sales: 0, gp: 0 };
    const prior = priorMap[priorKey] || { sales: 0, gp: 0 };
    monthly.push({
      yearmonth,
      sales: cur.sales,
      gp: cur.gp,
      gpPct: gpPct(cur.gp, cur.sales),
      priorSales: prior.sales,
      priorGp: prior.gp,
      priorGpPct: gpPct(prior.gp, prior.sales),
    });
  }

  function barRows(rows, valueKey) {
    const out = [];
    for (let i = 0; i < rows.length; i++) {
      const salesN = num(rows[i].sales);
      const gpN = num(rows[i].gp);
      out.push({
        label: text(rows[i].label, "Unknown"),
        value: valueKey === "gpPct" ? num(rows[i].gp_pct) : num(rows[i][valueKey]),
        sales: salesN,
        gp: gpN,
        gpPct: gpPct(gpN, salesN),
        cust: text(rows[i].cust, ""),
      });
    }
    return out;
  }

  const needsAttention = risingErosion(riseProdNow, riseProdPrev, "product", q.vsLabel).concat(
    risingErosion(riseCustNow, riseCustPrev, "customer", q.vsLabel)
  );
  needsAttention.sort((a, b) => b.value - a.value);

  return {
    windows: {
      asOf: isoDay(asOfRows[0]?.as_of) || q.kpiEnd,
      startDate: q.startDate,
      endDate: q.endDate,
      ytdStart: q.kpiStart,
      ytdEnd: q.kpiEnd,
      lytdStart: q.prevStart,
      lytdEnd: q.prevEnd,
      vsLabel: q.vsLabel,
    },
    catalogs: {
      customers: uniqueSorted((custCatalog || []).map((r) => text(r.label, ""))),
      products: uniqueSorted((prodCatalog || []).map((r) => text(r.label, ""))),
    },
    todos,
    ruleNote: todoNote(todos),
    kpis: {
      sales,
      gp,
      gpPct: gpPct(gp, sales),
      cost: Math.round((sales - gp) * 100) / 100,
      invoices,
      avgGp: invoices > 0 ? Math.round((gp / invoices) * 100) / 100 : 0,
      salesTrend: salesTrend.text,
      salesTrendUp: salesTrend.up,
      gpTrend: gpTrend.text,
      gpTrendUp: gpTrend.up,
      gpPctTrend: pctTrend.text,
      gpPctTrendUp: pctTrend.up,
    },
    monthly,
    topProductsGp: barRows(topProdGp, "gp"),
    bottomProductsPct: barRows(bottomProdPct, "gpPct"),
    topCustomersGp: barRows(topCustGp, "gp"),
    bottomCustomersPct: barRows(bottomCustPct, "gpPct"),
    needsAttention: needsAttention.slice(0, 8),
  };
}

export async function loadMarginProducts(q) {
  const sql = getSql();
  const companyTag = q.companyTag == null ? null : q.companyTag;
  const [rows, custCatalog] = await Promise.all([
    sql`
      SELECT
        COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as product,
        MAX(COALESCE(NULLIF(TRIM(d."PROD.DESC"), ''), '')) as description,
        MAX(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), '')) as product_line,
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as sales,
        COALESCE(SUM(COALESCE(
          NULLIF(REGEXP_REPLACE(TRIM(d."LINE.NET.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
          NULLIF(REGEXP_REPLACE(TRIM(d."LINE.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
          0
        )), 0) as gp,
        COALESCE(SUM(COALESCE(
          NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric,
          NULLIF(REGEXP_REPLACE(TRIM(d."ORIG.ORD.QTY"), '[,[:space:]]', '', 'g'), '')::numeric,
          0
        )), 0) as units,
        COUNT(DISTINCT NULLIF(TRIM(d."INVOICE#"), '')) as hits
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
        AND (${q.product}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${q.product}))
        AND (
          ${q.q}::text IS NULL
          OR LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), '')) LIKE LOWER('%' || ${q.q} || '%')
          OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.DESC"), ''), '')) LIKE LOWER('%' || ${q.q} || '%')
        )
      GROUP BY 1
      HAVING COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) <> 0
          OR COALESCE(SUM(COALESCE(
            NULLIF(REGEXP_REPLACE(TRIM(d."LINE.NET.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
            NULLIF(REGEXP_REPLACE(TRIM(d."LINE.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
            0
          )), 0) <> 0
      ORDER BY gp DESC NULLS LAST
      LIMIT ${ROLLUP_ROW_MAX}
    `,
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as label
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
      ORDER BY 1
      LIMIT ${CATALOG_MAX}
    `,
  ]);

  const mapped = [];
  for (let i = 0; i < rows.length; i++) mapped.push(mapProduct(rows[i]));
  return {
    catalogs: {
      customers: uniqueSorted((custCatalog || []).map((r) => text(r.label, ""))),
      products: uniqueSorted(mapped.map((r) => r.product)),
    },
    minSalesForPct: MIN_SALES_FOR_PCT,
    rows: mapped,
  };
}

export async function loadMarginCustomers(q) {
  const sql = getSql();
  const companyTag = q.companyTag == null ? null : q.companyTag;
  const rows = q.product
    ? await sql`
        SELECT
          COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as customer,
          MAX(COALESCE(NULLIF(TRIM(h.cust_num), ''), '')) as cust_num,
          COUNT(DISTINCT h.invoice_num) as invoices,
          COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as sales,
          COALESCE(SUM(COALESCE(
            NULLIF(REGEXP_REPLACE(TRIM(d."LINE.NET.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
            NULLIF(REGEXP_REPLACE(TRIM(d."LINE.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
            0
          )), 0) as gp
        FROM public.nte_invoice_d d
        INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        WHERE 1=1
          AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
          AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
          AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
          AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
          AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
          AND (${q.product}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${q.product}))
        GROUP BY 1
        HAVING COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) <> 0
            OR COALESCE(SUM(COALESCE(
              NULLIF(REGEXP_REPLACE(TRIM(d."LINE.NET.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
              NULLIF(REGEXP_REPLACE(TRIM(d."LINE.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
              0
            )), 0) <> 0
        ORDER BY gp DESC NULLS LAST
        LIMIT ${ROLLUP_ROW_MAX}
      `
    : await sql`
        SELECT
          COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as customer,
          MAX(COALESCE(NULLIF(TRIM(h.cust_num), ''), '')) as cust_num,
          COUNT(*) as invoices,
          COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric), 0) as sales,
          COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric), 0) as gp
        FROM public.nte_invoice_h h
        WHERE 1=1
          AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
          AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
          AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
          AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
          AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
          AND (
            ${q.q}::text IS NULL
            OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), '')) LIKE LOWER('%' || ${q.q} || '%')
          )
        GROUP BY 1
        HAVING COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric), 0) <> 0
            OR COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric), 0) <> 0
        ORDER BY gp DESC NULLS LAST
        LIMIT ${ROLLUP_ROW_MAX}
      `;

  const prodCatalog = await sql`
    SELECT DISTINCT COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as label
    FROM public.nte_invoice_d d
    INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
    WHERE 1=1
      AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
      AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
      AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
      AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
    ORDER BY 1
    LIMIT ${CATALOG_MAX}
  `;

  const mapped = [];
  for (let i = 0; i < rows.length; i++) mapped.push(mapCustomer(rows[i]));
  return {
    catalogs: {
      customers: uniqueSorted(mapped.map((r) => r.customer)),
      products: uniqueSorted((prodCatalog || []).map((r) => text(r.label, ""))),
    },
    source: q.product ? "lines" : "headers",
    minSalesForPct: MIN_SALES_FOR_PCT,
    rows: mapped,
  };
}

export async function loadMarginTrends(q) {
  const sql = getSql();
  const companyTag = q.companyTag == null ? null : q.companyTag;
  const months = trailingScoreMonths(q.year, q.month, MONTHLY_MONTHS);
  const monthStart = months[0].year + "-" + pad2(months[0].month) + "-01";
  const priorMonths = trailingScoreMonths(q.year ? q.year - 1 : null, q.month, MONTHLY_MONTHS);
  const priorStart = priorMonths[0].year + "-" + pad2(priorMonths[0].month) + "-01";
  const last = months[months.length - 1];
  const priorLast = priorMonths[priorMonths.length - 1];
  const monthEnd = last.year + "-" + pad2(last.month) + "-28";
  const priorEnd = priorLast.year + "-" + pad2(priorLast.month) + "-28";

  const [monthlyRows, priorMonthlyRows, prodNow, prodPrev, custNow, custPrev] = await Promise.all([
    sql`
      SELECT
        TO_CHAR(h.inv_date::date, 'YYYY-MM') as yearmonth,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric), 0) as sales,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric), 0) as gp
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date >= ${monthStart}::date
        AND h.inv_date::date <= (${monthEnd}::date + INTERVAL '1 month' - INTERVAL '1 day')
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
      GROUP BY TO_CHAR(h.inv_date::date, 'YYYY-MM')
      ORDER BY yearmonth
    `,
    sql`
      SELECT
        TO_CHAR(h.inv_date::date, 'YYYY-MM') as yearmonth,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric), 0) as sales,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric), 0) as gp
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date >= ${priorStart}::date
        AND h.inv_date::date <= (${priorEnd}::date + INTERVAL '1 month' - INTERVAL '1 day')
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
      GROUP BY TO_CHAR(h.inv_date::date, 'YYYY-MM')
      ORDER BY yearmonth
    `,
    sql`
      SELECT
        COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as label,
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as sales,
        COALESCE(SUM(COALESCE(
          NULLIF(REGEXP_REPLACE(TRIM(d."LINE.NET.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
          NULLIF(REGEXP_REPLACE(TRIM(d."LINE.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
          0
        )), 0) as gp
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND h.inv_date::date BETWEEN ${q.kpiStart}::date AND ${q.kpiEnd}::date
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
        AND (${q.product}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${q.product}))
      GROUP BY 1
    `,
    sql`
      SELECT
        COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as label,
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as sales,
        COALESCE(SUM(COALESCE(
          NULLIF(REGEXP_REPLACE(TRIM(d."LINE.NET.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
          NULLIF(REGEXP_REPLACE(TRIM(d."LINE.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
          0
        )), 0) as gp
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND h.inv_date::date BETWEEN ${q.prevStart}::date AND ${q.prevEnd}::date
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
        AND (${q.product}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${q.product}))
      GROUP BY 1
    `,
    sql`
      SELECT
        COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as label,
        COALESCE(NULLIF(TRIM(h.cust_num), ''), '') as cust,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric), 0) as sales,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric), 0) as gp
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND h.inv_date::date BETWEEN ${q.kpiStart}::date AND ${q.kpiEnd}::date
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
      GROUP BY 1, 2
    `,
    sql`
      SELECT
        COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as label,
        COALESCE(NULLIF(TRIM(h.cust_num), ''), '') as cust,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric), 0) as sales,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric), 0) as gp
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND h.inv_date::date BETWEEN ${q.prevStart}::date AND ${q.prevEnd}::date
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${q.customer}))
      GROUP BY 1, 2
    `,
  ]);

  const currentMap = {};
  for (let i = 0; i < monthlyRows.length; i++) {
    currentMap[String(monthlyRows[i].yearmonth)] = {
      sales: num(monthlyRows[i].sales),
      gp: num(monthlyRows[i].gp),
    };
  }
  const priorMap = {};
  for (let i = 0; i < priorMonthlyRows.length; i++) {
    priorMap[String(priorMonthlyRows[i].yearmonth)] = {
      sales: num(priorMonthlyRows[i].sales),
      gp: num(priorMonthlyRows[i].gp),
    };
  }
  const monthly = [];
  for (let i = 0; i < months.length; i++) {
    const yearmonth = months[i].year + "-" + pad2(months[i].month);
    const priorKey = priorMonths[i].year + "-" + pad2(priorMonths[i].month);
    const cur = currentMap[yearmonth] || { sales: 0, gp: 0 };
    const prior = priorMap[priorKey] || { sales: 0, gp: 0 };
    monthly.push({
      yearmonth,
      sales: cur.sales,
      gp: cur.gp,
      gpPct: gpPct(cur.gp, cur.sales),
      priorSales: prior.sales,
      priorGp: prior.gp,
      priorGpPct: gpPct(prior.gp, prior.sales),
    });
  }

  function movers(nowRows, prevRows, kind) {
    const prev = {};
    for (let i = 0; i < prevRows.length; i++) {
      prev[text(prevRows[i].label, "")] = { sales: num(prevRows[i].sales), gp: num(prevRows[i].gp), cust: text(prevRows[i].cust, "") };
    }
    const out = [];
    for (let i = 0; i < nowRows.length; i++) {
      const label = text(nowRows[i].label, "");
      const sales = num(nowRows[i].sales);
      const gp = num(nowRows[i].gp);
      const nowPct = gpPct(gp, sales);
      const prior = prev[label] || { sales: 0, gp: 0, cust: "" };
      const prevPct = gpPct(prior.gp, prior.sales);
      const pts = ptsDelta(nowPct, prevPct);
      if (!label || !(sales >= MIN_SALES_FOR_PCT) || pts == null) continue;
      out.push({
        label,
        kind,
        sales,
        gp,
        gpPct: nowPct,
        priorSales: prior.sales,
        priorGp: prior.gp,
        priorGpPct: prevPct,
        pts,
        erosion: erosionDollars(sales, nowPct, prevPct),
        cust: text(nowRows[i].cust, "") || prior.cust,
      });
    }
    const cooling = out.filter((r) => r.pts < 0).sort((a, b) => a.pts - b.pts).slice(0, 12);
    const heating = out.filter((r) => r.pts > 0).sort((a, b) => b.pts - a.pts).slice(0, 12);
    return { cooling, heating };
  }

  const products = movers(prodNow, prodPrev, "product");
  const customers = movers(custNow, custPrev, "customer");
  const [custCatalog, prodCatalog] = await Promise.all([
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as label
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
      ORDER BY 1
      LIMIT ${CATALOG_MAX}
    `,
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as label
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        AND (${q.salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${q.salesman}))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
      ORDER BY 1
      LIMIT ${CATALOG_MAX}
    `,
  ]);

  return {
    vsLabel: q.vsLabel,
    compareYear: q.compareYear,
    priorYear: q.priorYear,
    minSalesForPct: MIN_SALES_FOR_PCT,
    catalogs: {
      customers: uniqueSorted((custCatalog || []).map((r) => text(r.label, ""))),
      products: uniqueSorted((prodCatalog || []).map((r) => text(r.label, ""))),
    },
    monthly,
    productCooling: products.cooling,
    productHeating: products.heating,
    customerCooling: customers.cooling,
    customerHeating: customers.heating,
  };
}
