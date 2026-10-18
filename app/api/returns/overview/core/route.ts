import { NextResponse } from "next/server";
import { requireApiTenantScope } from "../../../../lib/tenant-scope";
import { attachTenantScope } from "../../../../lib/tenantScopeQuery";
import { loadReturnsOverviewCore } from "../../../../lib/returnsOverviewCore";
import { parseReturnsQuery } from "../../../../lib/returnsQuery";
import { demoJson } from "../../../../lib/demo/session";
import { resolveDemoReturnsQuery } from "../../../../lib/demo/resolveIdentityFilter";

export const dynamic = "force-dynamic";
export const maxDuration = 15;
export const runtime = "nodejs";

/**
 * Isolated first-paint lambda for Returns Overview.
 * Do not import returnsLib from this file — Next traces lines / customers / products into the bundle.
 */
export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const q = await resolveDemoReturnsQuery(
      attachTenantScope(parseReturnsQuery(request, scoped.tenant ? scoped.tenant.salesmanScope : undefined), scoped.scope)
    );
    return demoJson(await loadReturnsOverviewCore(q), { headers: { "Cache-Control": "private, no-store" } });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
