import { getSql } from "./db";
import {
  INVOICE_VARIANCE_BREAKDOWN_LIMIT,
  invoiceVarianceLimit,
  invoiceVarianceWindows,
  shapeVarianceRow,
  sortVarianceRowsDefault,
  type InvoiceVarianceBreakdown,
  type InvoiceVarianceRow,
  type InvoiceVarianceWindows,
  type VarianceBy,
  type VarianceCompare,
} from "./invoiceVariance";

/** Header-only rollup. Line grain waits for an expanded down. */
export const INVOICE_VARIANCE_CORE_QUERY_CONTRACT = {
  usesRegexpReplace: false,
  usesSelectStar: false,
  usesCreateIndex: false,
  driveFromInvoiceHeader: true,
  deferLineBreakdowns: true,
  invDatePredicate: "h.inv_date::date",
};

export type InvoiceVarianceLoadOpts = {
  companyTag: string | null;
  compare: VarianceCompare;
  by: VarianceBy;
  year: number | null;
  month: number | null;
  salesman: string | null;
  branch: string | null;
  productLine: string | null;
  priceGroup: string | null;
  limit?: number;
};

export type InvoiceVarianceBreakdownOpts = InvoiceVarianceLoadOpts & {
  entityId: string;
};

function shapeRows(raw: any[]): InvoiceVarianceRow[] {
  const out: InvoiceVarianceRow[] = [];
  for (let i = 0; i < raw.length; i++) {
    const row = shapeVarianceRow({
      id: raw[i].id,
      name: raw[i].name,
      current: raw[i].current,
      prior: raw[i].prior,
      invoices: raw[i].invoices,
      priorInvoices: raw[i].prior_invoices,
    });
    if (row) out.push(row);
  }
  return sortVarianceRowsDefault(out);
}

export async function loadInvoiceVarianceRollup(opts: InvoiceVarianceLoadOpts): Promise<{
  windows: InvoiceVarianceWindows;
  by: VarianceBy;
  rows: InvoiceVarianceRow[];
  truncated: boolean;
}> {
  const sql = getSql() as any;
  const windows = invoiceVarianceWindows(opts.compare, opts.year, opts.month);
  const limit = Math.max(1, Math.min(opts.limit || invoiceVarianceLimit(opts.by), 150));
  const companyTag = opts.companyTag;
  const salesman = opts.salesman;
  const branch = opts.branch;
  const productLine = opts.productLine;
  const priceGroup = opts.priceGroup;
  const currentStart = windows.currentStart;
  const currentEnd = windows.currentEnd;
  const priorStart = windows.priorStart;
  const priorEnd = windows.priorEnd;

  const raw =
    opts.by === "customer"
      ? await sql`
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
              COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as current,
              COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as prior,
              COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date) as invoices,
              COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date) as prior_invoices
            FROM public.nte_invoice_h h
            WHERE 1=1
              AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
              AND h.inv_date IS NOT NULL
              AND (
                h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date
                OR h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date
              )
              AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
              AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
              AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
                SELECT 1 FROM public.nte_invoice_d ddim
                WHERE ddim."INVOICE#" = h.invoice_num
                  AND (${companyTag}::text IS NULL OR TRIM(ddim.tenant_id::text) = ${companyTag})
                  AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
                  AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
              ))
            GROUP BY COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')
          ) x
          WHERE x.current <> 0 OR x.prior <> 0
          ORDER BY
            CASE WHEN (x.current - x.prior) < 0 THEN 0 ELSE 1 END,
            CASE WHEN x.prior > 0 THEN (x.current - x.prior) / x.prior ELSE 1 END ASC,
            (x.current - x.prior) ASC,
            x.name ASC
          LIMIT ${limit + 1}
        `
      : await sql`
          SELECT
            x.id,
            x.name,
            x.current,
            x.prior,
            x.invoices,
            x.prior_invoices
          FROM (
            SELECT
              COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as id,
              COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as name,
              COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as current,
              COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as prior,
              COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date) as invoices,
              COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date) as prior_invoices
            FROM public.nte_invoice_h h
            WHERE 1=1
              AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
              AND h.inv_date IS NOT NULL
              AND (
                h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date
                OR h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date
              )
              AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
              AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
              AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
                SELECT 1 FROM public.nte_invoice_d ddim
                WHERE ddim."INVOICE#" = h.invoice_num
                  AND (${companyTag}::text IS NULL OR TRIM(ddim.tenant_id::text) = ${companyTag})
                  AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
                  AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
              ))
            GROUP BY COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')
          ) x
          WHERE x.current <> 0 OR x.prior <> 0
          ORDER BY
            CASE WHEN (x.current - x.prior) < 0 THEN 0 ELSE 1 END,
            CASE WHEN x.prior > 0 THEN (x.current - x.prior) / x.prior ELSE 1 END ASC,
            (x.current - x.prior) ASC,
            x.name ASC
          LIMIT ${limit + 1}
        `;

  const list = Array.isArray(raw) ? raw : [];
  const truncated = list.length > limit;
  return {
    windows: windows,
    by: opts.by,
    rows: shapeRows(truncated ? list.slice(0, limit) : list),
    truncated: truncated,
  };
}

export async function loadInvoiceVarianceBreakdown(
  opts: InvoiceVarianceBreakdownOpts
): Promise<{
  windows: InvoiceVarianceWindows;
  by: VarianceBy;
  entityId: string;
  breakdown: InvoiceVarianceBreakdown;
}> {
  const sql = getSql() as any;
  const windows = invoiceVarianceWindows(opts.compare, opts.year, opts.month);
  const entityId = String(opts.entityId || "").trim();
  const companyTag = opts.companyTag;
  const salesman = opts.by === "salesman" ? entityId : opts.salesman;
  const customer = opts.by === "customer" ? entityId : null;
  const branch = opts.branch;
  const productLine = opts.productLine;
  const priceGroup = opts.priceGroup;
  const currentStart = windows.currentStart;
  const currentEnd = windows.currentEnd;
  const priorStart = windows.priorStart;
  const priorEnd = windows.priorEnd;
  const limit = INVOICE_VARIANCE_BREAKDOWN_LIMIT;

  const [products, productLines] = await Promise.all([
    sql`
      SELECT
        x.id,
        x.name,
        x.current,
        x.prior,
        x.invoices,
        x.prior_invoices
      FROM (
        SELECT
          COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as id,
          MAX(COALESCE(NULLIF(TRIM(d."PROD.DESC"), ''), COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown'))) as name,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as current,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as prior,
          COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date) as invoices,
          COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date) as prior_invoices
        FROM public.nte_invoice_d d
        INNER JOIN public.nte_invoice_h h
          ON h.invoice_num = d."INVOICE#"
          AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        WHERE 1=1
          AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
          AND h.inv_date IS NOT NULL
          AND (
            h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date
            OR h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date
          )
          AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
          AND (${customer}::text IS NULL OR COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') = ${customer})
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
          AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
          AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        GROUP BY COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')
      ) x
      WHERE x.current <> 0 OR x.prior <> 0
      ORDER BY
        CASE WHEN (x.current - x.prior) < 0 THEN 0 ELSE 1 END,
        CASE WHEN x.prior > 0 THEN (x.current - x.prior) / x.prior ELSE 1 END ASC,
        (x.current - x.prior) ASC
      LIMIT ${limit}
    `,
    sql`
      SELECT
        x.id,
        x.name,
        x.current,
        x.prior,
        x.invoices,
        x.prior_invoices
      FROM (
        SELECT
          COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown') as id,
          COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown') as name,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as current,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as prior,
          COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date) as invoices,
          COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date) as prior_invoices
        FROM public.nte_invoice_d d
        INNER JOIN public.nte_invoice_h h
          ON h.invoice_num = d."INVOICE#"
          AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        WHERE 1=1
          AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
          AND h.inv_date IS NOT NULL
          AND (
            h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date
            OR h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date
          )
          AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
          AND (${customer}::text IS NULL OR COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') = ${customer})
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
          AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
          AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        GROUP BY COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')
      ) x
      WHERE x.current <> 0 OR x.prior <> 0
      ORDER BY
        CASE WHEN (x.current - x.prior) < 0 THEN 0 ELSE 1 END,
        CASE WHEN x.prior > 0 THEN (x.current - x.prior) / x.prior ELSE 1 END ASC,
        (x.current - x.prior) ASC
      LIMIT ${limit}
    `,
  ]);

  return {
    windows: windows,
    by: opts.by,
    entityId: entityId,
    breakdown: {
      products: shapeRows(Array.isArray(products) ? products : []),
      productLines: shapeRows(Array.isArray(productLines) ? productLines : []),
    },
  };
}

