import { getSql } from "../../lib/db";
import { parseYearMonthForApi } from "../../lib/demo/resolveIdentityFilter";
import { requireApiTenant } from "../../lib/auth/sessionTenant";
import { demoJson } from "../../lib/demo/session";
import { loadWhatIfScales } from "../../lib/whatIf/loadScales";
import { restateSalesRows } from "../../lib/whatIf/restate";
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
        COALESCE(NULLIF(TRIM(h.shipto_state), ''), 'Unknown') as state,
        SUM(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric) as total,
        COUNT(*) as count,
        ROUND(
          SUM(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric) / COUNT(*),
          2
        ) as avg
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        AND h.mdse_amt IS NOT NULL AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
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
      GROUP BY h.shipto_state
      ORDER BY total DESC NULLS LAST
      LIMIT 50
    `;
    const scales = await loadWhatIfScales(request);
    const rows = result.map((r: any) => ({
      state: r.state,
      total: Number(r.total || 0),
      count: Number(r.count || 0),
      avg: Number(r.avg || 0),
    }));
    return demoJson(scales ? restateSalesRows(rows, scales.window) : rows);
  } catch (error: any) {
    return internalErrorResponse(error, "geography");
  }
}
