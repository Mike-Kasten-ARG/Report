/**
 * Live “Why is this down?” drivers from nte_invoice_h / nte_invoice_d.
 * SELECT only. Same mdse_amt / LINE.EXT / window math as Invoice Dash variance.
 * Fail-soft: a sparse bucket is omitted and listed in `missing`.
 */

import { getSql } from "../db";
import { invoiceDashWindows, parseVarianceCompare } from "../invoiceDashVariance";
import { resolveScopedTenantTags } from "../tenantScopeQuery";
import {
  assembleWhyDownPayload,
  shapeWhyDownDriver,
  WHY_DOWN_DRIVER_LIMIT,
  whyDownLoadInputFromContext,
  type WhyDownDriver,
  type WhyDownHouse,
  type WhyDownMetric,
  type WhyDownPayload,
} from "./whyDown";

export { whyDownLoadInputFromContext };

export type WhyDownLoadInput = {
  companyTag: string | null;
  tenantScope?: { tenantTags?: string[] | null } | null;
  tenantTags?: string[] | null;
  year: number | null;
  month: number | null;
  compare?: string | null;
  salesman?: string | null;
  branch?: string | null;
  productLine?: string | null;
  priceGroup?: string | null;
  customer?: string | null;
  metric?: WhyDownMetric;
  label?: string;
};

function clean(value: unknown) {
  const text = String(value == null ? "" : value).trim();
  if (!text) return "";
  const lower = text.toLowerCase();
  if (lower === "all" || lower === "unknown") return "";
  return text;
}

function nullable(value: unknown): string | null {
  const text = clean(value);
  return text || null;
}

function shapeHouse(raw: any): WhyDownHouse | null {
  if (!raw) return null;
  const current = Number(raw.current) || 0;
  const prior = Number(raw.prior) || 0;
  if (current === 0 && prior === 0) return null;
  const delta = Math.round((current - prior) * 100) / 100;
  const priorN = prior;
  return {
    current: current,
    prior: prior,
    delta: delta,
    pct: priorN > 0 ? Math.round((delta / priorN) * 1000) / 10 : null,
    invoices: Number(raw.invoices) || 0,
    priorInvoices: Number(raw.prior_invoices) || 0,
    down: delta < 0,
  };
}

function shapeList(raw: unknown, kind: WhyDownDriver["kind"]): WhyDownDriver[] {
  const list = Array.isArray(raw) ? raw : [];
  const out: WhyDownDriver[] = [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i] || {};
    const shaped = shapeWhyDownDriver({
      kind: kind,
      id: row.id,
      name: row.name,
      current: row.current,
      prior: row.prior,
      invoices: row.invoices,
      priorInvoices: row.prior_invoices,
      invoice: row.invoice || row.id,
      cust: row.cust_num || row.cust,
      customerName: row.customer_name || row.name,
      salesman: row.salesman,
      productLine: row.product_line || row.id,
      invDate: row.inv_date,
    });
    if (shaped) out.push(shaped);
  }
  return out;
}

export async function loadWhyDownDrivers(input: WhyDownLoadInput): Promise<WhyDownPayload> {
  const compare = parseVarianceCompare(input.compare);
  const windows = invoiceDashWindows(compare, input.year, input.month);
  const missing: string[] = [];
  const companyTag = input.companyTag;
  const tenantTags = resolveScopedTenantTags(input);
  const salesman = nullable(input.salesman);
  const branch = nullable(input.branch);
  const productLine = nullable(input.productLine);
  const priceGroup = nullable(input.priceGroup);
  const customer = nullable(input.customer);
  const currentStart = windows.currentStart;
  const currentEnd = windows.currentEnd;
  const priorStart = windows.priorStart;
  const priorEnd = windows.priorEnd;
  const limit = WHY_DOWN_DRIVER_LIMIT;
  const sql = getSql() as any;

  const headerWhere = {
    companyTag,
    tenantTags,
    salesman,
    branch,
    productLine,
    priceGroup,
    customer,
    currentStart,
    currentEnd,
    priorStart,
    priorEnd,
  };

  let house: WhyDownHouse | null = null;
  let customers: WhyDownDriver[] = [];
  let lines: WhyDownDriver[] = [];
  let invoices: WhyDownDriver[] = [];
  let salesmen: WhyDownDriver[] = [];

  const houseP = queryHouse(sql, headerWhere)
    .then(function (row) {
      house = shapeHouse(row);
    })
    .catch(function () {
      missing.push("house total");
    });

  const customersP = queryCustomers(sql, headerWhere, limit)
    .then(function (rows) {
      customers = shapeList(rows, "customer");
    })
    .catch(function () {
      missing.push("customers");
    });

  const linesP = queryLines(sql, headerWhere, limit)
    .then(function (rows) {
      lines = shapeList(rows, "line");
    })
    .catch(function () {
      missing.push("product lines");
    });

  const invoicesP = queryInvoices(sql, headerWhere, limit)
    .then(function (rows) {
      invoices = shapeList(rows, "invoice");
    })
    .catch(function () {
      missing.push("invoices");
    });

  const salesmenP = customer
    ? Promise.resolve()
    : querySalesmen(sql, headerWhere, limit)
        .then(function (rows) {
          salesmen = shapeList(rows, "salesman");
        })
        .catch(function () {
          missing.push("salesmen");
        });

  await Promise.all([houseP, customersP, linesP, invoicesP, salesmenP]);

  return assembleWhyDownPayload({
    compare: compare,
    metric: input.metric || "invoice_sales",
    label: input.label || (compare === "yoy" ? "Invoice sales YoY" : "Invoice sales MoM"),
    windows: windows,
    house: house,
    customers: customers,
    lines: lines,
    invoices: invoices,
    salesmen: salesmen,
    missing: missing,
  });
}

type HeaderWhere = {
  companyTag: string | null;
  tenantTags: string[];
  salesman: string | null;
  branch: string | null;
  productLine: string | null;
  priceGroup: string | null;
  customer: string | null;
  currentStart: string;
  currentEnd: string;
  priorStart: string;
  priorEnd: string;
};

async function queryHouse(sql: any, w: HeaderWhere) {
  const rows = await sql`
    SELECT
      COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.currentStart}::date AND ${w.currentEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as current,
      COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.priorStart}::date AND ${w.priorEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as prior,
      COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${w.currentStart}::date AND ${w.currentEnd}::date) as invoices,
      COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${w.priorStart}::date AND ${w.priorEnd}::date) as prior_invoices
    FROM public.nte_invoice_h h
    WHERE 1=1
      AND TRIM(h.tenant_id::text) = ANY(${w.tenantTags}::text[])
      AND h.inv_date IS NOT NULL
      AND (
        h.inv_date::date BETWEEN ${w.currentStart}::date AND ${w.currentEnd}::date
        OR h.inv_date::date BETWEEN ${w.priorStart}::date AND ${w.priorEnd}::date
      )
      AND (${w.salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${w.salesman}::text, ',')) AS x))
      AND (${w.customer}::text IS NULL OR COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') = ${w.customer})
      AND (${w.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${w.branch})
      AND ((${w.productLine}::text IS NULL AND ${w.priceGroup}::text IS NULL) OR EXISTS (
        SELECT 1 FROM public.nte_invoice_d ddim
        WHERE ddim."INVOICE#" = h.invoice_num
        AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
          AND TRIM(ddim.tenant_id::text) = ANY(${w.tenantTags}::text[])
          AND (${w.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${w.productLine}::text, ',')) AS x))
          AND (${w.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${w.priceGroup}::text, ',')) AS x))
      ))
  `;
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

async function queryCustomers(sql: any, w: HeaderWhere, limit: number) {
  return sql`
    SELECT
      x.id,
      x.name,
      x.current,
      x.prior,
      x.invoices,
      x.prior_invoices
    FROM (
      SELECT
        COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as id,
        MAX(COALESCE(NULLIF(TRIM(h.cust_nm), ''), COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown'))) as name,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.currentStart}::date AND ${w.currentEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as current,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.priorStart}::date AND ${w.priorEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as prior,
        COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${w.currentStart}::date AND ${w.currentEnd}::date) as invoices,
        COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${w.priorStart}::date AND ${w.priorEnd}::date) as prior_invoices
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${w.tenantTags}::text[])
        AND h.inv_date IS NOT NULL
        AND (
          h.inv_date::date BETWEEN ${w.currentStart}::date AND ${w.currentEnd}::date
          OR h.inv_date::date BETWEEN ${w.priorStart}::date AND ${w.priorEnd}::date
        )
        AND (${w.salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${w.salesman}::text, ',')) AS x))
        AND (${w.customer}::text IS NULL OR COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') = ${w.customer})
        AND (${w.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${w.branch})
        AND ((${w.productLine}::text IS NULL AND ${w.priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
          AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND TRIM(ddim.tenant_id::text) = ANY(${w.tenantTags}::text[])
            AND (${w.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${w.productLine}::text, ',')) AS x))
            AND (${w.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${w.priceGroup}::text, ',')) AS x))
        ))
      GROUP BY COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')
    ) x
    WHERE (x.current <> 0 OR x.prior <> 0) AND (x.current - x.prior) < 0
    ORDER BY (x.current - x.prior) ASC, x.name ASC
    LIMIT ${limit}
  `;
}

async function querySalesmen(sql: any, w: HeaderWhere, limit: number) {
  return sql`
    SELECT
      x.id,
      x.name,
      x.current,
      x.prior,
      x.invoices,
      x.prior_invoices,
      x.id as salesman
    FROM (
      SELECT
        COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as id,
        COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as name,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.currentStart}::date AND ${w.currentEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as current,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.priorStart}::date AND ${w.priorEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as prior,
        COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${w.currentStart}::date AND ${w.currentEnd}::date) as invoices,
        COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${w.priorStart}::date AND ${w.priorEnd}::date) as prior_invoices
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${w.tenantTags}::text[])
        AND h.inv_date IS NOT NULL
        AND (
          h.inv_date::date BETWEEN ${w.currentStart}::date AND ${w.currentEnd}::date
          OR h.inv_date::date BETWEEN ${w.priorStart}::date AND ${w.priorEnd}::date
        )
        AND (${w.salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${w.salesman}::text, ',')) AS x))
        AND (${w.customer}::text IS NULL OR COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') = ${w.customer})
        AND (${w.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${w.branch})
        AND ((${w.productLine}::text IS NULL AND ${w.priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
          AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND TRIM(ddim.tenant_id::text) = ANY(${w.tenantTags}::text[])
            AND (${w.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${w.productLine}::text, ',')) AS x))
            AND (${w.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${w.priceGroup}::text, ',')) AS x))
        ))
      GROUP BY COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')
    ) x
    WHERE (x.current <> 0 OR x.prior <> 0) AND (x.current - x.prior) < 0
    ORDER BY (x.current - x.prior) ASC, x.name ASC
    LIMIT ${limit}
  `;
}

async function queryLines(sql: any, w: HeaderWhere, limit: number) {
  return sql`
    SELECT
      x.id,
      x.name,
      x.current,
      x.prior,
      x.invoices,
      x.prior_invoices,
      x.id as product_line
    FROM (
      SELECT
        COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown') as id,
        COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown') as name,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.currentStart}::date AND ${w.currentEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as current,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.priorStart}::date AND ${w.priorEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as prior,
        COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${w.currentStart}::date AND ${w.currentEnd}::date) as invoices,
        COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${w.priorStart}::date AND ${w.priorEnd}::date) as prior_invoices
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h
        ON h.invoice_num = d."INVOICE#"
        AND TRIM(h.tenant_id::text) = ANY(${w.tenantTags}::text[])
      WHERE 1=1
      AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${w.tenantTags}::text[])
        AND h.inv_date IS NOT NULL
        AND (
          h.inv_date::date BETWEEN ${w.currentStart}::date AND ${w.currentEnd}::date
          OR h.inv_date::date BETWEEN ${w.priorStart}::date AND ${w.priorEnd}::date
        )
        AND (${w.salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${w.salesman}::text, ',')) AS x))
        AND (${w.customer}::text IS NULL OR COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') = ${w.customer})
        AND (${w.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${w.branch})
        AND (${w.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${w.productLine}::text, ',')) AS x))
        AND (${w.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${w.priceGroup}::text, ',')) AS x))
      GROUP BY COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')
    ) x
    WHERE (x.current <> 0 OR x.prior <> 0) AND (x.current - x.prior) < 0
    ORDER BY (x.current - x.prior) ASC, x.name ASC
    LIMIT ${limit}
  `;
}

async function queryInvoices(sql: any, w: HeaderWhere, limit: number) {
  return sql`
    SELECT
      x.id,
      x.name,
      x.current,
      x.prior,
      x.invoices,
      x.prior_invoices,
      x.id as invoice,
      x.cust_num,
      x.name as customer_name,
      x.inv_date
    FROM (
      SELECT
        COALESCE(NULLIF(TRIM(h.invoice_num), ''), 'Unknown') as id,
        MAX(COALESCE(NULLIF(TRIM(h.cust_nm), ''), COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown'))) as name,
        COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust_num,
        MAX(h.inv_date)::date as inv_date,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.currentStart}::date AND ${w.currentEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as current,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.priorStart}::date AND ${w.priorEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as prior,
        COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${w.currentStart}::date AND ${w.currentEnd}::date) as invoices,
        COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${w.priorStart}::date AND ${w.priorEnd}::date) as prior_invoices
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${w.tenantTags}::text[])
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date BETWEEN ${w.priorStart}::date AND ${w.priorEnd}::date
        AND (${w.salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${w.salesman}::text, ',')) AS x))
        AND (${w.customer}::text IS NULL OR COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') = ${w.customer})
        AND (${w.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${w.branch})
        AND ((${w.productLine}::text IS NULL AND ${w.priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
          AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND TRIM(ddim.tenant_id::text) = ANY(${w.tenantTags}::text[])
            AND (${w.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${w.productLine}::text, ',')) AS x))
            AND (${w.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${w.priceGroup}::text, ',')) AS x))
        ))
      GROUP BY COALESCE(NULLIF(TRIM(h.invoice_num), ''), 'Unknown'), COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')
    ) x
    WHERE x.prior > 0
    ORDER BY x.prior DESC, x.name ASC
    LIMIT ${limit}
  `;
}
