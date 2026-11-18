import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../lib/audit";
import { askSavedTenantIds, requireAskSavedSession } from "../../../lib/askSaved/session";
import { ASK_SCHEDULE_LIST_MAX, createAskSchedule, lastOwnerEmail, listAskSchedules } from "../../../lib/askSchedules";
import { ASK_SCHEDULE_SETUP_PUBLIC } from "../../../lib/askSchedules/store";
import { curatedRouteErrorResponse, isTodoOrPermissionSetup } from "../../../lib/http/curatedRouteError";

const ASK_SCHEDULE_CLIENT_400 = new Set([
  "Select a tenant",
  "Sign in is required to schedule Ask Mike prompts",
  "Pick a saved prompt",
  "Saved prompt not found",
  "Add at least one recipient",
  "Your email is required",
  "Schedule list is full (" + ASK_SCHEDULE_LIST_MAX + "). Delete one before adding another.",
  "Could not save schedule",
]);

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
    return curatedRouteErrorResponse(e, "ask/schedules", {
      client400: ASK_SCHEDULE_CLIENT_400,
      isSetup: isTodoOrPermissionSetup,
      setupCopy: ASK_SCHEDULE_SETUP_PUBLIC,
    });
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
    return curatedRouteErrorResponse(e, "ask/schedules", {
      client400: ASK_SCHEDULE_CLIENT_400,
      isSetup: isTodoOrPermissionSetup,
      setupCopy: ASK_SCHEDULE_SETUP_PUBLIC,
    });
  }
}
