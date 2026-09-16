import { NextResponse } from "next/server";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import { FOLLOW_UP_AT_FIELD, normalizeFollowUpAt } from "../../../lib/collections/followUp";
import { followUpDbSetupError, upsertFollowUp } from "../../../lib/collections/followUpStore";
import { loadCollectionTasks } from "../../../lib/collections/loadTasks";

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
  return NextResponse.json(data);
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
    });
  } catch (e) {
    return NextResponse.json({ error: followUpDbSetupError(e) }, { status: 500 });
  }
}
