// @ts-nocheck
// Voided orders are invoice numbers ending in V (for example 262433V).
import { isoDay, uniqueSorted } from "./returnsQuery";
import { nteScopeFrag, nteTenantFrag } from "./scope-sql";
import { scaleGp, scaleMoney } from "./whatIf/apply";
import { trailingScoreMonths, ytdLytdWindow } from "./years";

export const VOIDED_INVOICE_SQL = "UPPER(RIGHT(TRIM(COALESCE(h.invoice_num, '')), 1)) = 'V'";
const TOP_N = 5;
const CHART_MONTHS = 12;
const CATALOG_MAX = 2000;
const ATTENTION_MIN = 250;

export function isVoidedInvoiceNumber(invoiceNum: unknown) {
  const text = String(invoiceNum == null ? "" : invoiceNum).trim();
  return text.length > 0 && text.slice(-1).toUpperCase() === "V";
}

function num(value: unknown) {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (value == null || value === "") return 0;
  const parsed = Number(String(value).replace(/[, ]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function text(value: unknown, fallback: string) {
  const trimmed = String(value == null ? "" : value).trim();
  return trimmed || fallback;
}

function rate(part: number, whole: number) {
  if (!whole) return null;
  return part / whole;
}

function pad2(value: number) {
  return String(value).padStart(2, "0");
}

function monthStart(year: number, month: number) {
  return year + "-" + pad2(month) + "-01";
}

function monthEnd(year: number, month: number) {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return year + "-" + pad2(month) + "-" + pad2(last);
}

export function trendLabel(current: number, previous: number, vsLabel: string) {
  if (previous <= 0) return { text: undefined, up: undefined };
  const rounded = Math.round((((current - previous) / previous) * 100) * 10) / 10;
  return {
    text: (rounded >= 0 ? "+" : "") + rounded + "% vs " + vsLabel,
    up: rounded >= 0,
  };
}

function rising(rows, kind: string, vsLabel: string) {
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const label = text(rows[i].label, "");
    const nowVal = Math.abs(num(rows[i].current));
    const prevVal = Math.abs(num(rows[i].prior));
    if (!label || !(nowVal > 0) || !(nowVal > prevVal) || !(nowVal >= ATTENTION_MIN)) continue;
    out.push({
      id: kind + "-" + label,
      title: label,
      detail:
        "Voided $ " +
        nowVal.toLocaleString("en-US", { maximumFractionDigits: 0 }) +
        " vs " +
        prevVal.toLocaleString("en-US", { maximumFractionDigits: 0 }) +
        " " +
        vsLabel,
      customer: kind === "customer" ? label : "",
      salesman: kind === "salesman" ? label : "",
      custNum: text(rows[i].custNum, ""),
      value: nowVal - prevVal,
    });
  }
  out.sort(function (a, b) {
    return b.value - a.value;
  });
  return out.slice(0, 4);
}

export function shapeVoidedReport(raw, scales) {
  const windowFactor = scales && scales.window ? Number(scales.window.salesFactor) || 0 : 1;
  const ytdFactor = scales && scales.ytd ? Number(scales.ytd.salesFactor) || 0 : 1;
  const lytdFactor = scales && scales.lytd ? Number(scales.lytd.salesFactor) || 0 : 1;
  const gpSlice = scales && scales.window ? scales.window : null;
  const kpis = raw.kpis || {};
  const vsLabel = raw.window && raw.window.vsLabel ? raw.window.vsLabel : "LYTD";
  const voidedMdse = scaleMoney(kpis.voidedMdse, windowFactor);
  const allMdse = scaleMoney(kpis.allMdse, windowFactor);
  const voidedGp = gpSlice ? scaleGp(kpis.voidedMdse, kpis.voidedGp, gpSlice) : scaleMoney(kpis.voidedGp, 1);
  const voidedCount = num(kpis.voidedCount);
  const currentMdse = scaleMoney(kpis.currentMdse, ytdFactor);
  const previousMdse = scaleMoney(kpis.previousMdse, lytdFactor);
  const mdseTrend = trendLabel(currentMdse, previousMdse, vsLabel);
  const countTrend = trendLabel(num(kpis.currentCount), num(kpis.previousCount), vsLabel);
  const riseCustomers = (raw.riseCustomers || []).map(function (row) {
    return {
      label: row.label,
      custNum: row.custNum,
      current: scaleMoney(row.current, ytdFactor),
      prior: scaleMoney(row.prior, lytdFactor),
    };
  });
  const riseSalesmen = (raw.riseSalesmen || []).map(function (row) {
    return {
      label: row.label,
      current: scaleMoney(row.current, ytdFactor),
      prior: scaleMoney(row.prior, lytdFactor),
    };
  });
  const needsAttention = rising(riseCustomers, "customer", vsLabel).concat(rising(riseSalesmen, "salesman", vsLabel));
  needsAttention.sort(function (a, b) {
    return b.value - a.value;
  });
  return {
    rule: "Voided orders are invoices whose number ends in V, for example 262433V.",
    windows: {
      asOf: (raw.window && raw.window.asOf) || "",
      startDate: raw.window && raw.window.startDate,
      endDate: raw.window && raw.window.endDate,
      vsLabel: vsLabel,
    },
    catalogs: {
      customers: uniqueSorted(raw.catalogCustomers || []),
    },
    kpis: {
      voidedCount: voidedCount,
      voidedMdse: voidedMdse,
      allMdse: allMdse,
      voidedGp: voidedGp,
      avgVoided: voidedCount > 0 ? scaleMoney(voidedMdse / voidedCount, 1) : 0,
      customers: num(kpis.customers),
      pctOfInvoices: rate(voidedCount, num(kpis.allCount)),
      pctOfMdse: rate(num(kpis.voidedMdse), num(kpis.allMdse)),
      gpPct: voidedMdse ? Math.round((voidedGp / voidedMdse) * 10000) / 100 : 0,
      mdseTrend: mdseTrend.text,
      mdseTrendUp: mdseTrend.up,
      countTrend: countTrend.text,
      countTrendUp: countTrend.up,
    },
    monthly: (raw.monthly || []).map(function (row) {
      return {
        yearmonth: row.yearmonth,
        current: scaleMoney(row.current, windowFactor),
        prior: scaleMoney(row.prior, lytdFactor),
      };
    }),
    topCustomers: (raw.topCustomers || []).map(function (row) {
      return { label: row.label, value: scaleMoney(row.value, windowFactor), custNum: row.custNum || "" };
    }),
    topSalesmen: (raw.topSalesmen || []).map(function (row) {
      return { label: row.label, value: scaleMoney(row.value, windowFactor) };
    }),
    needsAttention: needsAttention.slice(0, 6),
  };
}

export async function loadVoidedInvoices(q) {
  const sql = q.sql;
  const scope = q.scope;
  const customer = q.customer == null ? null : q.customer;
  const ytd = ytdLytdWindow(q.year, q.month);
  const months = trailingScoreMonths(q.year, q.month, CHART_MONTHS);
  const priorMonths = trailingScoreMonths(q.year ? q.year - 1 : null, q.month, CHART_MONTHS);
  const last = months[months.length - 1];
  const priorFirst = priorMonths[0];
  const chartStart = monthStart(priorFirst.year, priorFirst.month);
  const chartEnd = monthEnd(last.year, last.month);
  const [kpiRows, shareRows, yoyRows, monthlyRows, salesmanRows, customerRows, catalogRows, riseCustomerRows, riseSalesmanRows] =
    await Promise.all([
      sql`
      SELECT
        COUNT(*) as voided_count,
        COALESCE(SUM(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric), 0) as voided_mdse,
        COALESCE(SUM(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric), 0) as voided_gp,
        COUNT(DISTINCT NULLIF(TRIM(h.cust_num), '')) as customers,
        MAX(h.inv_date)::text as as_of
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND UPPER(RIGHT(TRIM(COALESCE(h.invoice_num, '')), 1)) = 'V'
        AND ${nteScopeFrag("h", scope)}
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        AND (${q.salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.salesman}::text, ',')) AS x))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${customer}))
        AND ((${q.productLine}::text IS NULL AND ${q.priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
            AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
            AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND ${nteTenantFrag("ddim", scope)}
            AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
            AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
        ))
    `,
      sql`
      -- all invoices in the window
      SELECT
        COUNT(*) as all_count,
        COALESCE(SUM(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric), 0) as all_mdse
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND ${nteScopeFrag("h", scope)}
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        AND (${q.salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.salesman}::text, ',')) AS x))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${customer}))
        AND ((${q.productLine}::text IS NULL AND ${q.priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
            AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
            AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND ${nteTenantFrag("ddim", scope)}
            AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
            AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
        ))
    `,
      sql`
      SELECT
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytd.ytdStart}::date AND ${ytd.ytdEnd}::date THEN NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric END), 0) as current_mdse,
        COUNT(CASE WHEN h.inv_date::date BETWEEN ${ytd.ytdStart}::date AND ${ytd.ytdEnd}::date THEN 1 END) as current_count,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytd.lytdStart}::date AND ${ytd.lytdEnd}::date THEN NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric END), 0) as prev_mdse,
        COUNT(CASE WHEN h.inv_date::date BETWEEN ${ytd.lytdStart}::date AND ${ytd.lytdEnd}::date THEN 1 END) as prev_count
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND UPPER(RIGHT(TRIM(COALESCE(h.invoice_num, '')), 1)) = 'V'
        AND ${nteScopeFrag("h", scope)}
        AND h.inv_date::date BETWEEN ${ytd.lytdStart}::date AND ${ytd.ytdEnd}::date
        AND (${q.salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.salesman}::text, ',')) AS x))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${customer}))
        AND ((${q.productLine}::text IS NULL AND ${q.priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
            AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
            AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND ${nteTenantFrag("ddim", scope)}
            AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
            AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
        ))
    `,
      sql`
      SELECT
        TO_CHAR(h.inv_date::date, 'YYYY-MM') as yearmonth,
        COALESCE(SUM(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric), 0) as revenue
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND UPPER(RIGHT(TRIM(COALESCE(h.invoice_num, '')), 1)) = 'V'
        AND h.inv_date IS NOT NULL
        AND ${nteScopeFrag("h", scope)}
        AND h.inv_date::date BETWEEN ${chartStart}::date AND ${chartEnd}::date
        AND (${q.salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.salesman}::text, ',')) AS x))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${customer}))
        AND ((${q.productLine}::text IS NULL AND ${q.priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
            AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
            AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND ${nteTenantFrag("ddim", scope)}
            AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
            AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
        ))
      GROUP BY TO_CHAR(h.inv_date::date, 'YYYY-MM')
      ORDER BY yearmonth
    `,
      sql`
      SELECT
        COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as label,
        COALESCE(SUM(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric), 0) as value
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND UPPER(RIGHT(TRIM(COALESCE(h.invoice_num, '')), 1)) = 'V'
        AND ${nteScopeFrag("h", scope)}
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        AND (${q.salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.salesman}::text, ',')) AS x))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${customer}))
        AND ((${q.productLine}::text IS NULL AND ${q.priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
            AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
            AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND ${nteTenantFrag("ddim", scope)}
            AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
            AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
        ))
      GROUP BY 1
      ORDER BY ABS(COALESCE(SUM(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric), 0)) DESC
      LIMIT ${TOP_N}
    `,
      sql`
      SELECT
        COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as label,
        MAX(COALESCE(NULLIF(TRIM(h.cust_num), ''), '')) as cust_num,
        COALESCE(SUM(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric), 0) as value
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND UPPER(RIGHT(TRIM(COALESCE(h.invoice_num, '')), 1)) = 'V'
        AND ${nteScopeFrag("h", scope)}
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        AND (${q.salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.salesman}::text, ',')) AS x))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND (${customer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${customer}))
        AND ((${q.productLine}::text IS NULL AND ${q.priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
            AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
            AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND ${nteTenantFrag("ddim", scope)}
            AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
            AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
        ))
      GROUP BY 1
      ORDER BY ABS(COALESCE(SUM(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric), 0)) DESC
      LIMIT ${TOP_N}
    `,
      sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as label
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND UPPER(RIGHT(TRIM(COALESCE(h.invoice_num, '')), 1)) = 'V'
        AND ${nteScopeFrag("h", scope)}
        AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
        AND (${q.salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.salesman}::text, ',')) AS x))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND ((${q.productLine}::text IS NULL AND ${q.priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
            AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
            AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND ${nteTenantFrag("ddim", scope)}
            AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
            AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
        ))
      ORDER BY 1
      LIMIT ${CATALOG_MAX}
    `,
      sql`
      SELECT
        COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as label,
        MAX(COALESCE(NULLIF(TRIM(h.cust_num), ''), '')) as cust_num,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytd.ytdStart}::date AND ${ytd.ytdEnd}::date THEN NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric END), 0) as current_mdse,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytd.lytdStart}::date AND ${ytd.lytdEnd}::date THEN NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric END), 0) as prior_mdse
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND UPPER(RIGHT(TRIM(COALESCE(h.invoice_num, '')), 1)) = 'V'
        AND ${nteScopeFrag("h", scope)}
        AND h.inv_date::date BETWEEN ${ytd.lytdStart}::date AND ${ytd.ytdEnd}::date
        AND (${q.salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.salesman}::text, ',')) AS x))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND ((${q.productLine}::text IS NULL AND ${q.priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
            AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
            AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND ${nteTenantFrag("ddim", scope)}
            AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
            AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
        ))
      GROUP BY 1
    `,
      sql`
      SELECT
        COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as label,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytd.ytdStart}::date AND ${ytd.ytdEnd}::date THEN NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric END), 0) as current_mdse,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytd.lytdStart}::date AND ${ytd.lytdEnd}::date THEN NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric END), 0) as prior_mdse
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND UPPER(RIGHT(TRIM(COALESCE(h.invoice_num, '')), 1)) = 'V'
        AND ${nteScopeFrag("h", scope)}
        AND h.inv_date::date BETWEEN ${ytd.lytdStart}::date AND ${ytd.ytdEnd}::date
        AND (${q.salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.salesman}::text, ',')) AS x))
        AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
        AND ((${q.productLine}::text IS NULL AND ${q.priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
            AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
            AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND ${nteTenantFrag("ddim", scope)}
            AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
            AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
        ))
      GROUP BY 1
    `,
    ]);

  const kpi = kpiRows[0] || {};
  const share = shareRows[0] || {};
  const yoy = yoyRows[0] || {};
  const monthMap: Record<string, number> = {};
  for (let i = 0; i < monthlyRows.length; i++) monthMap[String(monthlyRows[i].yearmonth)] = num(monthlyRows[i].revenue);
  const monthly = [];
  for (let i = 0; i < months.length; i++) {
    const yearmonth = months[i].year + "-" + pad2(months[i].month);
    const priorKey = priorMonths[i].year + "-" + pad2(priorMonths[i].month);
    monthly.push({
      yearmonth: yearmonth,
      current: monthMap[yearmonth] || 0,
      prior: monthMap[priorKey] || 0,
    });
  }

  return {
    window: {
      startDate: q.startDate,
      endDate: q.endDate,
      vsLabel: ytd.vsLabel,
      asOf: isoDay(kpi.as_of) || q.endDate || "",
    },
    kpis: {
      voidedCount: num(kpi.voided_count),
      voidedMdse: num(kpi.voided_mdse),
      voidedGp: num(kpi.voided_gp),
      customers: num(kpi.customers),
      allCount: num(share.all_count),
      allMdse: num(share.all_mdse),
      currentMdse: num(yoy.current_mdse),
      previousMdse: num(yoy.prev_mdse),
      currentCount: num(yoy.current_count),
      previousCount: num(yoy.prev_count),
    },
    monthly: monthly,
    topCustomers: customerRows.map(function (row) {
      return { label: text(row.label, "Unknown"), value: num(row.value), custNum: text(row.cust_num, "") };
    }),
    topSalesmen: salesmanRows.map(function (row) {
      return { label: text(row.label, "Unknown"), value: num(row.value) };
    }),
    riseCustomers: riseCustomerRows.map(function (row) {
      return {
        label: text(row.label, ""),
        custNum: text(row.cust_num, ""),
        current: num(row.current_mdse),
        prior: num(row.prior_mdse),
      };
    }),
    riseSalesmen: riseSalesmanRows.map(function (row) {
      return { label: text(row.label, ""), current: num(row.current_mdse), prior: num(row.prior_mdse) };
    }),
    catalogCustomers: (catalogRows || []).map(function (row) {
      return text(row.label, "");
    }),
  };
}
