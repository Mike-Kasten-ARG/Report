import { getSql } from "../db";
import { customerKeyFromTaskId } from "./createTask";
import { normalizeFollowUpAt, type FollowUpSource } from "./followUp";
import { promiseTaskId } from "./promiseModel";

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
    try {
      await sql`
        ALTER TABLE public.collection_task_follow_ups
        ADD COLUMN IF NOT EXISTS customer_name text
      `;
    } catch {
      // Name is display-only. Writes still succeed without the column.
    }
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

export type FollowUpRow = {
  taskId: string;
  followUpAt: string;
  customerName: string | null;
  source: FollowUpSource;
};

export async function loadFollowUpRows(tenantId: string): Promise<FollowUpRow[]> {
  const id = String(tenantId || "").trim();
  if (!id) return [];
  try {
    await ensureFollowUpSchema();
    const sql = getSql();
    let rows: unknown[] = [];
    try {
      rows = await sql`
        SELECT task_id, follow_up_at, source, customer_name
        FROM public.collection_task_follow_ups
        WHERE tenant_id = ${id}::uuid
      `;
    } catch {
      rows = await sql`
        SELECT task_id, follow_up_at, source
        FROM public.collection_task_follow_ups
        WHERE tenant_id = ${id}::uuid
      `;
    }
    const out: FollowUpRow[] = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] as {
        task_id?: unknown;
        follow_up_at?: unknown;
        source?: unknown;
        customer_name?: unknown;
      };
      const taskId = promiseTaskId(String(row.task_id || "").trim());
      const followUpAt = normalizeFollowUpAt(row.follow_up_at);
      if (!customerKeyFromTaskId(taskId) || !followUpAt) continue;
      const name = String(row.customer_name || "").trim();
      out.push({
        taskId: taskId,
        followUpAt: followUpAt,
        customerName: name || null,
        source: row.source === "promise" ? "promise" : "task",
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function loadFollowUpsByTaskId(tenantId: string): Promise<Record<string, string>> {
  const rows = await loadFollowUpRows(tenantId);
  const out: Record<string, string> = {};
  for (let i = 0; i < rows.length; i++) out[rows[i].taskId] = rows[i].followUpAt;
  return out;
}

export async function upsertFollowUp(opts: {
  tenantId: string;
  taskId: string;
  followUpAt: string | null;
  userId?: string;
  source?: FollowUpSource;
  customerName?: string | null;
}): Promise<{ taskId: string; followUpAt: string | null; customerName: string | null }> {
  const tenantId = requireTenantId(opts.tenantId);
  const taskId = requireTaskId(promiseTaskId(opts.taskId));
  const followUpAt = normalizeFollowUpAt(opts.followUpAt);
  const userId = String(opts.userId || "").trim().slice(0, 80) || null;
  const source = sourceOf(opts.source);
  const customerName = String(opts.customerName || "").trim().slice(0, 200) || null;
  await ensureFollowUpSchema();
  const sql = getSql();
  if (!followUpAt) {
    await sql`
      DELETE FROM public.collection_task_follow_ups
      WHERE tenant_id = ${tenantId}::uuid AND task_id = ${taskId}
    `;
    return { taskId: taskId, followUpAt: null, customerName: customerName };
  }
  try {
    await sql`
      INSERT INTO public.collection_task_follow_ups (tenant_id, task_id, follow_up_at, source, updated_at, updated_by, customer_name)
      VALUES (${tenantId}::uuid, ${taskId}, ${followUpAt}::date, ${source}, now(), ${userId}, ${customerName})
      ON CONFLICT (tenant_id, task_id)
      DO UPDATE SET
        follow_up_at = EXCLUDED.follow_up_at,
        source = EXCLUDED.source,
        updated_at = now(),
        updated_by = EXCLUDED.updated_by,
        customer_name = COALESCE(EXCLUDED.customer_name, public.collection_task_follow_ups.customer_name)
    `;
  } catch {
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
  }
  return { taskId: taskId, followUpAt: followUpAt, customerName: customerName };
}
