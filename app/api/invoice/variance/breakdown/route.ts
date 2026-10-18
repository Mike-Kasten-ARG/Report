import { NextResponse } from "next/server";
import { querySalesmanScope, requireApiTenantScope } from "../../../../lib/tenant-scope";
import { nteScopeFrag, nteTenantFrag, scopedSql } from "../../../../lib/scope-sql";
import { parseSalesmanValue } from "../../../../lib/auth/salesmanFilter";
import { getSql } from "../../../../lib/db";
import { demoJson, sessionDemoEnabled } from "../../../../lib/demo/session";
import {
  loadInvoiceSalesmanCatalog,
  parseInvoiceYearMonth,
  scopedResolvedInvoiceSalesman,
} from "../../../../lib/invoiceSalesmanResolve";
import {
  INVOICE_VARIANCE_BREAKDOWN_LIMIT,
  invoiceDashWindows,
  parseVarianceBy,
  parseVarianceCompare,
  resolveVarianceCustomerTenant,
  shapeVarianceRows,
} from "../../../../lib/invoiceDashVariance";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

/**
 * Invoice Dash down-row mix. LINE.EXT + PROD / PROD.LINE match /api/top-products
 * and productLine360 on main. Scoped to one salesman or customer.
 */
export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const scope = scoped.scope;
    const { searchParams } = new URL(request.url);
    const entityId = String(searchParams.get("id") || searchParams.get("entity") || "").trim();
    if (!entityId) {
      return NextResponse.json({ error: "id is required" }, { status: 400 });
    }
    const sql = scopedSql(getSql() as any);
    const companyTag = scope.primary.tag;
    const demoMode = await sessionDemoEnabled();
    const parsed = await parseInvoiceYearMonth(request, undefined, querySalesmanScope(scope, scoped.tenant ? scoped.tenant.salesmanScope : undefined), {
      sql: getSql() as any,
      companyTag: companyTag,
      demoMode: demoMode,
      scope: scope,
    });
    const compare = parseVarianceCompare(searchParams.get("compare"));
    const by = parseVarianceBy(searchParams.get("by"));
    const customerTenant = resolveVarianceCustomerTenant(scope, by, searchParams.get("tenantTag"));
    if (!customerTenant.ok) {
      return NextResponse.json({ error: customerTenant.error }, { status: customerTenant.status });
    }
    const windows = invoiceDashWindows(compare, parsed.year, parsed.month);
    const salesman =
      by === "salesman"
        ? scopedResolvedInvoiceSalesman(
            parseSalesmanValue(entityId),
            await loadInvoiceSalesmanCatalog(sql, companyTag, scope),
            querySalesmanScope(scope, scoped.tenant ? scoped.tenant.salesmanScope : undefined),
            { demoMode: demoMode }
          ).salesman
        : parsed.salesman;
    const customer = by === "customer" ? entityId : null;
    const customerTenantTag = by === "customer" ? customerTenant.tenantTag : null;
    const branch = parsed.branch;
    const productLine = parsed.productLine;
    const priceGroup = parsed.priceGroup;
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
            AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text)
            AND ${nteScopeFrag("h", scope)}
          WHERE 1=1
            AND TRIM(h.tenant_id::text) = COALESCE(${customerTenantTag}::text, TRIM(h.tenant_id::text))
          AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
            AND ${nteTenantFrag("d", scope)}
            AND h.inv_date IS NOT NULL
            AND (
              h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date
              OR h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date
            )
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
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
            AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text)
            AND ${nteScopeFrag("h", scope)}
          WHERE 1=1
            AND TRIM(h.tenant_id::text) = COALESCE(${customerTenantTag}::text, TRIM(h.tenant_id::text))
          AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
            AND ${nteTenantFrag("d", scope)}
            AND h.inv_date IS NOT NULL
            AND (
              h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date
              OR h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date
            )
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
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

    return demoJson({
      partial: "breakdown",
      compare: windows.compare,
      by: by,
      entityId: entityId,
      windows: windows,
      products: shapeVarianceRows(Array.isArray(products) ? products : []),
      productLines: shapeVarianceRows(Array.isArray(productLines) ? productLines : []),
    });
  } catch (error: any) {
    return NextResponse.json({ error: error && error.message ? error.message : "Variance breakdown failed" }, { status: 500 });
  }
}
