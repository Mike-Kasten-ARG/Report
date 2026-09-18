import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromMaster, writeAuditEvent } from "../../../lib/audit";
import { requireCrmActivityApi } from "../../../lib/crm/activityAuth";
import { createCrmActivity, crmActivityLastTouch, listCrmActivity } from "../../../lib/crm/activity";
import { lastTouchesFromNotes } from "../../../lib/crm/activityModel";
import { crmErrorText, crmRouteStatus } from "../../../lib/crm/schemaErrors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function clientError(msg: string) {
  return /required|entityType|entityId|too long|Select a tenant|follow-up|next step|go dark|convert this prospect/i.test(msg);
}

function setupStatus(msg: string) {
  if (crmRouteStatus(msg) === 503) return 503;
  return clientError(msg) ? 400 : 500;
}

/** Master-only CRM notes + last-touch. CRM_DATABASE_URL / public.crm_activities. */
export async function GET(request: Request) {
  try {
    const gated = await requireCrmActivityApi();
    if (!gated.ok) return gated.response;
    const { searchParams } = new URL(request.url);
    const filters = {
      tenantId: gated.tenantId,
      entityType: searchParams.get("entityType") || searchParams.get("entity_type"),
      entityId: searchParams.get("entityId") || searchParams.get("entity_id") || searchParams.get("id"),
      nteCustomerId: searchParams.get("nteCustomerId") || searchParams.get("nte_customer_id"),
      limit: searchParams.get("limit") ? Number(searchParams.get("limit")) : 100,
    };
    const notes = await listCrmActivity(filters);
    const lastTouchAt = await crmActivityLastTouch(filters);
    return NextResponse.json(
      {
        notes: notes,
        lastTouchAt: lastTouchAt,
        lastTouches: lastTouchesFromNotes(notes),
        source: { env: "CRM_DATABASE_URL", table: "public.crm_activities" },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to load CRM activity");
    return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL", table: "public.crm_activities" } }, { status: setupStatus(msg) });
  }
}

export async function POST(request: Request) {
  try {
    const gated = await requireCrmActivityApi();
    if (!gated.ok) return gated.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const saved = await createCrmActivity({
      tenantId: gated.tenantId,
      createdBy: gated.username,
      entityType: body && (body.entityType || body.entity_type),
      entityId: body && (body.entityId || body.entity_id || body.id),
      entityName: body && (body.entityName || body.entity_name || body.name),
      nteCustomerId: body && (body.nteCustomerId || body.nte_customer_id),
      opportunityId: body && (body.opportunityId || body.opportunity_id),
      noteType: body && (body.noteType || body.note_type || body.type),
      subject: body && (body.subject || body.title),
      body: body && (body.body || body.text || body.note),
      followUpAt: body && (body.followUpAt || body.follow_up_at || body.due),
      nextAction: body && (body.nextAction || body.next_action),
    });
    const actor = auditActorFromMaster(gated, gated.tenantId);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.CRM_ACTIVITY_NOTE_CREATE,
      entityType: "crm_activities",
      entityId: saved.id,
      summary: "CRM " + saved.noteType + " on " + saved.entityType + " " + saved.entityName,
      after: {
        id: saved.id,
        entityType: saved.entityType,
        entityId: saved.entityId,
        nteCustomerId: saved.nteCustomerId,
        noteType: saved.noteType,
      },
    });
    return NextResponse.json({ note: saved, lastTouchAt: saved.createdAt });
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to add CRM note");
    return NextResponse.json({ error: msg }, { status: setupStatus(msg) });
  }
}
