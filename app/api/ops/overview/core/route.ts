import { NextResponse } from "next/server";
import { requireApiTenantScope } from "../../../../lib/tenant-scope";
import { attachTenantScope } from "../../../../lib/tenantScopeQuery";
import { loadOverviewCore } from "../../../../lib/opsOverviewCore";
import { parseOpsQuery } from "../../../../lib/opsQuery";
import { demoJson } from "../../../../lib/demo/session";
import { resolveDemoOpsQuery } from "../../../../lib/demo/resolveIdentityFilter";

export const dynamic = "force-dynamic";
export const maxDuration = 15;
export const runtime = "nodejs";

/**
 * Isolated first-paint lambda for Fill & Rates. Do not import opsLib from this
 * file — Next traces backorders / writers / cycle-times into the bundle.
 */
export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const q = await resolveDemoOpsQuery(
      attachTenantScope(parseOpsQuery(request, scoped.tenant ? scoped.tenant.salesmanScope : undefined), scoped.scope)
    );
    return demoJson(await loadOverviewCore(q));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
