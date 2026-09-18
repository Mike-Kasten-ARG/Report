import { NextResponse } from "next/server";
import {
  requireApiTenant,
  requireMasterSession,
  requireProductSession,
  type SessionTenant,
} from "../auth/sessionTenant";

/** Letter type catalog writes stay master-only (global templates). */
export async function requireCollectionsMaster(): Promise<
  { ok: true; userId: string; username: string } | { ok: false; response: NextResponse }
> {
  return requireMasterSession();
}

/**
 * Collections product + selected tenant. Assign/PDF need company_tag to look up open AR invoices.
 * Middleware + requireProductSession enforce tenant_product_access (master always allowed).
 */
export async function requireCollectionsTenant(request: Request): Promise<
  | { ok: true; userId: string; username: string; tenant: SessionTenant; companyTag: string }
  | { ok: false; response: NextResponse }
> {
  const gated = await requireProductSession("collections");
  if (!gated.ok) return gated;
  const scoped = await requireApiTenant(request);
  if (!scoped.ok) return scoped;
  if (!scoped.tenant || !String(scoped.companyTag || "").trim()) {
    return { ok: false, response: NextResponse.json({ error: "Select a tenant" }, { status: 403 }) };
  }
  return {
    ok: true,
    userId: gated.userId,
    username: gated.username,
    tenant: scoped.tenant,
    companyTag: String(scoped.companyTag),
  };
}
