import { NextResponse } from "next/server";
import { loadCycleTimes } from "../../../lib/opsLib";
import { parseOpsQuery } from "../../../lib/opsQuery";
import { requireApiTenantScope } from "../../../lib/tenant-scope";
import { attachTenantScope } from "../../../lib/tenantScopeQuery";
import { demoJson } from "../../../lib/demo/session";
import { resolveDemoOpsQuery } from "../../../lib/demo/resolveIdentityFilter";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const q = await resolveDemoOpsQuery(
      attachTenantScope(parseOpsQuery(request, scoped.tenant ? scoped.tenant.salesmanScope : undefined), scoped.scope)
    );
    return demoJson(await loadCycleTimes(q));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
