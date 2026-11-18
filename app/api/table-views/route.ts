import { NextResponse } from "next/server";
import { requireApiSessionTenant } from "../../lib/auth/sessionTenant";
import { listSavedViews, TABLE_VIEW_LIST_MAX, upsertSavedView } from "../../lib/savedViews";
import { SAVED_VIEWS_SETUP_PUBLIC } from "../../lib/savedViews/store";
import { curatedRouteErrorResponse, isTodoOrPermissionSetup } from "../../lib/http/curatedRouteError";

const TABLE_VIEW_CLIENT_400 = new Set([
  "Select a tenant",
  "viewId is required",
  "View name is required",
  "Sign in is required to save table views",
  "Saved views are full (" + TABLE_VIEW_LIST_MAX + "). Delete one before saving another.",
]);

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
    return curatedRouteErrorResponse(e, "table-views", {
      client400: TABLE_VIEW_CLIENT_400,
      isSetup: isTodoOrPermissionSetup,
      setupCopy: SAVED_VIEWS_SETUP_PUBLIC,
    });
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
    return curatedRouteErrorResponse(e, "table-views", {
      client400: TABLE_VIEW_CLIENT_400,
      isSetup: isTodoOrPermissionSetup,
      setupCopy: SAVED_VIEWS_SETUP_PUBLIC,
    });
  }
}
