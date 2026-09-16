import { NextResponse } from "next/server";
import { auth } from "../../../../auth";
import { listTenantsForUser } from "../../../lib/auth/listTenantsForUser";
import { selectedTenantId } from "../../../lib/auth/tenantFilter";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Tenant filter list contract (BI 1.1).
 * Shape: { tenants: FilterTenant[], isMaster, selectedTenantId }
 * See app/lib/auth/tenantFilter.ts — Coder 3 feeds listTenantsForUser from memberships.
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
    return NextResponse.json({
      tenants: tenants,
      isMaster: !!user.isMaster,
      selectedTenantId: selectedTenantId(user),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to list tenants" }, { status: 500 });
  }
}
