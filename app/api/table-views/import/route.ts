import { NextResponse } from "next/server";
import { requireApiSessionTenant } from "../../../lib/auth/sessionTenant";
import { importSavedViews } from "../../../lib/savedViews";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const scoped = await requireApiSessionTenant();
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const views = await importSavedViews({
      tenantId: scoped.tenant.tenantId,
      userId: scoped.tenant.userId,
      viewId: body && (body.viewId || body.view_id),
      views: body && body.views,
    });
    return NextResponse.json({ imported: views.length, views: views });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to import saved views";
    if (msg === "Select a tenant" || /required|viewId/i.test(msg)) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return internalErrorResponse(e, "table-views/import");
  }
}
