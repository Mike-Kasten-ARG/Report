import { NextResponse } from "next/server";
import { loadDrilldown } from "../../lib/loadDrilldown";
import { requireApiTenant } from "../../lib/auth/sessionTenant";
import { demoJson } from "../../lib/demo/session";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const data = await loadDrilldown(request, { salesmanScope: scoped.salesmanScope });
    return demoJson(data);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
