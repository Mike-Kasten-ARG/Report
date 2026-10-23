import { NextResponse } from "next/server";
import { type CrmBookScope } from "../auth/crmRoles";
import { crmAccountsTenantId, requireCrmAccountsApi } from "./accountsAuth";

export async function crmActivityTenantId(): Promise<string> {
  return crmAccountsTenantId();
}

export async function requireCrmActivityApi(): Promise<
  | { ok: true; tenantId: string; userId: string; username: string; isMaster: boolean; scope: CrmBookScope }
  | { ok: false; response: NextResponse }
> {
  return requireCrmAccountsApi();
}
