import { NextResponse } from "next/server";
import { loadWhatIfScales } from "../../lib/whatIf/loadScales";
import { scaleMoney } from "../../lib/whatIf/apply";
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
        COALESCE(NULLIF(TRIM(h.svia_desc), ''), NULLIF(TRIM(h.shpvia), ''), 'Unknown') as ship_via,
        SUM(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric) as total,
        COUNT(*) as count
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
          AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND TRIM(ddim.tenant_id::text) = ANY(${tenantTags}::text[])
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        ))
      GROUP BY h.svia_desc, h.shpvia
      ORDER BY total DESC NULLS LAST
      LIMIT 20
    `;
    const scales = await loadWhatIfScales(request);
    return NextResponse.json(
      result.map((r: any) => ({
        ship_via: r.ship_via || "Unknown",
        total: scales ? scaleMoney(Number(r.total || 0), scales.window.salesFactor) : Number(r.total || 0),
        count: Number(r.count || 0),
      }))
    );
  } catch (e: any) {
    return internalErrorResponse(e, "shipvia");
  }
}
