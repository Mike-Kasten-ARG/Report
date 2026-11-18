import { getSql } from "../../lib/db";
import { requireApiTenant } from "../../lib/auth/sessionTenant";
import { parseYearMonthForApi } from "../../lib/demo/resolveIdentityFilter";
import { demoJson } from "../../lib/demo/session";
import { resolveScopedTenantTags } from "../../lib/tenantScopeQuery";
import { internalErrorResponse } from "../../lib/http/internalError";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const tenantTags = resolveScopedTenantTags({ companyTag: companyTag });
    const sql = getSql();
    const { searchParams } = new URL(request.url);
    const sort = searchParams.get("sort") || "top";
    const rawLimit = parseInt(searchParams.get("limit") || "20", 10);
    const limit = Math.max(1, Math.min(Number.isNaN(rawLimit) ? 20 : rawLimit, 100));
    const { startDate, endDate, salesman, branch, productLine, priceGroup } = await parseYearMonthForApi(
      request,
      undefined,
      scoped.salesmanScope,
      companyTag
    );

    const result =
      sort === "bottom"
        ? await sql`
            SELECT
              COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as product,
              COALESCE(NULLIF(TRIM(d."PROD.DESC"), ''), 'Unknown') as description,
              COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric), 0) as total,
              COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(d."ORIG.ORD.QTY"), '[,[:space:]]', '', 'g'), '')::numeric), 0) as quantity
            FROM public.nte_invoice_d d
            INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
            WHERE 1=1
            AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
            GROUP BY d."PROD", d."PROD.DESC"
            ORDER BY total ASC NULLS LAST
            LIMIT ${limit}
          `
        : await sql`
            SELECT
              COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as product,
              COALESCE(NULLIF(TRIM(d."PROD.DESC"), ''), 'Unknown') as description,
              COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric), 0) as total,
              COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(d."ORIG.ORD.QTY"), '[,[:space:]]', '', 'g'), '')::numeric), 0) as quantity
            FROM public.nte_invoice_d d
            INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
            WHERE 1=1
            AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
            GROUP BY d."PROD", d."PROD.DESC"
            ORDER BY total DESC NULLS LAST
            LIMIT ${limit}
          `;

    return demoJson(result);
  } catch (error: any) {
    return internalErrorResponse(error, "products");
  }
}
