import { NextResponse } from "next/server";
import { loadDrilldown } from "../../lib/loadDrilldown";
import { requireApiTenant } from "../../lib/auth/sessionTenant";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const data = await loadDrilldown(request);
    return NextResponse.json(data);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
