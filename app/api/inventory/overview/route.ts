import { NextResponse } from "next/server";
import { buildOverview, loadInventoryBundle } from "../../../lib/inventoryLib";
import { parseInventoryQuery } from "../../../lib/inventoryQuery";
import { requireApiTenantScope } from "../../../lib/tenant-scope";
import { attachTenantScope } from "../../../lib/tenantScopeQuery";
import { resolveDemoInventoryQuery } from "../../../lib/demo/resolveIdentityFilter";
import { demoJson } from "../../../lib/demo/session";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const q = await resolveDemoInventoryQuery(attachTenantScope(parseInventoryQuery(request), scoped.scope));
    const bundle = await loadInventoryBundle(scoped.scope);
    return demoJson(buildOverview(bundle, q));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
