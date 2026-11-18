import { NextResponse } from "next/server";
import { requireApiSessionTenant } from "../../lib/auth/sessionTenant";
import { listSavedViews, upsertSavedView } from "../../lib/savedViews";
import { internalErrorResponse } from "../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiSessionTenant();
    if (!scoped.ok) return scoped.response;
    const url = new URL(request.url);
    const viewId = url.searchParams.get("viewId") || url.searchParams.get("view_id");
    if (!viewId) return NextResponse.json({ error: "viewId is required" }, { status: 400 });
    const views = await listSavedViews(scoped.tenant.tenantId, scoped.tenant.userId, viewId);
    return NextResponse.json({ views: views });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to list saved views";
    if (msg === "Select a tenant" || /viewId/i.test(msg)) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return internalErrorResponse(e, "table-views");
  }
}

export async function POST(request: Request) {
  try {
    const scoped = await requireApiSessionTenant();
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const saved = await upsertSavedView({
      tenantId: scoped.tenant.tenantId,
      userId: scoped.tenant.userId,
      viewId: body && (body.viewId || body.view_id),
      view: body,
    });
    return NextResponse.json({ view: saved });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to save view";
    if (msg === "Select a tenant" || /required|full/i.test(msg)) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return internalErrorResponse(e, "table-views");
  }
}
