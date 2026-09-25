import { NextResponse } from "next/server";
import { loadOverview } from "../../../lib/opsLib";
import { loadOverviewCore } from "../../../lib/opsOverviewCore";
import { opsOverviewLoadMode } from "../../../lib/opsOverviewMode";
import { loadOverviewSlices } from "../../../lib/opsOverviewSlices";
import { parseOpsQuery } from "../../../lib/opsQuery";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const q = Object.assign({}, parseOpsQuery(request, scoped.salesmanScope), { companyTag: companyTag });
    const mode = opsOverviewLoadMode(new URL(request.url).searchParams);
    if (mode === "core") return NextResponse.json(await loadOverviewCore(q));
    if (mode === "slices") return NextResponse.json(await loadOverviewSlices(q));
    return NextResponse.json(await loadOverview(q));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
