import { NextResponse } from "next/server";
import { requireApiTenant, requireMasterSession } from "../../../lib/auth/sessionTenant";
import { loadAgingSummary } from "../../../lib/collections/loadAging";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const master = await requireMasterSession();
    if (!master.ok) return master.response;
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const data = await loadAgingSummary(scoped.companyTag);
    return NextResponse.json(data);
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Failed to load aging summary" }, { status: 500 });
  }
}
