/**
 * Stream D test override for requireServiceTenant. A's auth.ts has no hook;
 * API route tests inject a fake tenant without editing A's file.
 */

import {
  requireServiceTenant as requireServiceTenantA,
  type ServiceAuthFail,
  type ServiceTenantOk,
} from "./auth";

export type { ServiceAuthFail, ServiceTenantOk };

type RequireServiceTenant = (request: Request) => Promise<ServiceTenantOk | ServiceAuthFail>;

let requireServiceTenantOverride: RequireServiceTenant | null = null;

export function setRequireServiceTenantForTests(fn: RequireServiceTenant | null): void {
  requireServiceTenantOverride = fn;
}

export async function requireServiceTenant(request: Request): Promise<ServiceTenantOk | ServiceAuthFail> {
  if (requireServiceTenantOverride) return requireServiceTenantOverride(request);
  return requireServiceTenantA(request);
}
