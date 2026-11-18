import { getSql } from "../../lib/db";
import { querySalesmanScope, requireApiTenantScope } from "../../lib/tenant-scope";
import { attachTenantFields, nteScopeFrag, nteTenantFrag, scopedSql } from "../../lib/scope-sql";
import { demoJson, sessionDemoEnabled } from "../../lib/demo/session";
import { parseInvoiceYearMonth, shapeInvoiceSalesRows } from "../../lib/invoiceSalesmanResolve";
import { loadWhatIfScales } from "../../lib/whatIf/loadScales";
import { restateSalesRows } from "../../lib/whatIf/restate";
import { internalErrorResponse } from "../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const scope = scoped.scope;
    const companyTag = scope.primary.tag;
    const sql = scopedSql(getSql() as any);
    const demoMode = await sessionDemoEnabled();
    const { startDate, endDate, salesman, branch, productLine, priceGroup } = await parseInvoiceYearMonth(
      request,
      undefined,
      querySalesmanScope(scope),
      { sql: getSql() as any, companyTag: companyTag, demoMode: demoMode, scope: scope }
    );

    const result = await sql`
      SELECT
        TRIM(h.tenant_id::text) as tenant_tag,
        COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as salesman,
        STRING_AGG(DISTINCT NULLIF(TRIM(h.slsman), ''), ',' ORDER BY NULLIF(TRIM(h.slsman), '')) as slsman_codes,
        SUM(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric) as total,
        COUNT(*) as count,
        ROUND(
          SUM(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric) / COUNT(*),
          2
        ) as avg
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND ${nteScopeFrag("h", scope)}
        AND h.mdse_amt IS NOT NULL AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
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
      ORDER BY total DESC NULLS LAST
      LIMIT 20
    `;
    const shaped = shapeInvoiceSalesRows(result);
    const rows = [];
    for (let i = 0; i < shaped.length; i++) {
      const tag = result[i] && result[i].tenant_tag != null ? String(result[i].tenant_tag) : "";
      rows.push(attachTenantFields(scope, tag, shaped[i]));
    }
    const scales = await loadWhatIfScales(request);
    return demoJson(scales ? restateSalesRows(rows, scales.window) : rows);
  } catch (error: any) {
    return internalErrorResponse(error, "sales");
  }
}
