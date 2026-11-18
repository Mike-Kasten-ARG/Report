import { NextResponse } from "next/server";
import { requireApiTenant } from "../../../../lib/auth/sessionTenant";
import { loadReturnsOverviewCore } from "../../../../lib/returnsOverviewCore";
import { returnsOverviewErrorJson, logReturnsOverviewError } from "../../../../lib/returnsOverviewMode";
import { parseReturnsQuery } from "../../../../lib/returnsQuery";
import { demoJson } from "../../../../lib/demo/session";
import { resolveDemoReturnsQuery } from "../../../../lib/demo/resolveIdentityFilter";
import { loadWhatIfScales } from "../../../../lib/whatIf/loadScales";
import { restateReturnsOverview } from "../../../../lib/whatIf/restate";

export const dynamic = "force-dynamic";
export const maxDuration = 15;
export const runtime = "nodejs";

/**
 * Isolated first-paint lambda for Returns Overview.
 * Do not import returnsLib from this file — Next traces lines / customers / products into the bundle.
 */
export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const q = await resolveDemoReturnsQuery(
      Object.assign({}, parseReturnsQuery(request, scoped.salesmanScope), { companyTag: scoped.companyTag })
    );
    const [scales, data] = await Promise.all([loadWhatIfScales(request), loadReturnsOverviewCore(q)]);
    return demoJson(scales ? restateReturnsOverview(data, scales) : data, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e: unknown) {
    logReturnsOverviewError(e);
    return NextResponse.json(returnsOverviewErrorJson(), { status: 500 });
  }
}
