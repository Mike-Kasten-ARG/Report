import { NextResponse } from "next/server";
import { requireApiSessionTab } from "../../../../lib/auth/sessionTenant";
import { savedViewToContract } from "../../../../lib/dashboardBuilder/contract";
import { MIKES_BUILDER_TAB_ID } from "../../../../lib/nav/tabs";
import { deleteSavedView, updateSavedView } from "../../../../lib/savedViews";
import { SAVED_VIEWS_SETUP_PUBLIC } from "../../../../lib/savedViews/store";
import { curatedRouteErrorResponse, isTodoOrPermissionSetup } from "../../../../lib/http/curatedRouteError";

const SAVED_VIEW_CLIENT_400 = new Set(["Select a tenant", "viewId is required", "View name is required"]);
const SAVED_VIEW_CLIENT_404 = new Set(["Saved view not found"]);

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function patchFields(body: unknown) {
  const rec = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const config = rec.config && typeof rec.config === "object" && !Array.isArray(rec.config) ? (rec.config as Record<string, unknown>) : {};
  return {
    name: rec.name != null ? rec.name : config.name,
    hiddenKeys: rec.hiddenKeys != null ? rec.hiddenKeys : config.hiddenKeys,
    sortKey: rec.sortKey !== undefined ? rec.sortKey : config.sortKey,
    sortDir: rec.sortDir != null ? rec.sortDir : config.sortDir,
    pageSize: rec.pageSize != null ? rec.pageSize : config.pageSize,
    q: rec.q != null ? rec.q : config.q,
  };
}

export async function PATCH(request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireApiSessionTab(MIKES_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const fields = patchFields(body);
    const saved = await updateSavedView({
      tenantId: scoped.tenant.tenantId,
      userId: scoped.tenant.userId,
      id: ctx.params.id,
      name: fields.name,
      hiddenKeys: fields.hiddenKeys,
      sortKey: fields.sortKey,
      sortDir: fields.sortDir,
      pageSize: fields.pageSize,
      q: fields.q,
    });
    if (!saved) return NextResponse.json({ error: "Saved view not found" }, { status: 404 });
    return NextResponse.json({ view: savedViewToContract(saved) });
  } catch (e: any) {
    return curatedRouteErrorResponse(e, "dashboard-builder/saved-views/id", {
      client400: SAVED_VIEW_CLIENT_400,
      client404: SAVED_VIEW_CLIENT_404,
      isSetup: isTodoOrPermissionSetup,
      setupCopy: SAVED_VIEWS_SETUP_PUBLIC,
    });
  }
}

export async function DELETE(_request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireApiSessionTab(MIKES_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const ok = await deleteSavedView(scoped.tenant.tenantId, scoped.tenant.userId, ctx.params.id);
    if (!ok) return NextResponse.json({ error: "Saved view not found" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return curatedRouteErrorResponse(e, "dashboard-builder/saved-views/id", {
      client400: SAVED_VIEW_CLIENT_400,
      client404: SAVED_VIEW_CLIENT_404,
      isSetup: isTodoOrPermissionSetup,
      setupCopy: SAVED_VIEWS_SETUP_PUBLIC,
    });
  }
}
