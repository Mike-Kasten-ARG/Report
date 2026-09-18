import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: DefaultSession["user"] & {
      userId: string;
      username: string;
      isMaster: boolean;
      /** Master-only Demo Mode. Always false for non-master sessions. */
      demoMode: boolean;
      tenantId: string | null;
      tenantCompanyTag: string | null;
      tenantName: string | null;
      // TODO(v2): multi-select tenants / combined reporting across selected tenantIds
      allowedTenantIds: string[];
      allowedTabs?: string[];
      allowedProducts?: string[];
      /** Coder 3: optional membership-filtered list for the left-rail Tenant filter. */
      tenants?: { id: string; name?: string | null; companyTag?: string | null }[];
    };
  }

  interface User {
    userId: string;
    username: string;
    isMaster: boolean;
    demoMode: boolean;
    tenantId: string | null;
    tenantCompanyTag: string | null;
    tenantName: string | null;
    allowedTenantIds: string[];
    allowedTabs?: string[];
    allowedProducts?: string[];
    tenants?: { id: string; name?: string | null; companyTag?: string | null }[];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    userId: string;
    username: string;
    isMaster: boolean;
    demoMode: boolean;
    tenantId: string | null;
    tenantCompanyTag: string | null;
    tenantName: string | null;
    // TODO(v2): multi-select tenants / combined reporting across selected tenantIds
    allowedTenantIds: string[];
    allowedTabs?: string[];
    allowedProducts?: string[];
    tenants?: { id: string; name?: string | null; companyTag?: string | null }[];
  }
}
