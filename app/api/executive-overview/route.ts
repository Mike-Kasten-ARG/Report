import { NextResponse } from "next/server";
import { requireApiTenant } from "../../lib/auth/sessionTenant";
import { executiveOverviewLoadMode, loadExecutiveOverview } from "../../lib/executiveOverview";
import { ensureNteReadIndexes } from "../../lib/nteReadIndexes";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const url = new URL(request.url);
    const mode = executiveOverviewLoadMode(url.searchParams);
    const skipNarrative = url.searchParams.get("skipNarrative") === "1";
    ensureNteReadIndexes();
    const payload = await loadExecutiveOverview({
      request: request,
      companyTag: scoped.companyTag,
      allowedTabs: scoped.tenant ? scoped.tenant.allowedTabs : null,
      isMaster: scoped.tenant ? scoped.tenant.isMaster : true,
      mode: mode,
      skipNarrative: skipNarrative,
    });
    return NextResponse.json(payload);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
