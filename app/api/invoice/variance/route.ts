import { NextResponse } from "next/server";
import { querySalesmanScope, requireApiTenantScope } from "../../../lib/tenant-scope";
import { attachTenantFields, nteScopeFrag, nteTenantFrag, scopedSql } from "../../../lib/scope-sql";
import { getSql } from "../../../lib/db";
import { demoJson, sessionDemoEnabled } from "../../../lib/demo/session";
import { loadWhatIfScales } from "../../../lib/whatIf/loadScales";
import { restateVarianceRows } from "../../../lib/whatIf/restate";
import { parseInvoiceYearMonth } from "../../../lib/invoiceSalesmanResolve";
import {
  invoiceDashWindows,
  invoiceVarianceLimit,
  parseVarianceBy,
  parseVarianceCompare,
  shapeVarianceRows,
  varianceSearchLike,
} from "../../../lib/invoiceDashVariance";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Invoice Dash rollup: header-only nte_invoice_h (same mdse_amt / salesman /
 * customer expressions as /api/kpis, /api/sales, /api/top-customers).
 * Line grain is /api/invoice/variance/breakdown.
 */
export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const scope = scoped.scope;
    const { searchParams } = new URL(request.url);
    const demoMode = await sessionDemoEnabled();
    const parsed = await parseInvoiceYearMonth(request, undefined, querySalesmanScope(scope), {
      sql: getSql() as any,
      companyTag: scope.primary.tag,
      demoMode: demoMode,
      scope: scope,
    });
    const compare = parseVarianceCompare(searchParams.get("compare"));
    const by = parseVarianceBy(searchParams.get("by"));
    const qLike = varianceSearchLike(searchParams.get("q") || searchParams.get("customer"));
    const windows = invoiceDashWindows(compare, parsed.year, parsed.month);
    const limit = Math.max(1, Math.min(invoiceVarianceLimit(by), 150));
    const sql = scopedSql(getSql() as any);
    const salesman = parsed.salesman;
    const branch = parsed.branch;
    const productLine = parsed.productLine;
    const priceGroup = parsed.priceGroup;
    const currentStart = windows.currentStart;
    const currentEnd = windows.currentEnd;
    const priorStart = windows.priorStart;
    const priorEnd = windows.priorEnd;

    const raw =
      by === "customer"
        ? await sql`
            SELECT
              x.tenant_tag,
              x.id,
              x.name,
              x.current,
              x.prior,
              x.invoices,
              x.prior_invoices
            FROM (
              SELECT
                TRIM(h.tenant_id::text) as tenant_tag,
                COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as id,
                MAX(COALESCE(NULLIF(TRIM(h.cust_nm), ''), COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown'))) as name,
                COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as current,
                COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as prior,
                COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date) as invoices,
                COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date) as prior_invoices
              FROM public.nte_invoice_h h
              WHERE 1=1
                AND ${nteScopeFrag("h", scope)}
                AND h.inv_date IS NOT NULL
                AND (
                  h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date
                  OR h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date
                )
                AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
                AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
                AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
                  SELECT 1 FROM public.nte_invoice_d ddim
                  WHERE ddim."INVOICE#" = h.invoice_num
                  AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
                  AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
                    AND ${nteTenantFrag("ddim", scope)}
                    AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
                    AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
                ))
              GROUP BY TRIM(h.tenant_id::text), COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')
            ) x
            WHERE (x.current <> 0 OR x.prior <> 0)
              AND (${qLike}::text IS NULL OR LOWER(x.name) LIKE LOWER(${qLike}) OR LOWER(x.id) LIKE LOWER(${qLike}))
            ORDER BY
              CASE WHEN (x.current - x.prior) < 0 THEN 0 ELSE 1 END,
              CASE WHEN x.prior > 0 THEN (x.current - x.prior) / x.prior ELSE 1 END ASC,
              (x.current - x.prior) ASC,
              x.name ASC
            LIMIT ${limit + 1}
          `
        : await sql`
            SELECT
              x.tenant_tag,
              x.id,
              x.name,
              x.slsman_codes,
              x.current,
              x.prior,
              x.invoices,
              x.prior_invoices
            FROM (
              SELECT
                TRIM(h.tenant_id::text) as tenant_tag,
                COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as id,
                COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as name,
                STRING_AGG(DISTINCT NULLIF(TRIM(h.slsman), ''), ',' ORDER BY NULLIF(TRIM(h.slsman), '')) as slsman_codes,
                COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as current,
                COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as prior,
                COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date) as invoices,
                COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date) as prior_invoices
              FROM public.nte_invoice_h h
              WHERE 1=1
                AND ${nteScopeFrag("h", scope)}
                AND h.inv_date IS NOT NULL
                AND (
                  h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date
                  OR h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date
                )
                AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
                AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
                AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
                  SELECT 1 FROM public.nte_invoice_d ddim
                  WHERE ddim."INVOICE#" = h.invoice_num
                  AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
                  AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
                    AND ${nteTenantFrag("ddim", scope)}
                    AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
                    AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
                ))
              GROUP BY TRIM(h.tenant_id::text), COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')
            ) x
            WHERE (x.current <> 0 OR x.prior <> 0)
              AND (${qLike}::text IS NULL OR LOWER(x.name) LIKE LOWER(${qLike}) OR LOWER(x.id) LIKE LOWER(${qLike}))
            ORDER BY
              CASE WHEN (x.current - x.prior) < 0 THEN 0 ELSE 1 END,
              CASE WHEN x.prior > 0 THEN (x.current - x.prior) / x.prior ELSE 1 END ASC,
              (x.current - x.prior) ASC,
              x.name ASC
            LIMIT ${limit + 1}
          `;

    const list = Array.isArray(raw) ? raw : [];
    const truncated = list.length > limit;
    const rows = shapeVarianceRows(truncated ? list.slice(0, limit) : list).map(function (row, i) {
      const src = (truncated ? list.slice(0, limit) : list)[i] || {};
      return attachTenantFields(scope, String(src.tenant_tag || ""), row);
    });
    const scales = await loadWhatIfScales(request);
    return demoJson({
      partial: "core",
      compare: windows.compare,
      by: by,
      windows: windows,
      rows: scales ? restateVarianceRows(rows, scales) : rows,
      truncated: truncated,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error && error.message ? error.message : "Variance failed" }, { status: 500 });
  }
}
