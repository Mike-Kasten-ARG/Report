import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../lib/audit";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import { collectionsSetupHttpStatus } from "../../../lib/collections/dbAccess";
import { parseCreateTaskBody, taskFromFollowUp } from "../../../lib/collections/createTask";
import { FOLLOW_UP_AT_FIELD, normalizeFollowUpAt } from "../../../lib/collections/followUp";
import { followUpDbSetupError, upsertFollowUp } from "../../../lib/collections/followUpStore";
import { loadCollectionTasks } from "../../../lib/collections/loadTasks";
import { demoJson } from "../../../lib/demo/session";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const scoped = await requireApiTenant(request);
  if (!scoped.ok) return scoped.response;
  const { searchParams } = new URL(request.url);
  const data = await loadCollectionTasks({
    companyTag: String(scoped.companyTag || ""),
    tenantId: scoped.tenant ? scoped.tenant.tenantId : "",
    filters: {
      q: searchParams.get("q") || "",
      agingBucket: searchParams.get("aging") || "",
      priority: searchParams.get("priority") || "",
      status: searchParams.get("status") || "",
    },
  });
  return demoJson({
    ...data,
    field: FOLLOW_UP_AT_FIELD,
  });
}

/**
 * Set or clear followUpAt (ISO date YYYY-MM-DD) on a collections task.
 * Coder 5 promises should PATCH the same field.
 */
export async function PATCH(request: Request) {
  const scoped = await requireApiTenant(request);
  if (!scoped.ok) return scoped.response;
  if (!scoped.tenant) {
    return NextResponse.json({ error: "Select a tenant" }, { status: 400 });
  }
  let body: { taskId?: unknown; followUpAt?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const taskId = String(body.taskId || "").trim();
  if (!taskId) {
    return NextResponse.json({ error: "taskId is required" }, { status: 400 });
  }
  const followUpAt = body.followUpAt == null || body.followUpAt === "" ? null : normalizeFollowUpAt(body.followUpAt);
  if (body.followUpAt != null && body.followUpAt !== "" && !followUpAt) {
    return NextResponse.json(
      { error: FOLLOW_UP_AT_FIELD + " must be an ISO date (YYYY-MM-DD)" },
      { status: 400 }
    );
  }
  try {
    const saved = await upsertFollowUp({
      tenantId: scoped.tenant.tenantId,
      taskId: taskId,
      followUpAt: followUpAt,
      userId: scoped.tenant.userId,
      source: "task",
    });
    return NextResponse.json({
      ok: true,
      taskId: saved.taskId,
      followUpAt: saved.followUpAt,
      field: FOLLOW_UP_AT_FIELD,
    });
  } catch (e) {
    const message = followUpDbSetupError(e);
    return NextResponse.json({ error: message }, { status: collectionsSetupHttpStatus(message) });
  }
}

/**
 * Create a follow-up task without waiting on full AR aging.
 * Writes followUpAt on collection_task_follow_ups (same field PTP uses).
 */
export async function POST(request: Request) {
  const scoped = await requireApiTenant(request);
  if (!scoped.ok) return scoped.response;
  if (!scoped.tenant) {
    return NextResponse.json({ error: "Select a tenant" }, { status: 400 });
  }
  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  let parsed;
  try {
    parsed = parseCreateTaskBody(body);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "customerId and followUpAt are required";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
  try {
    const saved = await upsertFollowUp({
      tenantId: scoped.tenant.tenantId,
      taskId: parsed.taskId,
      followUpAt: parsed.followUpAt,
      userId: scoped.tenant.userId,
      source: "task",
      customerName: parsed.customerName,
    });
    const task = taskFromFollowUp({
      customerId: parsed.customerId,
      customerName: parsed.customerName,
      followUpAt: saved.followUpAt || parsed.followUpAt,
    });
    try {
      const actor = auditActorFromTenant(scoped.tenant);
      await writeAuditEvent({
        request: request,
        tenantId: actor.tenantId,
        actorUserId: actor.actorUserId,
        actorUsername: actor.actorUsername,
        action: AUDIT_ACTIONS.COLLECTIONS_TASK_CREATE,
        entityType: "collection_task_follow_up",
        entityId: task.id,
        summary: "Created collections follow-up for " + task.customerName + " (" + task.followUpAt + ")",
        after: { taskId: task.id, followUpAt: task.followUpAt, customerId: task.customerKey },
      });
    } catch {
      // Follow-up is saved; audit is best-effort.
    }
    return NextResponse.json({
      ok: true,
      task: task,
      taskId: task.id,
      followUpAt: task.followUpAt,
      field: FOLLOW_UP_AT_FIELD,
    });
  } catch (e) {
    const message = followUpDbSetupError(e);
    return NextResponse.json({ error: message }, { status: collectionsSetupHttpStatus(message) });
  }
}
