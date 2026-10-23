import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../../lib/audit";
import { askSavedTenantIds, requireAskSavedSession } from "../../../../lib/askSaved/session";
import { deleteAskSchedule, getAskSchedule, updateAskSchedule } from "../../../../lib/askSchedules";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireAskSavedSession(request);
    if (!scoped.ok) return scoped.response;
    const saved = await getAskSchedule(
      askSavedTenantIds(scoped.scope, scoped.tenant.tenantId),
      scoped.tenant.userId,
      ctx.params.id
    );
    if (!saved) return NextResponse.json({ error: "Schedule not found" }, { status: 404 });
    return NextResponse.json({ schedule: saved });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to load schedule" }, { status: 500 });
  }
}

export async function PATCH(request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireAskSavedSession(request);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const patch: {
      savedPromptId?: unknown;
      cadence?: unknown;
      sendTime?: unknown;
      ownerEmail?: unknown;
      extraRecipients?: unknown;
      enabled?: unknown;
    } = {};
    if (body && Object.prototype.hasOwnProperty.call(body, "savedPromptId")) patch.savedPromptId = body.savedPromptId;
    if (body && Object.prototype.hasOwnProperty.call(body, "cadence")) patch.cadence = body.cadence;
    if (body && Object.prototype.hasOwnProperty.call(body, "sendTime")) patch.sendTime = body.sendTime;
    if (body && Object.prototype.hasOwnProperty.call(body, "ownerEmail")) patch.ownerEmail = body.ownerEmail;
    if (body && Object.prototype.hasOwnProperty.call(body, "extraRecipients")) patch.extraRecipients = body.extraRecipients;
    if (body && Object.prototype.hasOwnProperty.call(body, "enabled")) patch.enabled = body.enabled;
    const saved = await updateAskSchedule({
      tenantId: askSavedTenantIds(scoped.scope, scoped.tenant.tenantId),
      userId: scoped.tenant.userId,
      id: ctx.params.id,
      savedPromptId: patch.savedPromptId,
      cadence: patch.cadence,
      sendTime: patch.sendTime,
      ownerEmail: patch.ownerEmail,
      extraRecipients: patch.extraRecipients,
      enabled: patch.enabled,
    });
    if (!saved) return NextResponse.json({ error: "Schedule not found" }, { status: 404 });
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.ASK_SCHEDULE_UPDATE,
      entityType: "ask_schedule",
      entityId: saved.id,
      summary: (saved.enabled ? "Updated Ask Mike schedule " : "Paused Ask Mike schedule ") + saved.promptName,
      after: {
        id: saved.id,
        savedPromptId: saved.savedPromptId,
        cadence: saved.cadence,
        sendTime: saved.sendTime,
        enabled: saved.enabled,
        recipients: saved.recipients,
      },
    });
    return NextResponse.json({ schedule: saved });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to update schedule";
    if (/required/i.test(msg) || /not found/i.test(msg) || /pick a saved/i.test(msg) || /recipient/i.test(msg)) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireAskSavedSession(request);
    if (!scoped.ok) return scoped.response;
    const existing = await deleteAskSchedule(
      askSavedTenantIds(scoped.scope, scoped.tenant.tenantId),
      scoped.tenant.userId,
      ctx.params.id
    );
    if (!existing) return NextResponse.json({ error: "Schedule not found" }, { status: 404 });
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.ASK_SCHEDULE_DELETE,
      entityType: "ask_schedule",
      entityId: ctx.params.id,
      summary: "Deleted Ask Mike schedule " + (existing.promptName || ctx.params.id),
      before: { id: existing.id, savedPromptId: existing.savedPromptId, cadence: existing.cadence },
    });
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to delete schedule" }, { status: 500 });
  }
}
