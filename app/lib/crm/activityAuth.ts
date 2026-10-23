import { NextResponse } from "next/server";
import { auth } from "../../../auth";
import { type CrmBookScope } from "../auth/crmRoles";
import { requireCrmAccountsApi } from "./accountsAuth";
import { resolveCrmTenantId } from "./accountsModel";

export async function crmActivityTenantId(): Promise<string> {
  const session = await auth();
  const user = session && session.user;
  return resolveCrmTenantId({
    tenantId: user && user.tenantId,
    tenantCompanyTag: user && user.tenantCompanyTag,
  });
}

export async function requireCrmActivityApi(): Promise<
  | { ok: true; tenantId: string; userId: string; username: string; isMaster: boolean; scope: CrmBookScope }
  | { ok: false; response: NextResponse }
> {
  return requireCrmAccountsApi();
}
