// @ts-nocheck
// Return line = nte_invoice_d."QTY.SHP" < 0.
// Live /api/schema has ORIG.ORD.QTY, QTY.SHP, QTY.BO — there is no QTY.TO.SHIP.
// No reason / return-code column exists on nte_invoice_h or nte_invoice_d.
import { getSql } from "./db";
import { presentReturnsOverviewForSession } from "./returnsOverviewPresent";
import { kpisFromSqlRow } from "./returnsMeasures";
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
  numOrNull,
  pad2,
  text,
  trendLabel,
  uniqueSorted,
} from "./returnsQuery";
import type { TenantScope } from "./tenant-scope";
import { isCombinedScope, masterKey, tenantTagOf, tenantTagsFrom, withTenantField } from "./tenantScopeQuery";

function todoNote(_todos: string[]) {
  return "";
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
  const tags = tenantTagsFrom(q);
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
  const monthEndIso = last.year + "-" + pad2(last.month) + "-" + pad2(new Date(Date.UTC(last.year, last.month, 0)).getUTCDate());
  const priorEndIso = priorLast.year + "-" + pad2(priorLast.month) + "-" + pad2(new Date(Date.UTC(priorLast.year, priorLast.month, 0)).getUTCDate());
  const scanDates = [q.startDate, q.endDate, q.kpiStart, q.kpiEnd, q.prevStart, q.prevEnd, monthStart, monthEndIso, priorStart, priorEndIso]
    .filter(Boolean)
    .sort();
  const scanStart = scanDates[0];
  const scanEnd = scanDates[scanDates.length - 1];

  const bundled = await sql`
    WITH lines AS MATERIALIZED (
      SELECT
        TRIM(h.tenant_id::text) as tenant_tag,
        h.inv_date::date as inv_date,
        TO_CHAR(h.inv_date::date, 'YYYY-MM') as yearmonth,
        COALESCE(NULLIF(TRIM(h.cust_num), ''), '') as cust_num,
        COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as customer,
        COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as product,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0) as qty,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) as ext,
        COALESCE(
          NULLIF(REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', ''), '')::numeric,
          NULLIF(REPLACE(REPLACE(TRIM(d."LINE.GP$"), ',', ''), ' ', ''), '')::numeric,
          0
        ) as gp
      FROM public.nte_invoice_h h
      INNER JOIN public.nte_invoice_d d
        ON d."INVOICE#" = h.invoice_num
        AND TRIM(d.tenant_id::text) = TRIM(h.tenant_id::text)
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${tags}::text[])
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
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
    SELECT kind, label, n, sales, gp, qty, extra, ident, tenant
    FROM (
      SELECT
        'kpi'::text as kind,
        'all'::text as label,
        COUNT(*) FILTER (WHERE qty < 0 AND (${q.startDate}::date IS NULL OR inv_date BETWEEN ${q.startDate}::date AND ${q.endDate}::date))::numeric as n,
        COALESCE(SUM(ABS(ext)) FILTER (WHERE qty < 0 AND (${q.startDate}::date IS NULL OR inv_date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)), 0) as sales,
        COALESCE(SUM(ABS(gp)) FILTER (WHERE qty < 0 AND (${q.startDate}::date IS NULL OR inv_date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)), 0) as gp,
        COALESCE(SUM(ABS(qty)) FILTER (WHERE qty < 0 AND (${q.startDate}::date IS NULL OR inv_date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)), 0) as qty,
        COALESCE(SUM(ext) FILTER (WHERE qty > 0 AND (${q.startDate}::date IS NULL OR inv_date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)), 0) as extra,
        ''::text as ident,
        ''::text as tenant
      FROM lines
      UNION ALL
      SELECT 'yoy',
        'all',
        0::numeric,
        COALESCE(SUM(ABS(ext)) FILTER (WHERE qty < 0 AND inv_date BETWEEN ${q.kpiStart}::date AND ${q.kpiEnd}::date), 0),
        0::numeric,
        0::numeric,
        COALESCE(SUM(ABS(ext)) FILTER (WHERE qty < 0 AND inv_date BETWEEN ${q.prevStart}::date AND ${q.prevEnd}::date), 0),
        ''::text,
        ''::text
      FROM lines
      UNION ALL
      SELECT
        'asof',
        COALESCE(MAX(inv_date)::text, ''),
        0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, ''::text, ''::text
      FROM lines
      WHERE ${q.startDate}::date IS NULL OR inv_date BETWEEN ${q.startDate}::date AND ${q.endDate}::date
      UNION ALL
      SELECT 'monthly', yearmonth, 0::numeric, COALESCE(SUM(ABS(ext)), 0), 0::numeric, 0::numeric, 0::numeric, ''::text, ''::text
      FROM lines
      WHERE qty < 0
        AND inv_date >= ${monthStart}::date
        AND inv_date <= (${monthEnd}::date + INTERVAL '1 month' - INTERVAL '1 day')
      GROUP BY yearmonth
      UNION ALL
      SELECT 'prior_monthly', yearmonth, 0::numeric, COALESCE(SUM(ABS(ext)), 0), 0::numeric, 0::numeric, 0::numeric, ''::text, ''::text
      FROM lines
      WHERE qty < 0
        AND inv_date >= ${priorStart}::date
        AND inv_date <= (${priorEnd}::date + INTERVAL '1 month' - INTERVAL '1 day')
      GROUP BY yearmonth
      UNION ALL
      SELECT * FROM (
        SELECT 'cust'::text, MAX(customer), 0::numeric, COALESCE(SUM(ABS(ext)), 0), 0::numeric, 0::numeric, 0::numeric, cust_num, tenant_tag
        FROM lines
        WHERE qty < 0 AND (${q.startDate}::date IS NULL OR inv_date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        GROUP BY tenant_tag, cust_num
        ORDER BY 4 DESC NULLS LAST
        LIMIT ${TOP_N}
      ) top_cust
      UNION ALL
      SELECT * FROM (
        SELECT 'prod'::text, product, 0::numeric, COALESCE(SUM(ABS(ext)), 0), 0::numeric, 0::numeric, 0::numeric, ''::text, tenant_tag
        FROM lines
        WHERE qty < 0 AND (${q.startDate}::date IS NULL OR inv_date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        GROUP BY tenant_tag, product
        ORDER BY 4 DESC NULLS LAST
        LIMIT ${TOP_N}
      ) top_prod
      UNION ALL
      SELECT 'rise_cust', MAX(customer), 0::numeric,
        COALESCE(SUM(ABS(ext)) FILTER (WHERE inv_date BETWEEN ${q.kpiStart}::date AND ${q.kpiEnd}::date), 0),
        0::numeric, 0::numeric,
        COALESCE(SUM(ABS(ext)) FILTER (WHERE inv_date BETWEEN ${q.prevStart}::date AND ${q.prevEnd}::date), 0),
        cust_num,
        tenant_tag
      FROM lines
      WHERE qty < 0
      GROUP BY tenant_tag, cust_num
      UNION ALL
      SELECT 'rise_prod', product, 0::numeric,
        COALESCE(SUM(ABS(ext)) FILTER (WHERE inv_date BETWEEN ${q.kpiStart}::date AND ${q.kpiEnd}::date), 0),
        0::numeric, 0::numeric,
        COALESCE(SUM(ABS(ext)) FILTER (WHERE inv_date BETWEEN ${q.prevStart}::date AND ${q.prevEnd}::date), 0),
        ''::text,
        tenant_tag
      FROM lines
      WHERE qty < 0
      GROUP BY tenant_tag, product
      UNION ALL
      SELECT * FROM (
        SELECT DISTINCT ON (tenant_tag, cust_num) 'cust_cat'::text, customer, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, cust_num, tenant_tag
        FROM lines
        WHERE qty < 0 AND (${q.startDate}::date IS NULL OR inv_date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        ORDER BY tenant_tag, cust_num, customer
        LIMIT ${CATALOG_MAX}
      ) cust_cat
      UNION ALL
      SELECT * FROM (
        SELECT DISTINCT ON (tenant_tag, product) 'prod_cat'::text, product, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, ''::text, tenant_tag
        FROM lines
        WHERE qty < 0 AND (${q.startDate}::date IS NULL OR inv_date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        ORDER BY tenant_tag, product
        LIMIT ${CATALOG_MAX}
      ) prod_cat
    ) x
  `;

  const windowRows = [];
  const yoyRows = [];
  const monthlyRows = [];
  const priorMonthlyRows = [];
  const asOfRows = [];
  const topCustRows = [];
  const topProdRows = [];
  const riseCustNow = [];
  const riseCustPrev = [];
  const riseProdNow = [];
  const riseProdPrev = [];
  const custCatalog = [];
  const prodCatalog = [];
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
    } else if (kind === "monthly") {
      monthlyRows.push({ yearmonth: row.label, return_sales: row.sales });
    } else if (kind === "prior_monthly") {
      priorMonthlyRows.push({ yearmonth: row.label, return_sales: row.sales });
    } else if (kind === "cust") {
      topCustRows.push({ label: row.label, value: row.sales, custNum: text(row.ident, ""), tenant: tenantTagOf(row) });
    } else if (kind === "prod") {
      topProdRows.push({ label: row.label, value: row.sales, tenant: tenantTagOf(row) });
    } else if (kind === "rise_cust") {
      riseCustNow.push({ label: row.label, value: row.sales, custNum: text(row.ident, ""), tenant: tenantTagOf(row) });
      riseCustPrev.push({ label: row.label, value: row.extra, custNum: text(row.ident, ""), tenant: tenantTagOf(row) });
    } else if (kind === "rise_prod") {
      riseProdNow.push({ label: row.label, value: row.sales, tenant: tenantTagOf(row) });
      riseProdPrev.push({ label: row.label, value: row.extra, tenant: tenantTagOf(row) });
    } else if (kind === "cust_cat") {
      custCatalog.push({ label: row.label, custNum: text(row.ident, ""), tenant: tenantTagOf(row) });
    } else if (kind === "prod_cat") {
      prodCatalog.push({ label: row.label, tenant: tenantTagOf(row) });
    }
  }

  const kpis = kpisFromSqlRow(windowRows[0] || {});
  const returnSales = kpis.returnSales;
  const grossSales = kpis.grossSales;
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

  const combined = isCombinedScope(q);
  function rising(nowRows: any[], prevRows: any[], hrefKind: string) {
    const prev: Record<string, number> = {};
    for (let i = 0; i < prevRows.length; i++) {
      prev[masterKey(text(prevRows[i].tenant, ""), text(prevRows[i].custNum, "") || text(prevRows[i].label, ""))] = num(prevRows[i].value);
    }
    const out = [];
    for (let i = 0; i < nowRows.length; i++) {
      const label = text(nowRows[i].label, "");
      const custNum = text(nowRows[i].custNum, "");
      const tenant = text(nowRows[i].tenant, "");
      const nowVal = num(nowRows[i].value);
      const prevVal = prev[masterKey(tenant, custNum || label)] || 0;
      if (!label || !(nowVal > 0) || !(nowVal > prevVal) || !(nowVal >= 250)) continue;
      const href =
        (hrefKind === "customer"
          ? "/returns-dash/lines?customer=" + encodeURIComponent(label)
          : "/returns-dash/lines?product=" + encodeURIComponent(label)) +
        (combined && tenant ? "&tenant=" + encodeURIComponent(tenant) : "");
      out.push(withTenantField({
        id: hrefKind + "-" + (tenant ? tenant + "-" : "") + (custNum || label),
        title: label,
        custNum: hrefKind === "customer" ? custNum : undefined,
        detail:
          "Return $ " +
          nowVal.toLocaleString("en-US", { maximumFractionDigits: 0 }) +
          " vs " +
          prevVal.toLocaleString("en-US", { maximumFractionDigits: 0 }) +
          " " +
          q.vsLabel,
        href,
        value: nowVal - prevVal,
      }, tenant, combined));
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
    topCustomers.push(
      withTenantField(
        {
          label: text(topCustRows[i].label, "Unknown"),
          value: num(topCustRows[i].value),
          custNum: text(topCustRows[i].custNum, ""),
        },
        topCustRows[i].tenant,
        combined
      )
    );
  }
  const customerPairs = [];
  const pairSeen: Record<string, true> = {};
  function rememberPair(custNum: unknown, name: unknown, tenant?: unknown) {
    const numKey = text(custNum, "");
    const nm = text(name, "");
    if (!numKey && !nm) return;
    const k = masterKey(text(tenant, ""), numKey.toLowerCase() + "\0" + nm.toLowerCase());
    if (pairSeen[k]) return;
    pairSeen[k] = true;
    customerPairs.push(withTenantField({ custNum: numKey, name: nm, customer: nm }, tenant, combined));
  }
  for (let i = 0; i < custCatalog.length; i++) rememberPair(custCatalog[i].custNum, custCatalog[i].label, custCatalog[i].tenant);
  for (let i = 0; i < topCustRows.length; i++) rememberPair(topCustRows[i].custNum, topCustRows[i].label, topCustRows[i].tenant);
  for (let i = 0; i < attention.length; i++) rememberPair(attention[i].custNum, attention[i].title, attention[i].tenant);
  const topProducts = [];
  for (let i = 0; i < topProdRows.length; i++) {
    topProducts.push(
      withTenantField({ label: text(topProdRows[i].label, "Unknown"), value: num(topProdRows[i].value) }, topProdRows[i].tenant, combined)
    );
  }

  const asOf = isoDay(asOfRows[0]?.as_of) || q.kpiEnd;
  return presentReturnsOverviewForSession({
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
    customerPairs,
    todos,
    ruleNote: todoNote(todos),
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
    monthly,
    topCustomers,
    topProducts,
    needsAttention: attention,
    partial: "slices",
  });
}

export async function loadReturnLines(
  q,
  options?: {
    allRows?: boolean;
    limit?: number;
    sign?: "return" | "gross";
    skipCatalogs?: boolean;
    matchCardTotals?: boolean;
  }
) {
  const sql = getSql();
  const tags = tenantTagsFrom(q);
  const limit = options && options.allRows ? 100000 : options && options.limit ? options.limit : LINE_ROW_MAX;
  const signGross = options && options.sign === "gross";
  const wantBothSigns = !!(options && options.matchCardTotals);
  const includeSearch = !(options && options.matchCardTotals);
  const [countRows, rows] = await Promise.all([
    sql`
      WITH lines AS (
        SELECT
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0) as qty,
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) as ext,
          COALESCE(
            NULLIF(REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', ''), '')::numeric,
            NULLIF(REPLACE(REPLACE(TRIM(d."LINE.GP$"), ',', ''), ' ', ''), '')::numeric,
            0
          ) as gp
        FROM public.nte_invoice_h h
        INNER JOIN public.nte_invoice_d d
          ON d."INVOICE#" = h.invoice_num
          AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
          AND TRIM(d.tenant_id::text) = ANY(${tags}::text[])
        WHERE 1=1
          AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
          AND h.inv_date IS NOT NULL
          AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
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
          AND (
            ${wantBothSigns}::boolean
            OR COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0) < 0
          )
          AND (
            ${includeSearch}::boolean IS NOT TRUE
            OR ${q.q}::text IS NULL
            OR LOWER(COALESCE(TRIM(h.invoice_num), '')) LIKE LOWER('%' || ${q.q} || '%')
            OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), '')) LIKE LOWER('%' || ${q.q} || '%')
            OR LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), '')) LIKE LOWER('%' || ${q.q} || '%')
            OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.DESC"), ''), '')) LIKE LOWER('%' || ${q.q} || '%')
          )
      )
      SELECT
        COUNT(*) FILTER (WHERE (${signGross}::boolean AND qty > 0) OR (NOT ${signGross}::boolean AND qty < 0)) as matching,
        COUNT(*) FILTER (WHERE qty < 0)::numeric as return_lines,
        COALESCE(SUM(ABS(ext)) FILTER (WHERE qty < 0), 0) as return_sales,
        COALESCE(SUM(ABS(gp)) FILTER (WHERE qty < 0), 0) as return_gp,
        COALESCE(SUM(ABS(qty)) FILTER (WHERE qty < 0), 0) as return_qty,
        COALESCE(SUM(ext) FILTER (WHERE qty > 0), 0) as gross_sales
      FROM lines
    `,
    sql`
      SELECT
        TRIM(h.tenant_id::text) as tenant_tag,
        h.invoice_num,
        h.inv_date,
        COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as customer,
        COALESCE(NULLIF(TRIM(h.cust_num), ''), '') as cust_num,
        COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as salesman,
        COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') as branch,
        COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as product,
        COALESCE(NULLIF(TRIM(d."PROD.DESC"), ''), '') as prod_desc,
        COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), '') as product_line,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0) as qty,
        ABS(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0)) as abs_qty,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) as line_ext,
        CASE
          WHEN ${signGross}::boolean THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0)
          ELSE ABS(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0))
        END as sales,
        CASE
          WHEN ${signGross}::boolean THEN COALESCE(
            NULLIF(REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', ''), '')::numeric,
            NULLIF(REPLACE(REPLACE(TRIM(d."LINE.GP$"), ',', ''), ' ', ''), '')::numeric,
            0
          )
          ELSE ABS(COALESCE(
            NULLIF(REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', ''), '')::numeric,
            NULLIF(REPLACE(REPLACE(TRIM(d."LINE.GP$"), ',', ''), ' ', ''), '')::numeric,
            0
          ))
        END as gp
      FROM public.nte_invoice_h h
      INNER JOIN public.nte_invoice_d d
        ON d."INVOICE#" = h.invoice_num
        AND TRIM(d.tenant_id::text) = TRIM(h.tenant_id::text)
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${tags}::text[])
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
        AND h.inv_date IS NOT NULL
        AND (
          (${signGross}::boolean AND COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0) > 0)
          OR (NOT ${signGross}::boolean AND COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0) < 0)
        )
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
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
        AND (
          ${includeSearch}::boolean IS NOT TRUE
          OR ${q.q}::text IS NULL
          OR LOWER(COALESCE(TRIM(h.invoice_num), '')) LIKE LOWER('%' || ${q.q} || '%')
          OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), '')) LIKE LOWER('%' || ${q.q} || '%')
          OR LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), '')) LIKE LOWER('%' || ${q.q} || '%')
          OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.DESC"), ''), '')) LIKE LOWER('%' || ${q.q} || '%')
        )
      ORDER BY h.inv_date DESC NULLS LAST, h.invoice_num DESC
      LIMIT ${limit}
    `,
  ]);

  const combined = isCombinedScope(q);
  const mapped = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    mapped.push(withTenantField({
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
    }, tenantTagOf(r), combined));
  }
  const sorted = sortRows(mapped, q.sort);
  const skipCatalogs = !!(options && options.skipCatalogs);
  const [custCatalog, prodCatalog] = skipCatalogs
    ? [[], []]
    : await Promise.all([
    sql`
      SELECT DISTINCT
        COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as label,
        COALESCE(NULLIF(TRIM(h.cust_num), ''), '') as cust_num
      FROM public.nte_invoice_h h
      INNER JOIN public.nte_invoice_d d
        ON d."INVOICE#" = h.invoice_num
        AND TRIM(d.tenant_id::text) = TRIM(h.tenant_id::text)
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${tags}::text[])
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
        AND COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0) < 0
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        AND (${q.salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.salesman}::text, ',')) AS x))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
        AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
      ORDER BY 1
      LIMIT ${CATALOG_MAX}
    `,
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as label
      FROM public.nte_invoice_h h
      INNER JOIN public.nte_invoice_d d
        ON d."INVOICE#" = h.invoice_num
        AND TRIM(d.tenant_id::text) = TRIM(h.tenant_id::text)
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${tags}::text[])
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
        AND COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0) < 0
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        AND (${q.salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.salesman}::text, ',')) AS x))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
        AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
      ORDER BY 1
      LIMIT ${CATALOG_MAX}
    `,
  ]);

  const linePairs = [];
  const linePairSeen: Record<string, true> = {};
  for (let i = 0; i < (custCatalog || []).length; i++) {
    const nm = text(custCatalog[i].label, "");
    const numKey = text(custCatalog[i].cust_num, "");
    const k = numKey.toLowerCase() + "\0" + nm.toLowerCase();
    if (!nm && !numKey) continue;
    if (linePairSeen[k]) continue;
    linePairSeen[k] = true;
    linePairs.push({ custNum: numKey, name: nm, customer: nm });
  }
  for (let i = 0; i < sorted.length; i++) {
    const nm = text(sorted[i].customer, "");
    const numKey = text(sorted[i].custNum, "");
    const k = numKey.toLowerCase() + "\0" + nm.toLowerCase();
    if (!nm && !numKey) continue;
    if (linePairSeen[k]) continue;
    linePairSeen[k] = true;
    linePairs.push({ custNum: numKey, name: nm, customer: nm });
  }
  return {
    catalogs: {
      customers: uniqueSorted((custCatalog || []).map((r) => text(r.label, ""))),
      products: uniqueSorted((prodCatalog || []).map((r) => text(r.label, ""))),
    },
    customerPairs: linePairs,
    qtyColumn: "QTY.SHP",
    totals: {
      matching: num(countRows[0]?.matching),
      loaded: sorted.length,
      returnSales: numOrNull(countRows[0]?.return_sales),
      returnGp: numOrNull(countRows[0]?.return_gp),
      returnLines: numOrNull(countRows[0]?.return_lines),
      returnQty: numOrNull(countRows[0]?.return_qty),
      grossSales: numOrNull(countRows[0]?.gross_sales),
    },
    rows: sorted,
  };
}

export async function loadReturnCustomers(q) {
  const sql = getSql();
  const tags = tenantTagsFrom(q);
  const rows = await sql`
    SELECT
      TRIM(h.tenant_id::text) as tenant_tag,
      MAX(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as customer,
      COALESCE(NULLIF(TRIM(h.cust_num), ''), '') as cust_num,
      COUNT(CASE WHEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0) < 0 THEN 1 END) as line_count,
      COALESCE(SUM(CASE WHEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0) < 0 THEN ABS(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0)) ELSE 0 END), 0) as return_qty,
      COALESCE(SUM(CASE WHEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0) < 0 THEN ABS(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0)) ELSE 0 END), 0) as return_sales,
      COALESCE(SUM(CASE WHEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0) > 0 THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as sales,
      MAX(CASE WHEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0) < 0 THEN h.inv_date END) as last_return
    FROM public.nte_invoice_h h
    INNER JOIN public.nte_invoice_d d
      ON d."INVOICE#" = h.invoice_num
      AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
      AND TRIM(d.tenant_id::text) = ANY(${tags}::text[])
    WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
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
    GROUP BY 1, 3
    HAVING COALESCE(SUM(CASE WHEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0) < 0 THEN ABS(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0)) ELSE 0 END), 0) > 0
    ORDER BY return_sales DESC NULLS LAST
    LIMIT ${ROLLUP_ROW_MAX}
  `;
  const combined = isCombinedScope(q);
  const mapped = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const returnSales = num(r.return_sales);
    const sales = num(r.sales);
    mapped.push(withTenantField({
      customer: text(r.customer, "Unknown"),
      custNum: text(r.cust_num, ""),
      lineCount: num(r.line_count),
      returnQty: num(r.return_qty),
      returnSales,
      sales,
      pctOfSales: clampRate(returnSales, sales),
      lastReturn: isoDay(r.last_return),
    }, tenantTagOf(r), combined));
  }
  const catalogs = { customers: uniqueSorted(mapped.map((r) => r.customer)), products: [] as string[] };
  return { catalogs, qtyColumn: "QTY.SHP", rows: mapped };
}

export async function loadReturnProducts(q) {
  const sql = getSql();
  const tags = tenantTagsFrom(q);
  const rows = await sql`
    SELECT
      TRIM(d.tenant_id::text) as tenant_tag,
      COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as product,
      MAX(COALESCE(NULLIF(TRIM(d."PROD.DESC"), ''), '')) as prod_desc,
      MAX(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), '')) as product_line,
      COUNT(CASE WHEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0) < 0 THEN 1 END) as line_count,
      COALESCE(SUM(CASE WHEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0) < 0 THEN ABS(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0)) ELSE 0 END), 0) as return_qty,
      COALESCE(SUM(CASE WHEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0) < 0 THEN ABS(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0)) ELSE 0 END), 0) as return_sales,
      COALESCE(SUM(CASE WHEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0) > 0 THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as sales
    FROM public.nte_invoice_h h
    INNER JOIN public.nte_invoice_d d
      ON d."INVOICE#" = h.invoice_num
      AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
      AND TRIM(d.tenant_id::text) = ANY(${tags}::text[])
    WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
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
    GROUP BY 1, 2
    HAVING COALESCE(SUM(CASE WHEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0) < 0 THEN ABS(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0)) ELSE 0 END), 0) > 0
    ORDER BY return_sales DESC NULLS LAST
    LIMIT ${ROLLUP_ROW_MAX}
  `;
  const combined = isCombinedScope(q);
  const mapped = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const returnSales = num(r.return_sales);
    const sales = num(r.sales);
    mapped.push(withTenantField({
      product: text(r.product, "Unknown"),
      prodDesc: text(r.prod_desc, ""),
      productLine: text(r.product_line, ""),
      lineCount: num(r.line_count),
      returnQty: num(r.return_qty),
      returnSales,
      sales,
      pctOfSales: clampRate(returnSales, sales),
    }, tenantTagOf(r), combined));
  }
  return {
    catalogs: { customers: [] as string[], products: uniqueSorted(mapped.map((r) => r.product)) },
    qtyColumn: "QTY.SHP",
    rows: mapped,
  };
}
