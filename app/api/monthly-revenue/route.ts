import { NextResponse } from "next/server";
import { getSql } from "../../lib/db";
import { parseYearMonthForApi } from "../../lib/demo/resolveIdentityFilter";
import { requireApiTenant } from "../../lib/auth/sessionTenant";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const sql = getSql();
    const { startDate, endDate, salesman, branch, productLine, priceGroup } = await parseYearMonthForApi(
      request,
      undefined,
      scoped.salesmanScope,
      companyTag
    );

    const r = await sql`
      SELECT
        TO_CHAR(h.inv_date::date, 'YYYY-MM') as month,
        SUM(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric) as revenue,
        COUNT(*) as orders
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND h.inv_date IS NOT NULL AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
          AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND (${companyTag}::text IS NULL OR TRIM(ddim.tenant_id::text) = ${companyTag})
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        ))
      GROUP BY TO_CHAR(h.inv_date::date, 'YYYY-MM')
      ORDER BY month DESC
      LIMIT 36
    `;
    return NextResponse.json(r);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
