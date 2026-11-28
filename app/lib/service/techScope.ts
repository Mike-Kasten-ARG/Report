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
 */

import { serviceClientError, serviceTenantSql } from "./db";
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

/** 403 for a technician login. Office / advisor / dispatcher / manager pass. */
export function requireOfficeOnly(actor: Pick<TechScopeActor, "isMaster" | "serviceRole">): void {
  if (isTechnicianActor(actor)) throw serviceClientError(403, TECH_FORBIDDEN.manage);
}

/**
 * Technician → their service_technicians.id (fail closed with 403 if unlinked).
 * Anyone else → null (no job filter). Prefer actor.techId when the wrapper
 * forwarded it; otherwise look up by tenant_id + user_id.
 */
export async function ownJobScope(actor: TechScopeActor): Promise<OwnJobScope> {
  if (!isTechnicianActor(actor)) return { techId: null };
  if (actor.techId) return { techId: actor.techId };
  const userId = actor.userId ? String(actor.userId) : "";
  if (!userId) throw serviceClientError(403, TECH_FORBIDDEN.manage);
  const sql = getSql();
  const rows = await sql(
    "SELECT t.id FROM public.service_technicians t WHERE " +
      serviceTenantSql("t", "$1") +
      " AND t.user_id = $2::uuid AND t.deleted_at IS NULL AND t.active LIMIT 1",
    [actor.tenantId, userId]
  );
  if (!rows[0]) throw serviceClientError(403, TECH_FORBIDDEN.manage);
  return { techId: String(rows[0].id) };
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
