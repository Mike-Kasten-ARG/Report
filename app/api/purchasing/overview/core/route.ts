import { NextResponse } from "next/server";
import { loadPurchasingOverview } from "../../../../lib/purchasingLib";
import { parsePurchasingQuery } from "../../../../lib/purchasingQuery";
import { requireApiTenantScope } from "../../../../lib/tenant-scope";
import { attachTenantScope } from "../../../../lib/tenantScopeQuery";
import { demoJson } from "../../../../lib/demo/session";
import { resolveDemoPurchasingQuery } from "../../../../lib/purchasingDemoQuery";

export const dynamic = "force-dynamic";
export const maxDuration = 15;
export const runtime = "nodejs";

/** Isolated first-paint lambda: open/YTD/overdue KPIs only. */
export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const q = await resolveDemoPurchasingQuery(
      attachTenantScope(parsePurchasingQuery(request), scoped.scope)
    );
    return demoJson(await loadPurchasingOverview(q, { coreOnly: true }));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
