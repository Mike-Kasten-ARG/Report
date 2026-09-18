import { NextResponse } from "next/server";
import { auth } from "../../../auth";
import { requireProductSession } from "../auth/sessionTenant";
import { resolveCrmTenantId } from "./accountsModel";

export async function crmAccountsTenantId(): Promise<string> {
  const session = await auth();
  const user = session && session.user;
  return resolveCrmTenantId({
    tenantId: user && user.tenantId,
    tenantCompanyTag: user && user.tenantCompanyTag,
  });
}

export async function requireCrmAccountsApi(): Promise<
  | { ok: true; tenantId: string; userId: string; username: string; isMaster: boolean }
  | { ok: false; response: NextResponse }
> {
  const gated = await requireProductSession("crm");
  if (!gated.ok) return gated;
  const tenantId = await crmAccountsTenantId();
  return {
    ok: true,
    tenantId: tenantId,
    userId: gated.userId,
    username: gated.username,
    isMaster: gated.isMaster,
  };
}
