import { NextResponse } from "next/server";
import { getSql, parseYearMonth } from "../../lib/db";
import { requireApiTenant } from "../../lib/auth/sessionTenant";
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
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const sql = getSql();
    const { startDate, endDate } = parseYearMonth(request, undefined, scoped.salesmanScope);

    const [salesmen, branches, productLines, priceGroups] = await Promise.all([
      sql`
        SELECT DISTINCT NULLIF(TRIM(h.slsman), '') as value,
          COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as label
        FROM public.nte_invoice_h h
        WHERE 1=1
        AND NULLIF(TRIM(h.slsman), '') IS NOT NULL
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        ORDER BY 1
      `,
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') as branch
        FROM public.nte_invoice_h h
        WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        ORDER BY branch
      `,
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown') as label
        FROM public.nte_invoice_d d
        WHERE 1=1
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        ORDER BY label
        LIMIT 400
      `,
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown') as label
        FROM public.nte_invoice_d d
        WHERE 1=1
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        ORDER BY label
        LIMIT 400
      `,
    ]);

    const salesmanOptions = filterSalesmanOptions(
      (Array.isArray(salesmen) ? salesmen : []).map(function (row: any) {
        return {
          value: String((row && row.value) || "").trim(),
          label: String((row && row.label) || (row && row.value) || "").trim(),
        };
      }).filter(function (opt: { value: string }) {
        return !!opt.value;
      }),
      scoped.salesmanScope
    );

    return demoJson({
      salesmen: salesmanOptions.map(function (opt: { value: string }) {
        return opt.value;
      }),
      salesmanOptions: salesmanOptions,
      branches: labels(branches, "branch"),
      productLines: labels(productLines, "label"),
      priceGroups: labels(priceGroups, "label"),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
