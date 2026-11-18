import { NextResponse } from "next/server";
import { getSql } from "../../lib/db";
import { requireApiTenant } from "../../lib/auth/sessionTenant";
import { internalErrorResponse } from "../../lib/http/internalError";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const sql = getSql();
    const rows = await sql`
      SELECT table_name, column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name IN ('nte_invoice_h', 'nte_invoice_d')
      ORDER BY table_name, ordinal_position
    `;
    return NextResponse.json(rows);
  } catch (e: any) {
    return internalErrorResponse(e, "schema");
  }
}
