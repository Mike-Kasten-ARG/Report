import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../../lib/audit";
import { askSavedTenantIds, requireAskSavedSession } from "../../../../lib/askSaved/session";
import { deleteSavedPrompt, getSavedPrompt, updateSavedPrompt } from "../../../../lib/askSaved";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireAskSavedSession(request);
    if (!scoped.ok) return scoped.response;
    const saved = await getSavedPrompt(
      askSavedTenantIds(scoped.scope, scoped.tenant.tenantId),
      scoped.tenant.userId,
      ctx.params.id
    );
    if (!saved) return NextResponse.json({ error: "Saved prompt not found" }, { status: 404 });
    return NextResponse.json({ prompt: saved });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to load saved prompt" }, { status: 500 });
  }
}

export async function PATCH(request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireAskSavedSession(request);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const saved = await updateSavedPrompt({
      tenantId: askSavedTenantIds(scoped.scope, scoped.tenant.tenantId),
      userId: scoped.tenant.userId,
      id: ctx.params.id,
      name: body && Object.prototype.hasOwnProperty.call(body, "name") ? body.name : undefined,
      prompt: body && Object.prototype.hasOwnProperty.call(body, "prompt") ? body.prompt : undefined,
      mode: body && Object.prototype.hasOwnProperty.call(body, "mode") ? body.mode : undefined,
      pinned: body && Object.prototype.hasOwnProperty.call(body, "pinned") ? body.pinned : undefined,
      lastUsed: body && body.lastUsed === true,
    });
    if (!saved) return NextResponse.json({ error: "Saved prompt not found" }, { status: 404 });
    if (body && body.lastUsed === true && Object.keys(body).length === 1) {
      return NextResponse.json({ prompt: saved });
    }
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.ASK_SAVED_UPDATE,
      entityType: "ask_saved_prompt",
      entityId: saved.id,
      summary: "Updated Ask Mike prompt " + saved.name,
      after: { id: saved.id, name: saved.name, mode: saved.mode, pinned: saved.pinned },
    });
    return NextResponse.json({ prompt: saved });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to update saved prompt";
    if (/required/i.test(msg)) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireAskSavedSession(request);
    if (!scoped.ok) return scoped.response;
    const tenantIds = askSavedTenantIds(scoped.scope, scoped.tenant.tenantId);
    const existing = await getSavedPrompt(tenantIds, scoped.tenant.userId, ctx.params.id);
    const ok = await deleteSavedPrompt(tenantIds, scoped.tenant.userId, ctx.params.id);
    if (!ok) return NextResponse.json({ error: "Saved prompt not found" }, { status: 404 });
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.ASK_SAVED_DELETE,
      entityType: "ask_saved_prompt",
      entityId: ctx.params.id,
      summary: "Deleted Ask Mike prompt " + ((existing && existing.name) || ctx.params.id),
      before: existing ? { id: existing.id, name: existing.name, mode: existing.mode } : { id: ctx.params.id },
    });
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to delete saved prompt" }, { status: 500 });
  }
}
