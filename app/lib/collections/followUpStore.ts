import { getSql } from "../db";
import { normalizeFollowUpAt, type FollowUpSource } from "./followUp";

function isPermissionError(e: unknown) {
  const msg = String((e && (e as { message?: string }).message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: unknown) {
  const msg = String((e && (e as { message?: string }).message) || e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

export function followUpDbSetupError(e: unknown) {
  const msg = e && (e as { message?: string }).message ? String((e as { message: string }).message) : "database write failed";
  if (msg.indexOf("TODO(backend)") === 0) return msg;
  return (
    "TODO(backend): create public.collection_task_follow_ups as the database owner, then GRANT SELECT/INSERT/UPDATE/DELETE to the app role. " +
    msg
  );
}

export async function ensureFollowUpSchema() {
  const sql = getSql();
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS public.collection_task_follow_ups (
        tenant_id uuid NOT NULL,
        task_id text NOT NULL,
        follow_up_at date NOT NULL,
        source text NOT NULL DEFAULT 'task',
        updated_at timestamptz NOT NULL DEFAULT now(),
        updated_by text,
        PRIMARY KEY (tenant_id, task_id)
      )
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS collection_task_follow_ups_tenant_day_idx
      ON public.collection_task_follow_ups (tenant_id, follow_up_at)
    `;
  } catch (e) {
    if (isPermissionError(e) || isMissingRelation(e)) {
      throw new Error(followUpDbSetupError(e));
    }
    throw e;
  }
}

function requireTenantId(value: unknown): string {
  const id = String(value || "").trim();
  if (!id) throw new Error("Select a tenant");
  return id;
}

function requireTaskId(value: unknown): string {
  const id = String(value || "").trim();
  if (!id) throw new Error("taskId is required");
  return id.slice(0, 160);
}

function sourceOf(value: unknown): FollowUpSource {
  return value === "promise" ? "promise" : "task";
}

export async function loadFollowUpsByTaskId(tenantId: string): Promise<Record<string, string>> {
  const id = String(tenantId || "").trim();
  const out: Record<string, string> = {};
  if (!id) return out;
  try {
    await ensureFollowUpSchema();
    const sql = getSql();
    const rows = await sql`
      SELECT task_id, follow_up_at
      FROM public.collection_task_follow_ups
      WHERE tenant_id = ${id}::uuid
    `;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] as { task_id?: unknown; follow_up_at?: unknown };
      const taskId = String(row.task_id || "").trim();
      const followUpAt = normalizeFollowUpAt(row.follow_up_at);
      if (taskId && followUpAt) out[taskId] = followUpAt;
    }
    return out;
  } catch {
    return out;
  }
}

export async function upsertFollowUp(opts: {
  tenantId: string;
  taskId: string;
  followUpAt: string | null;
  userId?: string;
  source?: FollowUpSource;
}): Promise<{ taskId: string; followUpAt: string | null }> {
  const tenantId = requireTenantId(opts.tenantId);
  const taskId = requireTaskId(opts.taskId);
  const followUpAt = normalizeFollowUpAt(opts.followUpAt);
  const userId = String(opts.userId || "").trim().slice(0, 80) || null;
  const source = sourceOf(opts.source);
  await ensureFollowUpSchema();
  const sql = getSql();
  if (!followUpAt) {
    await sql`
      DELETE FROM public.collection_task_follow_ups
      WHERE tenant_id = ${tenantId}::uuid AND task_id = ${taskId}
    `;
    return { taskId: taskId, followUpAt: null };
  }
  await sql`
    INSERT INTO public.collection_task_follow_ups (tenant_id, task_id, follow_up_at, source, updated_at, updated_by)
    VALUES (${tenantId}::uuid, ${taskId}, ${followUpAt}::date, ${source}, now(), ${userId})
    ON CONFLICT (tenant_id, task_id)
    DO UPDATE SET
      follow_up_at = EXCLUDED.follow_up_at,
      source = EXCLUDED.source,
      updated_at = now(),
      updated_by = EXCLUDED.updated_by
  `;
  return { taskId: taskId, followUpAt: followUpAt };
}
