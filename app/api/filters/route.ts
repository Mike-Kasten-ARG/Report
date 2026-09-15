import { NextResponse } from "next/server";
import { getSql, parseYearMonth } from "../../lib/db";
import { requireApiTenant } from "../../lib/auth/sessionTenant";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const sql = getSql();
    const { startDate, endDate } = parseYearMonth(request);

    const [salesmen, branches] = await Promise.all([
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as salesman
        FROM public.nte_invoice_h h
        WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        ORDER BY salesman
      `,
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') as branch
        FROM public.nte_invoice_h h
        WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        ORDER BY branch
      `,
    ]);

    return NextResponse.json({
      salesmen: salesmen.map((r: any) => String(r.salesman || "")).filter(Boolean),
      branches: branches.map((r: any) => String(r.branch || "")).filter(Boolean),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
