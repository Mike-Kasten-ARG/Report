import { NextResponse } from "next/server";
import { requireApiSessionTenant } from "../../../lib/auth/sessionTenant";
import { deleteSavedView, getSavedView, updateSavedView } from "../../../lib/savedViews";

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
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to load saved view" }, { status: 500 });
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
    const msg = e && e.message ? String(e.message) : "Failed to update saved view";
    if (/required/i.test(msg)) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return NextResponse.json({ error: msg }, { status: 500 });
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
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to delete saved view" }, { status: 500 });
  }
}
