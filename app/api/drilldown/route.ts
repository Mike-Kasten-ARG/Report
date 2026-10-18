import { NextResponse } from "next/server";
import { loadDrilldown } from "../../lib/loadDrilldown";
import { requireApiTenantScope } from "../../lib/tenant-scope";
import { demoJson } from "../../lib/demo/session";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const data = await loadDrilldown(request, {
      scope: scoped.scope,
      salesmanScope: scoped.salesmanScope,
    });
    return demoJson(data);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
