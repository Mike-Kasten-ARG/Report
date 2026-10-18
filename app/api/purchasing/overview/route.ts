// @ts-nocheck
import { NextResponse } from "next/server";
import { loadPurchasingOverview } from "../../../lib/purchasingLib";
import { parsePurchasingQuery } from "../../../lib/purchasingQuery";
import { requireApiTenantScope } from "../../../lib/tenant-scope";
import { attachTenantScope } from "../../../lib/tenantScopeQuery";
import { demoJson } from "../../../lib/demo/session";
import { resolveDemoPurchasingQuery } from "../../../lib/purchasingDemoQuery";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const q = await resolveDemoPurchasingQuery(
      attachTenantScope(parsePurchasingQuery(request), scoped.scope)
    );
    return demoJson(await loadPurchasingOverview(q));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
