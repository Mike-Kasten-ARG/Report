import { NextResponse } from "next/server";
import { requireApiSessionTab } from "../../../lib/auth/sessionTenant";
import { parseSavedViewWrite, savedViewToContract } from "../../../lib/dashboardBuilder/contract";
import { MIKES_BUILDER_TAB_ID } from "../../../lib/nav/tabs";
import { listSavedViewsForOwner, TABLE_VIEW_LIST_MAX, upsertSavedView } from "../../../lib/savedViews";
import { SAVED_VIEWS_SETUP_PUBLIC } from "../../../lib/savedViews/store";
import { curatedRouteErrorResponse, isTodoOrPermissionSetup } from "../../../lib/http/curatedRouteError";

const SAVED_VIEW_CLIENT_400 = new Set([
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
    const scoped = await requireApiSessionTab(MIKES_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const url = new URL(request.url);
    const viewId = url.searchParams.get("dashboardId") || url.searchParams.get("viewId") || url.searchParams.get("view_id");
    const views = await listSavedViewsForOwner(scoped.tenant.tenantId, scoped.tenant.userId, viewId);
    return NextResponse.json({
      views: views.map(savedViewToContract),
    });
  } catch (e: any) {
    return curatedRouteErrorResponse(e, "dashboard-builder/saved-views", {
      client400: SAVED_VIEW_CLIENT_400,
      isSetup: isTodoOrPermissionSetup,
      setupCopy: SAVED_VIEWS_SETUP_PUBLIC,
    });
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
    return curatedRouteErrorResponse(e, "dashboard-builder/saved-views", {
      client400: SAVED_VIEW_CLIENT_400,
      isSetup: isTodoOrPermissionSetup,
      setupCopy: SAVED_VIEWS_SETUP_PUBLIC,
    });
  }
}
