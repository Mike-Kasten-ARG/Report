import { NextResponse } from "next/server";
import { loadCoaAlignment } from "../../../lib/glCoaAlign";
import { requireGlRead, withGlAlign } from "../../../lib/glScope";
import {
  loadFinancialReportingPackage,
  parseFinancialReportScope,
  parseReportingPeriodQuery,
} from "../../../lib/financial-reporting";
import { internalErrorResponse } from "../../../lib/http/internalError";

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
    const scoped = await requireGlRead(request);
    if (!scoped.ok) return scoped.response;
    const search = new URL(request.url).searchParams;
    const query = parseReportingPeriodQuery(search);
    const pack = await loadFinancialReportingPackage({
      load: scoped.load,
      tenantId: scoped.load.primaryId,
      query: query,
      scope: parseFinancialReportScope(search),
    });
    const aligned = await loadCoaAlignment(scoped.scope, query.fiscalYear);
    return NextResponse.json(withGlAlign(pack, aligned.aligned));
  } catch (err: any) {
    return internalErrorResponse(err, "gl/financial-reporting");
  }
}
