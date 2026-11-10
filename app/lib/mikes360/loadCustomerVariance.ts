/**
 * Customer variance SQL — one-customer invoice line scan (nte_invoice_h / nte_invoice_d).
 * Stays on Mike's 360 / CRM Account. Not Invoice Dash rollup.
 */

import { getSql, parseYearMonth } from "../db";
import { applyDemoProductLineDecode } from "../demo/resolveIdentityFilter";
import { peekRequestSalesmanScope } from "../auth/salesmanRequestScope";
import { SALESMAN_NONE_SENTINEL } from "../auth/userTypes";
import type { SalesmanScope } from "../auth/salesmanFilter";
import { resolve360SalesmanScope } from "./assemble";
import { resolveScopedTenantTags } from "../tenantScopeQuery";
import {
  buildCustomerVariancePayload,
  buildVarianceSoftness,
  customerVariancePeriod,
  emptyCustomerVariancePayload,
  type CustomerVariancePayload,
  type CustomerVarianceSoftness,
} from "./customerVariance";

/** Under the route maxDuration=60. SET LOCAL in the same transaction as the query. */
export const VARIANCE_STATEMENT_TIMEOUT = "55s";

export type LoadCustomerVarianceOpts = {
  request: Request;
  companyTag: string | null;
  customer: string;
  /** Session scope from requireApiTenantTab. 360 must pass this; missing/out-of-scope fail closed. */
  salesmanScope?: SalesmanScope | null;
  tenantScope?: { tenantTags?: string[] | null } | null;
  tenantTags?: string[] | null;
  /** When true (Mike's 360), unbound peek is empty/0 — never the full book. */
  failClosed?: boolean;
};

function emptyToNull(value: string | null | undefined) {
  const text = String(value == null ? "" : value).trim();
  return text && text !== "all" ? text : null;
}

function varianceSalesmanScope(opts: LoadCustomerVarianceOpts): SalesmanScope | undefined {
  if (opts.salesmanScope) return opts.salesmanScope;
  if (opts.failClosed) return resolve360SalesmanScope(opts.salesmanScope);
  return peekRequestSalesmanScope();
}

export async function loadCustomerVariance(opts: LoadCustomerVarianceOpts): Promise<CustomerVariancePayload> {
  const customer = String(opts.customer || "").trim();
  const scope = varianceSalesmanScope(opts);
  const parsed = await applyDemoProductLineDecode(parseYearMonth(opts.request, undefined, scope), opts.companyTag);
  const period = customerVariancePeriod(parsed.year, parsed.month);
  if (!customer) {
    return emptyCustomerVariancePayload("", period, "Customer is required");
  }
  if (parsed.salesman === SALESMAN_NONE_SENTINEL) {
    return emptyCustomerVariancePayload(customer, period);
  }

  const companyTag = emptyToNull(opts.companyTag);

  const tenantTags = resolveScopedTenantTags(opts);
  const salesman = parsed.salesman;
  const branch = parsed.branch;
  const productLine = parsed.productLine;
  const priceGroup = parsed.priceGroup;
  const ytdStart = period.ytdStart;
  const ytdEnd = period.ytdEnd;
  const lytdStart = period.lytdStart;
  const lytdEnd = period.lytdEnd;
  const sql = getSql();

  if (VARIANCE_STATEMENT_TIMEOUT !== "55s") {
    throw new Error("variance SET LOCAL must match VARIANCE_STATEMENT_TIMEOUT");
  }

  // Filter nte_invoice_h by tenant + date + cust_num first (existing
  // nte_invoice_h_tenant_inv_date_idx / nte_invoice_h_tenant_invoice_num_idx),
  // then join nte_invoice_d (nte_invoice_d_tenant_invoice_idx). SELECT only.
  // SET LOCAL in the same neon transaction so statement_timeout actually applies.
  // Return every SKU. The panel total is the sum of these rows, so a LIMIT
  // would publish only the biggest declines as if they were the whole customer.
  // SP stays in: header merchandise includes it, and this total has to match.
  const results = await sql.transaction([
    sql`SET LOCAL statement_timeout = '55s'`,
    sql`
    -- SP-KEEP-TO-MATCH-HEADER
    WITH headers AS (
      SELECT
        h.inv_date::date as inv_date,
        NULLIF(TRIM(h.invoice_num), '') as invoice_num,
        COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), ${customer}) as customer_name
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        AND h.inv_date IS NOT NULL
        AND (
          h.inv_date::date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date
          OR h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date
        )
        AND LOWER(COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${customer})
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
    ),
    line AS (
      SELECT
        h.inv_date,
        h.invoice_num,
        h.customer_name,
        COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as product,
        COALESCE(NULLIF(TRIM(d."PROD.DESC"), ''), '') as description,
        COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown') as product_line,
        COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0) as sales
      FROM headers h
      INNER JOIN public.nte_invoice_d d
        ON NULLIF(TRIM(d."INVOICE#"), '') = h.invoice_num
        AND TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
      WHERE 1=1
        AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
        AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
    ),
    totals AS (
      SELECT
        MAX(customer_name) as customer_name,
        COUNT(DISTINCT CASE WHEN inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN invoice_num END)::numeric as invoices
      FROM line
    )
    SELECT
      line.product,
      MAX(line.description) as description,
      MAX(line.product_line) as product_line,
      MAX(totals.customer_name) as customer_name,
      COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.sales ELSE 0 END), 0) as ytd,
      COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN line.sales ELSE 0 END), 0) as lytd,
      MAX(totals.invoices) as invoices
    FROM line
    CROSS JOIN totals
    GROUP BY line.product
    HAVING
      COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.sales ELSE 0 END), 0) <> 0
      OR COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN line.sales ELSE 0 END), 0) <> 0
    ORDER BY
      (
        COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.sales ELSE 0 END), 0)
        - COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN line.sales ELSE 0 END), 0)
      ) ASC
    `,
    sql`
      SELECT
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as header_ytd,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as header_lytd,
        COUNT(DISTINCT CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN NULLIF(TRIM(h.invoice_num), '') END)::numeric as header_invoices,
        COUNT(DISTINCT CASE WHEN h.inv_date::date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN NULLIF(TRIM(h.invoice_num), '') END)::numeric as header_lytd_invoices
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        AND h.inv_date IS NOT NULL
        AND (
          h.inv_date::date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date
          OR h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date
        )
        AND LOWER(COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${customer})
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
    `,
    sql`
      -- SP-KEEP-TO-MATCH-HEADER
      WITH headers AS (
        SELECT
          h.inv_date::date as inv_date,
          NULLIF(TRIM(h.invoice_num), '') as invoice_num
        FROM public.nte_invoice_h h
        WHERE 1=1
          AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
          AND h.inv_date IS NOT NULL
          AND (
            h.inv_date::date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date
            OR h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date
          )
          AND LOWER(COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${customer})
          AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
      )
      SELECT
        COALESCE(SUM(CASE WHEN h.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as line_ytd,
        COALESCE(SUM(CASE WHEN h.inv_date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as line_lytd,
        COUNT(DISTINCT CASE WHEN h.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN h.invoice_num END)::numeric as line_invoices
      FROM headers h
      INNER JOIN public.nte_invoice_d d
        ON NULLIF(TRIM(d."INVOICE#"), '') = h.invoice_num
        AND TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
      WHERE 1=1
        AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
        AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
    `,
  ]);
  const rows = Array.isArray(results) ? results[1] : [];
  const headerRow = Array.isArray(results) && Array.isArray(results[2]) ? results[2][0] || {} : {};
  const lineRow = Array.isArray(results) && Array.isArray(results[3]) ? results[3][0] || {} : {};

  const products = Array.isArray(rows) ? rows : [];
  let invoices = 0;
  let customerName = customer;
  const mapped = [];
  for (let i = 0; i < products.length; i++) {
    const row = products[i] as any;
    if (i === 0) {
      invoices = Number(row.invoices) || 0;
      if (String(row.customer_name || "").trim()) customerName = String(row.customer_name).trim();
    }
    mapped.push({
      product: String(row.product || "Unknown"),
      description: String(row.description || ""),
      productLine: String(row.product_line || "Unknown"),
      ytd: row.ytd,
      lytd: row.lytd,
    });
  }

  return buildCustomerVariancePayload({
    customer: customer,
    customerName: customerName,
    invoices: invoices,
    period: period,
    products: mapped,
    account: {
      ytd: headerRow.header_ytd,
      lytd: headerRow.header_lytd,
      invoices: headerRow.header_invoices,
    },
    lineTotals: {
      ytd: lineRow.line_ytd,
      lytd: lineRow.line_lytd,
      invoices: lineRow.line_invoices,
    },
    productLine: productLine || "",
    priceGroup: priceGroup || "",
  });
}

export type LoadCustomerVarianceSoftnessOpts = {
  request: Request;
  companyTag: string | null;
  tenantScope?: { tenantTags?: string[] | null } | null;
  tenantTags?: string[] | null;
  customers: string[];
};

function uniqueCustomerKeys(values: string[]) {
  const seen: Record<string, string> = {};
  const out: string[] = [];
  for (let i = 0; i < values.length; i++) {
    const raw = String(values[i] || "").trim();
    if (!raw) continue;
    const key = raw.toLowerCase();
    if (seen[key]) continue;
    seen[key] = raw;
    out.push(raw);
  }
  return out;
}

/**
 * Pipeline-desk batch: product-line grain only (no SKU list).
 * Same invoice windows / company tag as loadCustomerVariance.
 */
export async function loadCustomerVarianceSoftnessBatch(
  opts: LoadCustomerVarianceSoftnessOpts
): Promise<Record<string, CustomerVarianceSoftness>> {
  const customers = uniqueCustomerKeys(opts.customers);
  const parsed = await applyDemoProductLineDecode(
    parseYearMonth(opts.request, undefined, peekRequestSalesmanScope()),
    opts.companyTag
  );
  const period = customerVariancePeriod(parsed.year, parsed.month);
  if (!customers.length) return {};

  const companyTag = emptyToNull(opts.companyTag);

  const tenantTags = resolveScopedTenantTags(opts);
  const customerCsv = customers.join(",");
  const ytdStart = period.ytdStart;
  const ytdEnd = period.ytdEnd;
  const lytdStart = period.lytdStart;
  const lytdEnd = period.lytdEnd;
  const sql = getSql();

  const rows = await sql`
    WITH line AS (
      SELECT
        LOWER(COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as customer,
        COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), '') as customer_name,
        COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown') as product_line,
        h.inv_date::date as inv_date,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) as sales
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h
        ON h.invoice_num = d."INVOICE#"
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
      WHERE 1=1
      AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
        AND h.inv_date IS NOT NULL
        AND (
          h.inv_date::date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date
          OR h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date
        )
        AND LOWER(COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')) IN (
          SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${customerCsv}::text, ',')) AS x
        )
    )
    SELECT
      line.customer,
      MAX(line.customer_name) as customer_name,
      line.product_line,
      COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.sales ELSE 0 END), 0) as ytd,
      COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN line.sales ELSE 0 END), 0) as lytd
    FROM line
    GROUP BY line.customer, line.product_line
    HAVING
      COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.sales ELSE 0 END), 0) <> 0
      OR COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN line.sales ELSE 0 END), 0) <> 0
  `;

  const grouped: Record<string, { name: string; lines: { productLine: string; ytd: unknown; lytd: unknown }[] }> = {};
  const list = Array.isArray(rows) ? rows : [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i] as any;
    const customer = String(row.customer || "").trim().toLowerCase();
    if (!customer) continue;
    if (!grouped[customer]) {
      grouped[customer] = { name: String(row.customer_name || "").trim(), lines: [] };
    } else if (!grouped[customer].name && String(row.customer_name || "").trim()) {
      grouped[customer].name = String(row.customer_name).trim();
    }
    grouped[customer].lines.push({
      productLine: String(row.product_line || "Unknown"),
      ytd: row.ytd,
      lytd: row.lytd,
    });
  }

  const out: Record<string, CustomerVarianceSoftness> = {};
  const keys = Object.keys(grouped);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    out[key] = buildVarianceSoftness({
      customer: key,
      customerName: grouped[key].name || key,
      period: period,
      lines: grouped[key].lines,
    });
  }
  return out;
}
