import { NextResponse } from "next/server";
import { getSql, parseYearMonth } from "../../lib/db";
import { requireApiTenant } from "../../lib/auth/sessionTenant";
import { demoJson } from "../../lib/demo/session";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const sql = getSql();
    const { startDate, endDate, salesman, branch, productLine, priceGroup } = parseYearMonth(request);

    const result = await sql`
      SELECT
        COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as salesman,
        SUM(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric) as total,
        COUNT(*) as count,
        ROUND(
          SUM(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric) / COUNT(*),
          2
        ) as avg
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND h.mdse_amt IS NOT NULL AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
            AND (${companyTag}::text IS NULL OR TRIM(ddim.tenant_id::text) = ${companyTag})
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        ))
      GROUP BY h.slmn_name_full, h.slsman
      ORDER BY total DESC NULLS LAST
      LIMIT 20
    `;
    const rows = [];
    for (let i = 0; i < result.length; i++) {
      const row = result[i] as { salesman?: unknown; total?: unknown; count?: unknown; avg?: unknown };
      const salesman = String(row.salesman || "Unknown");
      rows.push({
        salesman: salesman,
        name: salesman,
        total: row.total,
        count: row.count,
        avg: row.avg,
      });
    }
    return demoJson(rows);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
