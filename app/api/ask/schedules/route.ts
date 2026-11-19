import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../lib/audit";
import { askSavedTenantIds, requireAskSavedSession } from "../../../lib/askSaved/session";
import { createAskSchedule, lastOwnerEmail, listAskSchedules } from "../../../lib/askSchedules";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireAskSavedSession(request);
    if (!scoped.ok) return scoped.response;
    const tenantIds = askSavedTenantIds(scoped.scope, scoped.tenant.tenantId);
    const [schedules, defaultEmail] = await Promise.all([
      listAskSchedules(tenantIds, scoped.tenant.userId),
      lastOwnerEmail(tenantIds, scoped.tenant.userId),
    ]);
    return NextResponse.json({ schedules: schedules, defaultEmail: defaultEmail });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to list Ask Mike schedules";
    if (msg === "Select a tenant") {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return internalErrorResponse(e, "ask/schedules");
  }
}

export async function POST(request: Request) {
  try {
    const scoped = await requireAskSavedSession(request);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const saved = await createAskSchedule({
      tenantId: askSavedTenantIds(scoped.scope, scoped.tenant.tenantId),
      userId: scoped.tenant.userId,
      savedPromptId: body && body.savedPromptId,
      cadence: body && body.cadence,
      sendTime: body && body.sendTime,
      ownerEmail: body && body.ownerEmail,
      extraRecipients: body && body.extraRecipients,
      enabled: body && body.enabled,
    });
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.ASK_SCHEDULE_CREATE,
      entityType: "ask_schedule",
      entityId: saved.id,
      summary: "Scheduled Ask Mike prompt " + saved.promptName,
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
    const msg = e && e.message ? String(e.message) : "Failed to save schedule";
    if (
      msg === "Select a tenant" ||
      /required/i.test(msg) ||
      /full/i.test(msg) ||
      /not found/i.test(msg) ||
      /pick a saved/i.test(msg) ||
      /recipient/i.test(msg)
    ) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return internalErrorResponse(e, "ask/schedules");
  }
}
