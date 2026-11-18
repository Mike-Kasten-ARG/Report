import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../lib/audit";
import { requireApiTenantScope, requireExplicitTenantForWrite, requireSingleTenantScope } from "../../../lib/tenant-scope";
import { parseCreateTaskBody, taskFromFollowUp } from "../../../lib/collections/createTask";
import { collectionTaskCustomerKey } from "../../../lib/collections/tasks";
import { promiseTaskId } from "../../../lib/collections/promiseModel";
import { collectionsSetupHttpStatus } from "../../../lib/collections/dbAccess";
import { FOLLOW_UP_AT_FIELD, normalizeFollowUpAt } from "../../../lib/collections/followUp";
import { followUpDbSetupError, upsertFollowUp } from "../../../lib/collections/followUpStore";
import { humanCollectorError, parseAssignBody } from "../../../lib/collections/assignment";
import { assignCollector } from "../../../lib/collections/assignmentStore";
import { loadCollectionTasks } from "../../../lib/collections/loadTasks";
import { demoJson } from "../../../lib/demo/session";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const scoped = await requireApiTenantScope(request);
  if (!scoped.ok) return scoped.response;
  const { searchParams } = new URL(request.url);
  const data = await loadCollectionTasks({
    companyTag: scoped.scope.primary.tag,
    tenantTags: scoped.scope.tenantTags,
    scope: scoped.scope,
    tenantId: scoped.scope.tenantIds,
    filters: {
      q: searchParams.get("q") || "",
      agingBucket: searchParams.get("aging") || "",
      priority: searchParams.get("priority") || "",
      status: searchParams.get("status") || "",
      owner: searchParams.get("owner") || "",
    },
  });
  return demoJson({
    ...data,
    field: FOLLOW_UP_AT_FIELD,
  });
}

/**
 * Set or clear followUpAt (ISO date YYYY-MM-DD) on a collections task.
 * Optional `owner` assigns the customer to a collector without writing PTP.
 */
export async function PATCH(request: Request) {
  const scoped = await requireApiTenantScope(request);
  if (!scoped.ok) return scoped.response;
  const picked = requireExplicitTenantForWrite(scoped.tenant, request);
  if (!picked.ok) return picked.response;
  const single = requireSingleTenantScope(scoped.scope);
  if (!single.ok) return single.response;
  const tenant = scoped.tenant
    ? {
        ...scoped.tenant,
        tenantId: scoped.scope.primary.id,
        tenantCompanyTag: scoped.scope.primary.tag,
        tenantName: scoped.scope.primary.name,
      }
    : null;
  if (!tenant) {
    return NextResponse.json({ error: "Select a tenant" }, { status: 400 });
  }
  let body: { taskId?: unknown; followUpAt?: unknown; owner?: unknown; customerName?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const taskId = String(body.taskId || "").trim();
  if (!taskId) {
    return NextResponse.json({ error: "taskId is required" }, { status: 400 });
  }
  const hasFollowUp = Object.prototype.hasOwnProperty.call(body, "followUpAt");
  const hasOwner = Object.prototype.hasOwnProperty.call(body, "owner") || Object.prototype.hasOwnProperty.call(body, "collector");
  if (!hasFollowUp && !hasOwner) {
    return NextResponse.json({ error: "followUpAt or owner is required" }, { status: 400 });
  }
  const followUpAt = body.followUpAt == null || body.followUpAt === "" ? null : normalizeFollowUpAt(body.followUpAt);
  if (hasFollowUp && body.followUpAt != null && body.followUpAt !== "" && !followUpAt) {
    return NextResponse.json(
      { error: FOLLOW_UP_AT_FIELD + " must be an ISO date (YYYY-MM-DD)" },
      { status: 400 }
    );
  }
  try {
    let savedFollowUp: { taskId: string; followUpAt: string | null } | null = null;
    if (hasFollowUp) {
      const saved = await upsertFollowUp({
        tenantId: tenant.tenantId,
        taskId: promiseTaskId(collectionTaskCustomerKey(taskId)),
        followUpAt: followUpAt,
        userId: tenant.userId,
        source: "task",
      });
      savedFollowUp = { taskId: saved.taskId, followUpAt: saved.followUpAt };
    }
    let owner: string | null = null;
    if (hasOwner) {
      const parsed = parseAssignBody({
        customerKey: collectionTaskCustomerKey(taskId),
        customerName: body.customerName,
        owner: body.owner != null ? body.owner : (body as { collector?: unknown }).collector,
      });
      const assigned = await assignCollector({
        tenantId: tenant.tenantId,
        customerKey: parsed.customerKey,
        customerName: parsed.customerName,
        owner: parsed.owner,
        unassign: parsed.unassign,
        reason: parsed.reason,
        actorLabel: tenant.username,
        actorUserId: tenant.userId,
      });
      owner = assigned ? assigned.owner : null;
    }
    return NextResponse.json({
      ok: true,
      taskId: savedFollowUp ? savedFollowUp.taskId : taskId,
      followUpAt: savedFollowUp ? savedFollowUp.followUpAt : undefined,
      owner: hasOwner ? owner : undefined,
      field: hasFollowUp ? FOLLOW_UP_AT_FIELD : "owner",
    });
  } catch (e) {
    const raw = e instanceof Error ? e.message : "Failed to update task";
    if (/required|Customer is required/i.test(raw)) {
      return NextResponse.json({ error: raw }, { status: 400 });
    }
    if (/collection_assignments|collector assignment/i.test(raw) || raw.indexOf("TODO(backend)") === 0) {
      return NextResponse.json(
        { error: humanCollectorError(raw) },
        { status: collectionsSetupHttpStatus(raw) }
      );
    }
    const message = followUpDbSetupError(e);
    if (collectionsSetupHttpStatus(message) === 503) {
      return NextResponse.json({ error: message }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(message) === 400 || collectionsSetupHttpStatus(message) === 404) {
      return NextResponse.json({ error: message }, { status: collectionsSetupHttpStatus(message) });
    }
    return internalErrorResponse(e, 'collections/tasks');
  }
}

/**
 * Create a follow-up task without waiting on full AR aging.
 * Writes followUpAt on collection_task_follow_ups (same field PTP uses).
 */
export async function POST(request: Request) {
  const scoped = await requireApiTenantScope(request);
  if (!scoped.ok) return scoped.response;
  const picked = requireExplicitTenantForWrite(scoped.tenant, request);
  if (!picked.ok) return picked.response;
  const single = requireSingleTenantScope(scoped.scope);
  if (!single.ok) return single.response;
  const tenant = scoped.tenant
    ? {
        ...scoped.tenant,
        tenantId: scoped.scope.primary.id,
        tenantCompanyTag: scoped.scope.primary.tag,
        tenantName: scoped.scope.primary.name,
      }
    : null;
  if (!tenant) {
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
      tenantId: tenant.tenantId,
      taskId: parsed.taskId,
      followUpAt: parsed.followUpAt,
      userId: tenant.userId,
      source: "task",
      customerName: parsed.customerName,
    });
    const task = taskFromFollowUp({
      customerId: parsed.customerId,
      customerName: parsed.customerName,
      followUpAt: saved.followUpAt || parsed.followUpAt,
    });
    const rawBody = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
    if (Object.prototype.hasOwnProperty.call(rawBody, "owner") || Object.prototype.hasOwnProperty.call(rawBody, "collector")) {
      try {
        const assign = parseAssignBody({
          customerKey: parsed.customerId,
          customerName: parsed.customerName,
          owner: rawBody.owner != null ? rawBody.owner : rawBody.collector,
        });
        const assigned = await assignCollector({
          tenantId: tenant.tenantId,
          customerKey: assign.customerKey,
          customerName: assign.customerName,
          owner: assign.owner,
          unassign: assign.unassign,
          reason: assign.reason,
          actorLabel: tenant.username,
          actorUserId: tenant.userId,
        });
        task.owner = assigned ? assigned.owner : null;
      } catch {
        // Follow-up is saved; assignment can retry from the owner field.
      }
    }
    try {
      const actor = auditActorFromTenant(tenant);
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
    if (collectionsSetupHttpStatus(message) === 503) {
      return NextResponse.json({ error: message }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(message) === 400 || collectionsSetupHttpStatus(message) === 404) {
      return NextResponse.json({ error: message }, { status: collectionsSetupHttpStatus(message) });
    }
    return internalErrorResponse(e, 'collections/tasks');
  }
}
