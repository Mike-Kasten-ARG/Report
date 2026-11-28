/**
 * AskMike Service API auth (A owns this file; C extends tech scoping in PR 6 with A's review).
 * Modeled on app/lib/collections/letterAuth.ts:
 *   product gate → requireApiTenantScope → requireExplicitTenantForWrite + requireSingleTenantScope
 * Service is single-tenant for reads AND writes: combined "All" → 400 Pick one tenant.
 *
 * Usage in a route:
 *   const auth = await requireServiceTenant(request);
 *   if (!auth.ok) return auth.response;
 *   const { tenantId, username, techId, serviceRole } = auth;
 */

import { NextResponse } from "next/server";
import { requireMasterSession } from "../auth/sessionTenant";
import {
  requireApiTenantScope,
  requireExplicitTenantForWrite,
  requireSingleTenantScope,
} from "../tenant-scope";
import { getServiceSql, isServiceSetupSqlError, serviceHttpResponse, serviceTenantSql, type ServiceSql } from "./db";
import { SERVICE_OPEN_TO_TENANTS } from "./productAccess";
import { SERVICE_ROLES, type ServiceActor, type ServiceRole } from "./types";

export type ServiceTenantOk = { ok: true } & ServiceActor;
export type ServiceAuthFail = { ok: false; response: NextResponse };

/** Product gate for /api/service. Hidden launch: live Master session only. */
export async function requireServiceSession(): Promise<
  { ok: true; userId: string; username: string; isMaster: boolean } | ServiceAuthFail
> {
  if (sessionForTests) return sessionForTests();
  if (!SERVICE_OPEN_TO_TENANTS) {
    const gated = await requireMasterSession();
    if (!gated.ok) {
      // Keep the product invisible to non-Masters: plain 403 Forbidden, no "Master only" hint.
      const status = gated.response.status === 401 ? 401 : 403;
      return {
        ok: false,
        response: NextResponse.json({ error: status === 401 ? "Unauthorized" : "Forbidden" }, { status: status }),
      };
    }
    return { ok: true, userId: gated.userId, username: gated.username, isMaster: true };
  }
  // Sell switch (PR 8): tenant entitlement path goes here (service_tenant_access).
  return { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
}

function asRole(value: unknown): ServiceRole {
  const s = String(value || "");
  for (let i = 0; i < SERVICE_ROLES.length; i++) if (SERVICE_ROLES[i] === s) return SERVICE_ROLES[i];
  return "technician";
}

/** Linked tech row for this login (service_technicians.user_id). Missing table → null. */
export async function lookupServiceTech(
  sql: ServiceSql,
  tenantId: string,
  userId: string
): Promise<{ techId: string; serviceRole: ServiceRole } | null> {
  if (!userId || !/^[0-9a-f-]{36}$/i.test(userId)) return null;
  try {
    const rows = await sql(
      "SELECT id, service_role FROM public.service_technicians " +
        "WHERE tenant_id = $1::uuid AND user_id = $2::uuid AND deleted_at IS NULL AND active LIMIT 1",
      [tenantId, userId]
    );
    if (!rows[0]) return null;
    return { techId: String(rows[0].id), serviceRole: asRole(rows[0].service_role) };
  } catch (e) {
    if (isServiceSetupSqlError(e)) return null;
    throw e;
  }
}

/**
 * Any technician-role row for this user in this tenant, including inactive
 * and soft-deleted. Used only when lookupServiceTech found no live row.
 */
async function hasTechnicianRoleRow(sql: ServiceSql, tenantId: string, userId: string): Promise<boolean> {
  if (!userId || !/^[0-9a-f-]{36}$/i.test(userId)) return false;
  try {
    const rows = await sql(
      "SELECT 1 FROM public.service_technicians t WHERE " +
        serviceTenantSql("t", "$1") +
        " AND t.user_id = $2::uuid AND t.service_role = 'technician' LIMIT 1",
      [tenantId, userId]
    );
    return !!rows[0];
  } catch (e) {
    if (isServiceSetupSqlError(e)) return false;
    throw e;
  }
}

/**
 * Gate + single tenant + actor. Masters (and unlinked users) are "manager" (full UI); a login
 * linked to a tech row gets that row's techId (Masters keep "manager" so they can test My Day).
 */
export async function requireServiceTenant(
  request: Request,
  opts?: { sql?: ServiceSql }
): Promise<ServiceTenantOk | ServiceAuthFail> {
  const gated = await requireServiceSession();
  if (!gated.ok) return gated;
  const scoped = await requireApiTenantScope(request);
  if (!scoped.ok) return scoped;
  const picked = requireExplicitTenantForWrite(scoped.tenant, request);
  if (!picked.ok) return picked;
  const single = requireSingleTenantScope(scoped.scope);
  if (!single.ok) return single;
  const tenantId = scoped.scope.primary.id;
  if (!tenantId) {
    return { ok: false, response: NextResponse.json({ error: "Select a tenant" }, { status: 403 }) };
  }
  const sql = (opts && opts.sql) || getServiceSql();
  let tech: { techId: string; serviceRole: ServiceRole } | null = null;
  try {
    tech = await lookupServiceTech(sql, tenantId, gated.userId);
  } catch (e) {
    return { ok: false, response: serviceHttpResponse(e, "service/auth") };
  }
  if (!gated.isMaster && !tech) {
    try {
      if (await hasTechnicianRoleRow(sql, tenantId, gated.userId)) {
        return { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
      }
    } catch (e) {
      return { ok: false, response: serviceHttpResponse(e, "service/auth") };
    }
  }
  return {
    ok: true,
    tenantId: tenantId,
    tenantName: scoped.scope.primary.name || "",
    userId: gated.userId,
    username: gated.username,
    isMaster: gated.isMaster,
    techId: tech ? tech.techId : null,
    serviceRole: gated.isMaster ? "manager" : tech ? tech.serviceRole : "manager",
  };
}

/** Writes that only office/manager roles may do (settings, technicians, pricebook edits). */
export function serviceRoleCanManage(role: ServiceRole): boolean {
  return role === "manager" || role === "office" || role === "dispatcher" || role === "advisor";
}

type ServiceSessionOk = { ok: true; userId: string; username: string; isMaster: boolean };
let sessionForTests: (() => Promise<ServiceSessionOk | ServiceAuthFail>) | null = null;

/**
 * Test-only. Lets a non-Master session reach requireServiceTenant without
 * flipping SERVICE_OPEN_TO_TENANTS. No-op when null. Does not change the
 * Master-as-manager mapping in requireServiceTenant.
 */
export function setRequireServiceSessionForTests(
  fn: (() => Promise<ServiceSessionOk | ServiceAuthFail>) | null
): void {
  sessionForTests = fn;
}
