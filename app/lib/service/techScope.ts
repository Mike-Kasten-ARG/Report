/**
 * AskMike Service role gates (B3 / B4).
 *
 * Own-jobs: a technician may act only on jobs assigned to them. SQL is
 * tenant-scoped EXISTS / JOIN on service_jobs.technician_id — never a
 * JS check-then-act on the parent job. Cross-tech misses are 404.
 * Office / admin (anyone not a technician) pass techId null (all jobs
 * in the tenant). Tenant scoping on tenants.id stays in serviceTenantSql.
 *
 * Office-only: reports, dashboard, settings, technician list. Technicians
 * get 403. Call from each route; do not put these gates in JSON wrappers.
 *
 * Master behavior (intentional):
 * Service is Masters-only today. Masters resolve to manager by design
 * (requireServiceTenant Master-as-manager mapping) until B2 / PR 8.
 * Do not scope Masters — they stay managers. This module protects the
 * non-Master technician logins PR 8 introduces, and PR 8 depends on this PR.
 *
 * Scope is keyed on the real technician actor: a non-Master with
 * serviceRole technician. A user linked to a technician-role row that
 * is inactive or soft-deleted is denied (403 office-only, 404 own-job
 * item routes, empty lists) even if lookupServiceTech once skipped them.
 */

import { bool, serviceClientError, serviceTenantSql } from "./db";
import { getSql } from "./dSql";
import { isTechnicianActor, TECH_FORBIDDEN } from "./jobsModel";
import type { ServiceRole } from "./types";

export type TechScopeActor = {
  tenantId: string;
  userId?: string;
  serviceRole: ServiceRole;
  isMaster: boolean;
  techId?: string | null;
};

export type OwnJobScope = { techId: string | null };

/**
 * Never matches a job. Inactive / deleted technician-role logins get this
 * so lists are empty and item routes 404.
 */
export const DENIED_OWN_JOB_TECH_ID = "00000000-0000-4000-8000-ffffffffffff";

type LinkedTechnicianRole = { id: string; live: boolean };

async function linkedTechnicianRole(
  actor: Pick<TechScopeActor, "tenantId" | "userId"> | { tenantId?: string; userId?: string }
): Promise<LinkedTechnicianRole | null> {
  const userId = actor.userId ? String(actor.userId) : "";
  const tenantId = actor.tenantId ? String(actor.tenantId) : "";
  if (!userId || !tenantId) return null;
  const sql = getSql();
  const rows = await sql(
    "SELECT t.id, t.active, t.deleted_at, t.service_role FROM public.service_technicians t WHERE " +
      serviceTenantSql("t", "$1") +
      " AND t.user_id = $2::uuid\n ORDER BY CASE WHEN t.deleted_at IS NULL AND t.active THEN 0 ELSE 1 END\n LIMIT 1",
    [tenantId, userId]
  );
  if (!rows[0]) return null;
  if (String(rows[0].service_role || "") !== "technician") return null;
  const live = bool(rows[0].active) && rows[0].deleted_at == null;
  return { id: String(rows[0].id), live: live };
}

/** 403 for a technician login (live, inactive, or deleted). Masters pass. */
export async function requireOfficeOnly(
  actor: Pick<TechScopeActor, "isMaster" | "serviceRole"> & { tenantId?: string; userId?: string }
): Promise<void> {
  if (actor.isMaster) return;
  if (isTechnicianActor(actor)) throw serviceClientError(403, TECH_FORBIDDEN.manage);
  const row = await linkedTechnicianRole(actor);
  if (row) throw serviceClientError(403, TECH_FORBIDDEN.manage);
}

/**
 * Technician actor → their live service_technicians.id.
 * Inactive / deleted technician-role row → deny (no matching jobs).
 * Master / office → null (no job filter). Fail closed if a technician
 * actor has no linked row.
 */
export async function ownJobScope(actor: TechScopeActor): Promise<OwnJobScope> {
  if (actor.isMaster) return { techId: null };
  const row = await linkedTechnicianRole(actor);
  if (row && !row.live) return { techId: DENIED_OWN_JOB_TECH_ID };
  if (!isTechnicianActor(actor)) return { techId: null };
  if (row && row.live) return { techId: actor.techId || row.id };
  if (actor.techId) return { techId: actor.techId };
  throw serviceClientError(403, TECH_FORBIDDEN.manage);
}

/**
 * AND EXISTS (job assigned to this tech, same tenant). No-op when techId is
 * null/absent (office). Pushes techId onto params and uses that index.
 */
export function pushOwnJobExists(alias: string, techId: string | null | undefined, params: unknown[]): string {
  if (!techId) return "";
  params.push(techId);
  const n = "$" + params.length;
  return (
    " AND EXISTS (SELECT 1 FROM public.service_jobs _own_job WHERE _own_job.id = " +
    alias +
    ".job_id AND _own_job.tenant_id = " +
    alias +
    ".tenant_id AND _own_job.technician_id = " +
    n +
    "::uuid AND _own_job.deleted_at IS NULL)"
  );
}

/** AND jobAlias.technician_id = $n when the query already JOINs service_jobs. */
export function pushOwnAssignedJob(jobAlias: string, techId: string | null | undefined, params: unknown[]): string {
  if (!techId) return "";
  params.push(techId);
  return " AND " + jobAlias + ".technician_id = $" + params.length + "::uuid";
}
