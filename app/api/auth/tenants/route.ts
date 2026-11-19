import { NextResponse } from "next/server";
import { auth } from "../../../../auth";
import { listTenantsForUser } from "../../../lib/auth/listTenantsForUser";
import { authTenantsPayload, selectedTenantId } from "../../../lib/auth/tenantFilter";
import { demoJson } from "../../../lib/demo/session";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Live membership-filtered tenant list (BI 1.1).
 * GET /api/auth/tenants — Coder 5 Tenant filter source of truth.
 * Non-master: public.memberships only (a 3-tenant user sees those 3).
 * Master: all active tenants. DisplayLabel Y&B is applied in tenantFilter.
 * Does not require an active tenant (login select-tenant uses this).
 *
 * {
 *   tenants: [{ id, name, companyTag, displayLabel }],
 *   tenantIds: string[],
 *   activeTenantId: string | null,
 *   activeTenant: { id, name, companyTag, displayLabel } | null,
 *   isMaster: boolean,
 *   selectedTenantId: string
 * }
 */
export async function GET() {
  const session = await auth();
  const user = session && session.user;
  if (!user || !user.userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const tenants = await listTenantsForUser({
      userId: user.userId,
      isMaster: !!user.isMaster,
    });
    return demoJson(
      authTenantsPayload({
        tenants: tenants,
        selectedTenantId: selectedTenantId(user),
        isMaster: !!user.isMaster,
      })
    );
  } catch (e: any) {
    return internalErrorResponse(e, "auth/tenants");
  }
}
