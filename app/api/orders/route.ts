import { NextResponse } from "next/server";
import { getSql } from "../../lib/db";
import { parseYearMonthForApi } from "../../lib/demo/resolveIdentityFilter";
import { requireApiTenant } from "../../lib/auth/sessionTenant";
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
    const { startDate, endDate, salesman, branch, productLine, priceGroup } = await parseYearMonthForApi(
      request,
      undefined,
      scoped.salesmanScope,
      companyTag
    );

    const result = await sql`
      SELECT
        d."INVOICE#",
        d."PROD",
        d."LINE.ITEM.WHSE",
        h.shpvia,
        SUM(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric) as order_total,
        SUM(NULLIF(REGEXP_REPLACE(TRIM(d."ORIG.ORD.QTY"), '[,[:space:]]', '', 'g'), '')::numeric) as qty,
        MIN(h.inv_date) as order_date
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
      GROUP BY d."INVOICE#", d."PROD", d."LINE.ITEM.WHSE", h.shpvia
      ORDER BY MIN(h.inv_date) DESC NULLS LAST
      LIMIT 50
    `;
    return NextResponse.json(
      result.map((r: any) => ({
        orderNumber: r["INVOICE#"],
        product: r["PROD"],
        warehouse: r["LINE.ITEM.WHSE"],
        shipVia: r.shpvia,
        orderTotal: Number(r.order_total || 0),
        quantity: Number(r.qty || 0),
        orderDate: r.order_date,
      }))
    );
  } catch (e: any) {
    return internalErrorResponse(e, "orders");
  }
}
