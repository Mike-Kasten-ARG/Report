import { NextResponse } from "next/server";
import { loadOverview } from "../../../lib/opsLib";
import { loadOverviewCore } from "../../../lib/opsOverviewCore";
import { opsOverviewLoadMode } from "../../../lib/opsOverviewMode";
import { loadOverviewSlices } from "../../../lib/opsOverviewSlices";
import { parseOpsQuery } from "../../../lib/opsQuery";
import { requireApiTenantScope } from "../../../lib/tenant-scope";
import { attachTenantScope } from "../../../lib/tenantScopeQuery";
import { demoJson } from "../../../lib/demo/session";
import { resolveDemoOpsQuery } from "../../../lib/demo/resolveIdentityFilter";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const q = await resolveDemoOpsQuery(
      attachTenantScope(parseOpsQuery(request, scoped.tenant ? scoped.tenant.salesmanScope : undefined), scoped.scope)
    );
    const mode = opsOverviewLoadMode(new URL(request.url).searchParams);
    if (mode === "core") return demoJson(await loadOverviewCore(q));
    if (mode === "slices") return demoJson(await loadOverviewSlices(q));
    return demoJson(await loadOverview(q));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
