import { NextResponse } from "next/server";
import { requireApiSessionTenant } from "../../../lib/auth/sessionTenant";
import { importSavedViews, TABLE_VIEW_LIST_MAX } from "../../../lib/savedViews";
import { SAVED_VIEWS_SETUP_PUBLIC } from "../../../lib/savedViews/store";
import { curatedRouteErrorResponse, isTodoOrPermissionSetup } from "../../../lib/http/curatedRouteError";

const TABLE_VIEW_CLIENT_400 = new Set([
  "Select a tenant",
  "viewId is required",
  "View name is required",
  "Sign in is required to save table views",
  "Saved views are full (" + TABLE_VIEW_LIST_MAX + "). Delete one before saving another.",
]);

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
    return curatedRouteErrorResponse(e, "table-views/import", {
      client400: TABLE_VIEW_CLIENT_400,
      isSetup: isTodoOrPermissionSetup,
      setupCopy: SAVED_VIEWS_SETUP_PUBLIC,
    });
  }
}
