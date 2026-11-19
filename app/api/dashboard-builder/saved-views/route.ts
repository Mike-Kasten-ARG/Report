import { NextResponse } from "next/server";
import { requireApiSessionTab } from "../../../lib/auth/sessionTenant";
import { parseSavedViewWrite, savedViewToContract } from "../../../lib/dashboardBuilder/contract";
import { MIKES_BUILDER_TAB_ID } from "../../../lib/nav/tabs";
import { listSavedViewsForOwner, upsertSavedView } from "../../../lib/savedViews";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiSessionTab(MIKES_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const url = new URL(request.url);
    const viewId = url.searchParams.get("dashboardId") || url.searchParams.get("viewId") || url.searchParams.get("view_id");
    const views = await listSavedViewsForOwner(scoped.tenant.tenantId, scoped.tenant.userId, viewId);
    return NextResponse.json({
      views: views.map(savedViewToContract),
    });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to list saved views";
    if (msg === "Select a tenant" || /viewId/i.test(msg)) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return internalErrorResponse(e, "dashboard-builder/saved-views");
  }
}

export async function POST(request: Request) {
  try {
    const scoped = await requireApiSessionTab(MIKES_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const parsed = parseSavedViewWrite(body);
    const saved = await upsertSavedView({
      tenantId: scoped.tenant.tenantId,
      userId: scoped.tenant.userId,
      viewId: parsed.viewId,
      view: parsed.view,
    });
    return NextResponse.json({ view: savedViewToContract(saved) });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to save view";
    if (msg === "Select a tenant" || /required|full/i.test(msg)) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return internalErrorResponse(e, "dashboard-builder/saved-views");
  }
}
