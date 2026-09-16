import { NextResponse } from "next/server";
import { auth } from "../../../../auth";
import { listTenantsForUser } from "../../../lib/auth/listTenantsForUser";
import { authTenantsPayload, selectedTenantId } from "../../../lib/auth/tenantFilter";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Live membership-filtered tenant list (BI 1.1 / Coder 3 #154).
 * Non-master: public.memberships only (a 3-tenant user sees those 3).
 * Master: all active tenants. DisplayLabel Y&B is applied in tenantFilter.
 * Does not require an active tenant (login select-tenant uses this).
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
    return NextResponse.json(
      authTenantsPayload({
        tenants: tenants,
        selectedTenantId: selectedTenantId(user),
        isMaster: !!user.isMaster,
      })
    );
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to list tenants" }, { status: 500 });
  }
}
