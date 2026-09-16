import { NextResponse } from "next/server";
import {
  requireApiTenant,
  requireMasterSession,
  type SessionTenant,
} from "../auth/sessionTenant";

/** Master-only. Tenant is not required (letter type catalog is global). */
export async function requireCollectionsMaster(): Promise<
  { ok: true; userId: string; username: string } | { ok: false; response: NextResponse }
> {
  return requireMasterSession();
}

/**
 * Master-only + selected tenant. Assign/PDF need company_tag to look up open AR invoices.
 * Middleware already blocks non-master on /api/collections; this keeps the routes self-gated.
 */
export async function requireCollectionsTenant(request: Request): Promise<
  | { ok: true; userId: string; username: string; tenant: SessionTenant; companyTag: string }
  | { ok: false; response: NextResponse }
> {
  const master = await requireMasterSession();
  if (!master.ok) return master;
  const scoped = await requireApiTenant(request);
  if (!scoped.ok) return scoped;
  if (!scoped.tenant || !String(scoped.companyTag || "").trim()) {
    return { ok: false, response: NextResponse.json({ error: "Select a tenant" }, { status: 403 }) };
  }
  return {
    ok: true,
    userId: master.userId,
    username: master.username,
    tenant: scoped.tenant,
    companyTag: String(scoped.companyTag),
  };
}
