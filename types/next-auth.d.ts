import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: DefaultSession["user"] & {
      userId: string;
      username: string;
      isMaster: boolean;
      tenantId: string | null;
      tenantCompanyTag: string | null;
      tenantName: string | null;
      // TODO(v2): multi-select tenants / combined reporting across selected tenantIds
      allowedTenantIds: string[];
      allowedTabs?: string[];
    };
  }

  interface User {
    userId: string;
    username: string;
    isMaster: boolean;
    tenantId: string | null;
    tenantCompanyTag: string | null;
    tenantName: string | null;
    allowedTenantIds: string[];
    allowedTabs?: string[];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    userId: string;
    username: string;
    isMaster: boolean;
    tenantId: string | null;
    tenantCompanyTag: string | null;
    tenantName: string | null;
    // TODO(v2): multi-select tenants / combined reporting across selected tenantIds
    allowedTenantIds: string[];
    allowedTabs?: string[];
  }
}
