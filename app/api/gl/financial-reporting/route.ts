import { NextResponse } from "next/server";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import {
  loadFinancialReportingPackage,
  parseFinancialReportScope,
  parseReportingPeriodQuery,
} from "../../../lib/financial-reporting";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

/**
 * Period foundation for the financial reporting package.
 * GET /api/gl/financial-reporting?year=&month=&cal=&periodKey=
 * year/month are fiscal (same as GL Dash sidebar). cal is YYYY-MM calendar close.
 */
export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const search = new URL(request.url).searchParams;
    const query = parseReportingPeriodQuery(search);
    const pack = await loadFinancialReportingPackage({
      companyTag: scoped.companyTag,
      tenantId: scoped.tenant && scoped.tenant.tenantId,
      query: query,
      scope: parseFinancialReportScope(search),
    });
    return NextResponse.json(pack);
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to load financial reporting period" }, { status: 500 });
  }
}
