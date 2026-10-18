import { NextResponse } from "next/server";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import { demoJson } from "../../../lib/demo/session";
import { loadExecutiveOverviewCore } from "../../../lib/executiveOverviewCore";

export const dynamic = "force-dynamic";
export const maxDuration = 15;
export const runtime = "nodejs";

/**
 * Isolated first-paint lambda. Do not import inventory / purchasing / predictive
 * modules from this file — Next traces those into the serverless bundle.
 */
export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const payload = await loadExecutiveOverviewCore({
      request: request,
      companyTag: scoped.companyTag,
      salesmanScope: scoped.salesmanScope,
    });
    return demoJson(payload);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
