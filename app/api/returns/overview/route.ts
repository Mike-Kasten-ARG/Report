// @ts-nocheck
import { NextResponse } from "next/server";
import { loadReturnsOverview } from "../../../lib/returnsLib";
import { logReturnsOverviewError, returnsOverviewErrorJson } from "../../../lib/returnsOverviewMode";
import { parseReturnsQuery } from "../../../lib/returnsQuery";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import { demoJson } from "../../../lib/demo/session";
import { resolveDemoReturnsQuery } from "../../../lib/demo/resolveIdentityFilter";
import { loadWhatIfScales } from "../../../lib/whatIf/loadScales";
import { restateReturnsOverview } from "../../../lib/whatIf/restate";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const q = await resolveDemoReturnsQuery(
      Object.assign({}, parseReturnsQuery(request, scoped.salesmanScope), { companyTag: companyTag })
    );
    const [scales, data] = await Promise.all([loadWhatIfScales(request), loadReturnsOverview(q)]);
    return demoJson(scales ? restateReturnsOverview(data, scales) : data, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e: unknown) {
    logReturnsOverviewError(e);
    return NextResponse.json(returnsOverviewErrorJson(), { status: 500 });
  }
}
