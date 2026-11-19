import { NextResponse } from "next/server";
import { requireApiSessionTenant } from "../../../lib/auth/sessionTenant";
import { deleteSavedView, getSavedView, updateSavedView } from "../../../lib/savedViews";
import { SAVED_VIEWS_SETUP_PUBLIC } from "../../../lib/savedViews/store";
import { curatedRouteErrorResponse, isTodoOrPermissionSetup } from "../../../lib/http/curatedRouteError";

const TABLE_VIEW_CLIENT_400 = new Set(["Select a tenant", "viewId is required", "View name is required"]);
const TABLE_VIEW_CLIENT_404 = new Set(["Saved view not found"]);

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireApiSessionTenant();
    if (!scoped.ok) return scoped.response;
    const saved = await getSavedView(scoped.tenant.tenantId, scoped.tenant.userId, ctx.params.id);
    if (!saved) return NextResponse.json({ error: "Saved view not found" }, { status: 404 });
    return NextResponse.json({ view: saved });
  } catch (e: any) {
    return curatedRouteErrorResponse(e, "table-views/id", {
      client400: TABLE_VIEW_CLIENT_400,
      client404: TABLE_VIEW_CLIENT_404,
      isSetup: isTodoOrPermissionSetup,
      setupCopy: SAVED_VIEWS_SETUP_PUBLIC,
    });
  }
}

export async function PATCH(request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireApiSessionTenant();
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const saved = await updateSavedView({
      tenantId: scoped.tenant.tenantId,
      userId: scoped.tenant.userId,
      id: ctx.params.id,
      name: body && Object.prototype.hasOwnProperty.call(body, "name") ? body.name : undefined,
      hiddenKeys: body && Object.prototype.hasOwnProperty.call(body, "hiddenKeys") ? body.hiddenKeys : undefined,
      sortKey: body && Object.prototype.hasOwnProperty.call(body, "sortKey") ? body.sortKey : undefined,
      sortDir: body && Object.prototype.hasOwnProperty.call(body, "sortDir") ? body.sortDir : undefined,
      pageSize: body && Object.prototype.hasOwnProperty.call(body, "pageSize") ? body.pageSize : undefined,
      q: body && Object.prototype.hasOwnProperty.call(body, "q") ? body.q : undefined,
    });
    if (!saved) return NextResponse.json({ error: "Saved view not found" }, { status: 404 });
    return NextResponse.json({ view: saved });
  } catch (e: any) {
    return curatedRouteErrorResponse(e, "table-views/id", {
      client400: TABLE_VIEW_CLIENT_400,
      client404: TABLE_VIEW_CLIENT_404,
      isSetup: isTodoOrPermissionSetup,
      setupCopy: SAVED_VIEWS_SETUP_PUBLIC,
    });
  }
}

export async function DELETE(_request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireApiSessionTenant();
    if (!scoped.ok) return scoped.response;
    const ok = await deleteSavedView(scoped.tenant.tenantId, scoped.tenant.userId, ctx.params.id);
    if (!ok) return NextResponse.json({ error: "Saved view not found" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return curatedRouteErrorResponse(e, "table-views/id", {
      client400: TABLE_VIEW_CLIENT_400,
      client404: TABLE_VIEW_CLIENT_404,
      isSetup: isTodoOrPermissionSetup,
      setupCopy: SAVED_VIEWS_SETUP_PUBLIC,
    });
  }
}
