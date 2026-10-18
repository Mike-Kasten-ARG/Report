// @ts-nocheck
import { NextResponse } from "next/server";
import { loadReturnsOverview } from "../../../lib/returnsLib";
import { parseReturnsQuery } from "../../../lib/returnsQuery";
import { requireApiTenantScope } from "../../../lib/tenant-scope";
import { attachTenantScope } from "../../../lib/tenantScopeQuery";
import { demoJson } from "../../../lib/demo/session";
import { resolveDemoReturnsQuery } from "../../../lib/demo/resolveIdentityFilter";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const q = await resolveDemoReturnsQuery(
      attachTenantScope(parseReturnsQuery(request, scoped.tenant ? scoped.tenant.salesmanScope : undefined), scoped.scope)
    );
    return demoJson(await loadReturnsOverview(q), { headers: { "Cache-Control": "private, no-store" } });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
