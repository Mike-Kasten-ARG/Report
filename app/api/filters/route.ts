import { NextResponse } from "next/server";
import { getSql, parseYearMonth } from "../../lib/db";
import { querySalesmanScope, requireApiTenantScope, salesmanUiFromTenantScope, buildSalesmanFilterOptions } from "../../lib/tenant-scope";
import { nteScopeFrag, nteTenantFrag, scopedSql } from "../../lib/scope-sql";
import { filterSalesmanOptions } from "../../lib/auth/salesmanFilter";
import { demoJson } from "../../lib/demo/session";

export const dynamic = "force-dynamic";

function labels(rows: any[], key: string) {
  const out: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const label = String(rows[i][key] || "").trim();
    if (label) out.push(label);
  }
  return out;
}

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const scope = scoped.scope;
    const sql = scopedSql(getSql() as any);
    const salesmanScope = querySalesmanScope(scope, scoped.tenant ? scoped.tenant.salesmanScope : undefined);
    const { startDate, endDate } = parseYearMonth(request, undefined, salesmanScope);

    const [salesmen, branches, productLines, priceGroups] = await Promise.all([
      sql`
        SELECT DISTINCT
          TRIM(h.tenant_id::text) as tenant_tag,
          NULLIF(TRIM(h.slsman), '') as value,
          COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as label
        FROM public.nte_invoice_h h
        WHERE 1=1
        AND NULLIF(TRIM(h.slsman), '') IS NOT NULL
        AND ${nteScopeFrag("h", scope)}
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        ORDER BY 1, 2
      `,
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') as branch
        FROM public.nte_invoice_h h
        WHERE 1=1
        AND ${nteTenantFrag("h", scope)}
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        ORDER BY branch
      `,
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown') as label
        FROM public.nte_invoice_d d
        WHERE 1=1
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND ${nteTenantFrag("d", scope)}
        ORDER BY label
        LIMIT 400
      `,
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown') as label
        FROM public.nte_invoice_d d
        WHERE 1=1
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND ${nteTenantFrag("d", scope)}
        ORDER BY label
        LIMIT 400
      `,
    ]);

    let salesmanOptions = buildSalesmanFilterOptions(scope, Array.isArray(salesmen) ? salesmen : []);
    if (scope.mode === "single") {
      salesmanOptions = filterSalesmanOptions(salesmanOptions, salesmanScope);
    }
    const ui = salesmanUiFromTenantScope(scope);

    return demoJson({
      salesmen: salesmanOptions.map(function (opt) {
        return opt.value;
      }),
      salesmanOptions: salesmanOptions,
      salesmanUserType: ui.salesmanUserType,
      salesmanReadOnly: ui.salesmanReadOnly,
      salesmanAssignedCodes: ui.salesmanAssignedCodes,
      branches: labels(branches, "branch"),
      productLines: labels(productLines, "label"),
      priceGroups: labels(priceGroups, "label"),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
