/**
 * Collector assignment store. Probe first, CREATE IF NOT EXISTS when missing.
 * Never ALTER NTE_*. PTP writes stay in store.ts — this module only owns ownership.
 */

import { listUsernamesInTenant } from "../auth/users";
import { getSql } from "../db";
import {
  assignmentMap,
  displayCollectorOwner,
  isUnassignedOwner,
  publicAssignment,
  publicHistoryEntry,
  type CollectorAssignment,
  type CollectorAssignmentHistoryEntry,
  type CollectorChoice,
} from "./assignment";
import {
  collectionsEnsureCreated,
  collectionsSetupErrorMessage,
  collectionsWrappedSetupError,
  isCollectionsReadDegrade,
  wrapCollectionsDb,
} from "./dbAccess";
import { newId } from "./ids";

export const COLLECTION_ASSIGNMENT_SQL = "app/lib/collections/assignment.sql";

export function assignmentDbSetupError(e: unknown) {
  return collectionsSetupErrorMessage(
    e,
    "TODO(backend): create public.collection_assignments as the database owner (see " +
      COLLECTION_ASSIGNMENT_SQL +
      "), then GRANT SELECT/INSERT/UPDATE/DELETE (history INSERT only) to the app role."
  );
}

export async function ensureAssignmentSchema(): Promise<boolean> {
  const sql = getSql();
  return collectionsEnsureCreated(
    async function () {
      await sql`SELECT 1 FROM public.collection_assignments LIMIT 0`;
      await sql`SELECT 1 FROM public.collection_assignment_history LIMIT 0`;
    },
    async function () {
      await sql`
        CREATE TABLE IF NOT EXISTS public.collection_assignments (
          tenant_id uuid NOT NULL,
          customer_id text NOT NULL,
          customer_name text NOT NULL DEFAULT '',
          collector_label text NOT NULL,
          collector_user_id text,
          assigned_by_label text,
          assigned_by_user_id text,
          assigned_at timestamptz NOT NULL DEFAULT now(),
          reason text,
          PRIMARY KEY (tenant_id, customer_id)
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS collection_assignments_tenant_collector_idx
        ON public.collection_assignments (tenant_id, collector_label)
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS public.collection_assignment_history (
          id uuid PRIMARY KEY,
          tenant_id uuid NOT NULL,
          customer_id text NOT NULL,
          customer_name text NOT NULL DEFAULT '',
          from_owner text,
          to_owner text,
          actor_label text,
          actor_user_id text,
          assigned_at timestamptz NOT NULL DEFAULT now(),
          reason text
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS collection_assignment_history_tenant_customer_idx
        ON public.collection_assignment_history (tenant_id, customer_id, assigned_at DESC)
      `;
    },
    assignmentDbSetupError
  );
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function iso(value: unknown): string {
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const d = new Date(String(value || ""));
  if (!isNaN(d.getTime())) return d.toISOString();
  return new Date().toISOString();
}

function mapAssignment(row: Record<string, unknown>): CollectorAssignment | null {
  return publicAssignment({
    customerKey: row.customer_id,
    customerName: row.customer_name,
    owner: row.collector_label,
    assignedBy: row.assigned_by_label,
    assignedAt: iso(row.assigned_at),
    reason: row.reason,
  });
}

function mapHistory(row: Record<string, unknown>): CollectorAssignmentHistoryEntry | null {
  return publicHistoryEntry({
    customerKey: row.customer_id,
    customerName: row.customer_name,
    fromOwner: row.from_owner,
    toOwner: row.to_owner,
    actor: row.actor_label,
    assignedAt: iso(row.assigned_at),
    reason: row.reason,
  });
}

export async function loadCollectorRoster(opts: {
  tenantId: string;
  currentUsername?: string | null;
}): Promise<CollectorChoice[]> {
  const tenantId = text(opts.tenantId);
  const seen: Record<string, boolean> = {};
  const out: CollectorChoice[] = [];
  function add(label: string) {
    const name = text(label);
    if (!name || isUnassignedOwner(name)) return;
    const key = name.toLowerCase();
    if (seen[key]) return;
    seen[key] = true;
    out.push({ owner: name });
  }
  if (tenantId) {
    try {
      const members = await listUsernamesInTenant(tenantId);
      for (let i = 0; i < members.length; i++) add(members[i].username);
    } catch {
      // Roster can still list assigned collectors when memberships are unavailable.
    }
  }
  try {
    const assigned = await listAssignments(tenantId);
    for (let j = 0; j < assigned.length; j++) add(assigned[j].owner);
  } catch {
    // Empty roster is honest when the assignment table is missing.
  }
  add(text(opts.currentUsername));
  out.sort(function (a, b) {
    return a.owner.localeCompare(b.owner);
  });
  return out;
}

export async function resolveCollectorUserId(tenantId: string, owner: string): Promise<string | null> {
  const wanted = text(owner).toLowerCase();
  if (!wanted || isUnassignedOwner(wanted)) return null;
  try {
    const members = await listUsernamesInTenant(tenantId);
    for (let i = 0; i < members.length; i++) {
      if (members[i].username.toLowerCase() === wanted) return members[i].id;
    }
  } catch {
    return null;
  }
  return null;
}

export async function listAssignments(tenantId: string): Promise<CollectorAssignment[]> {
  const id = text(tenantId);
  if (!id) return [];
  try {
    const present = await ensureAssignmentSchema();
    if (!present) return [];
    const sql = getSql();
    return await wrapCollectionsDb(async function () {
      const rows = await sql`
        SELECT customer_id, customer_name, collector_label, assigned_by_label, assigned_at, reason
        FROM public.collection_assignments
        WHERE tenant_id = ${id}::uuid
        ORDER BY collector_label ASC, customer_name ASC
      `;
      const out: CollectorAssignment[] = [];
      for (let i = 0; i < rows.length; i++) {
        const mapped = mapAssignment(rows[i] as Record<string, unknown>);
        if (mapped) out.push(mapped);
      }
      return out;
    }, assignmentDbSetupError);
  } catch (e: unknown) {
    if (isCollectionsReadDegrade(e)) return [];
    throw collectionsWrappedSetupError(assignmentDbSetupError, e);
  }
}

export async function loadAssignmentMap(tenantId: string): Promise<Record<string, string>> {
  try {
    return assignmentMap(await listAssignments(tenantId));
  } catch {
    return {};
  }
}

export async function listAssignmentHistory(
  tenantId: string,
  filters: { customerKey?: string | null; owner?: string | null; limit?: number } = {}
): Promise<CollectorAssignmentHistoryEntry[]> {
  const id = text(tenantId);
  if (!id) return [];
  try {
    const present = await ensureAssignmentSchema();
    if (!present) return [];
    const sql = getSql();
    const customerKey = text(filters.customerKey) || null;
    const owner = text(filters.owner);
    const ownerFilter = owner && !isUnassignedOwner(owner) ? owner : null;
    const limit = Math.min(200, Math.max(1, Number(filters.limit) || 80));
    return await wrapCollectionsDb(async function () {
      const rows = await sql`
        SELECT customer_id, customer_name, from_owner, to_owner, actor_label, assigned_at, reason
        FROM public.collection_assignment_history
        WHERE tenant_id = ${id}::uuid
          AND (${customerKey}::text IS NULL OR customer_id = ${customerKey})
          AND (
            ${ownerFilter}::text IS NULL
            OR LOWER(TRIM(from_owner)) = LOWER(${ownerFilter})
            OR LOWER(TRIM(to_owner)) = LOWER(${ownerFilter})
          )
        ORDER BY assigned_at DESC
        LIMIT ${limit}
      `;
      const out: CollectorAssignmentHistoryEntry[] = [];
      for (let i = 0; i < rows.length; i++) {
        const mapped = mapHistory(rows[i] as Record<string, unknown>);
        if (mapped) out.push(mapped);
      }
      return out;
    }, assignmentDbSetupError);
  } catch (e: unknown) {
    if (isCollectionsReadDegrade(e)) return [];
    throw collectionsWrappedSetupError(assignmentDbSetupError, e);
  }
}

async function appendHistory(opts: {
  tenantId: string;
  customerKey: string;
  customerName: string;
  fromOwner: string | null;
  toOwner: string | null;
  actorLabel: string | null;
  actorUserId: string | null;
  reason: string | null;
}) {
  const sql = getSql();
  const id = newId();
  await sql`
    INSERT INTO public.collection_assignment_history (
      id, tenant_id, customer_id, customer_name, from_owner, to_owner, actor_label, actor_user_id, assigned_at, reason
    ) VALUES (
      ${id}::uuid,
      ${opts.tenantId}::uuid,
      ${opts.customerKey},
      ${opts.customerName},
      ${opts.fromOwner},
      ${opts.toOwner},
      ${opts.actorLabel},
      ${opts.actorUserId},
      now(),
      ${opts.reason}
    )
  `;
}

export async function assignCollector(opts: {
  tenantId: string;
  customerKey: string;
  customerName?: string | null;
  owner: string;
  unassign?: boolean;
  reason?: string | null;
  actorLabel?: string | null;
  actorUserId?: string | null;
}): Promise<CollectorAssignment | null> {
  const tenantId = text(opts.tenantId);
  const customerKey = text(opts.customerKey).replace(/^cust:/i, "").slice(0, 80);
  if (!tenantId) throw new Error("Select a tenant");
  if (!customerKey) throw new Error("Customer is required");
  const customerName = text(opts.customerName || customerKey).slice(0, 200) || customerKey;
  const actorLabel = text(opts.actorLabel).slice(0, 80) || null;
  const actorUserId = text(opts.actorUserId).slice(0, 80) || null;
  const reason = text(opts.reason).slice(0, 240) || null;
  const unassign = opts.unassign === true || !text(opts.owner) || isUnassignedOwner(opts.owner);
  const owner = unassign ? "" : text(opts.owner).slice(0, 80);
  const present = await ensureAssignmentSchema();
  if (!present) {
    throw new Error(assignmentDbSetupError(new Error('relation "collection_assignments" does not exist')));
  }
  const sql = getSql();
  return wrapCollectionsDb(async function () {
    const existingRows = await sql`
      SELECT customer_id, customer_name, collector_label, assigned_by_label, assigned_at, reason
      FROM public.collection_assignments
      WHERE tenant_id = ${tenantId}::uuid AND customer_id = ${customerKey}
      LIMIT 1
    `;
    const existing = existingRows && existingRows[0] ? mapAssignment(existingRows[0] as Record<string, unknown>) : null;
    const fromOwner = existing ? existing.owner : null;
    if (unassign) {
      if (existing) {
        await sql`
          DELETE FROM public.collection_assignments
          WHERE tenant_id = ${tenantId}::uuid AND customer_id = ${customerKey}
        `;
        await appendHistory({
          tenantId: tenantId,
          customerKey: customerKey,
          customerName: customerName || existing.customerName,
          fromOwner: fromOwner,
          toOwner: null,
          actorLabel: actorLabel,
          actorUserId: actorUserId,
          reason: reason,
        });
      }
      return null;
    }
    if (fromOwner && fromOwner.toLowerCase() === owner.toLowerCase()) {
      return existing;
    }
    const collectorUserId = await resolveCollectorUserId(tenantId, owner);
    await sql`
      INSERT INTO public.collection_assignments (
        tenant_id, customer_id, customer_name, collector_label, collector_user_id,
        assigned_by_label, assigned_by_user_id, assigned_at, reason
      ) VALUES (
        ${tenantId}::uuid,
        ${customerKey},
        ${customerName},
        ${owner},
        ${collectorUserId},
        ${actorLabel},
        ${actorUserId},
        now(),
        ${reason}
      )
      ON CONFLICT (tenant_id, customer_id)
      DO UPDATE SET
        customer_name = EXCLUDED.customer_name,
        collector_label = EXCLUDED.collector_label,
        collector_user_id = EXCLUDED.collector_user_id,
        assigned_by_label = EXCLUDED.assigned_by_label,
        assigned_by_user_id = EXCLUDED.assigned_by_user_id,
        assigned_at = now(),
        reason = EXCLUDED.reason
    `;
    await appendHistory({
      tenantId: tenantId,
      customerKey: customerKey,
      customerName: customerName,
      fromOwner: fromOwner,
      toOwner: owner,
      actorLabel: actorLabel,
      actorUserId: actorUserId,
      reason: reason,
    });
    return publicAssignment({
      customerKey: customerKey,
      customerName: customerName,
      owner: owner,
      assignedBy: actorLabel,
      assignedAt: new Date().toISOString(),
      reason: reason,
    });
  }, assignmentDbSetupError);
}

export function collectorRosterLabels(roster: CollectorChoice[]): string[] {
  return roster.map(function (row) {
    return displayCollectorOwner(row.owner);
  });
}
