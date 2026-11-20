import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: DefaultSession["user"] & {
      userId: string;
      username: string;
      isMaster: boolean;
      /** Forced customer-demo login. Overlay always on; toggle hidden. */
      forceDemo: boolean;
      /** Demo overlay. True for forced demo users, or Master when toggled on. */
      demoMode: boolean;
      tenantId: string | null;
      /** UC8: 'all' for combined, or the last-selected tenants.id uuid. */
      tenantSelection?: "all" | string | null;
      tenantCompanyTag: string | null;
      tenantName: string | null;
      // TODO(v2): multi-select tenants / combined reporting across selected tenantIds
      allowedTenantIds: string[];
      allowedTabs?: string[];
      allowedProducts?: string[];
      /** Per-membership product flags (CRM per-user grant already applied). */
      productsByTenant?: Record<string, string[]>;
      /** Per-membership tab grants. null stored = all grantable tabs. */
      tabsByTenant?: Record<string, string[] | null>;
      /** Epoch ms when products/tabs/memberships were last loaded. */
      productsAt?: number;
      /** UC3 Lane A: tenant_admin | salesman for the active tenant. */
      userType?: string;
      /** Inform codes from nte_invoice_h.slsman when userType is salesman. */
      slsmanCodes?: string[];
      /** False when every membership tenant has a salesman restriction — hide GL. */
      hasGlAccess?: boolean;
      /** Coder 3: optional membership-filtered list for the left-rail Tenant filter. */
      tenants?: { id: string; name?: string | null; companyTag?: string | null }[];
      /** Login-only session id. Used to keep this device after an email change. */
      sid?: string;
    };
  }

  interface User {
    userId: string;
    username: string;
    isMaster: boolean;
    forceDemo: boolean;
    demoMode: boolean;
    tenantId: string | null;
    tenantSelection?: "all" | string | null;
    tenantCompanyTag: string | null;
    tenantName: string | null;
    allowedTenantIds: string[];
    allowedTabs?: string[];
    allowedProducts?: string[];
    productsByTenant?: Record<string, string[]>;
    tabsByTenant?: Record<string, string[] | null>;
    productsAt?: number;
    userType?: string;
    slsmanCodes?: string[];
    hasGlAccess?: boolean;
    tenants?: { id: string; name?: string | null; companyTag?: string | null }[];
    sid?: string;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    userId: string;
    username: string;
    isMaster: boolean;
    forceDemo: boolean;
    demoMode: boolean;
    tenantId: string | null;
    tenantSelection?: "all" | string | null;
    tenantCompanyTag: string | null;
    tenantName: string | null;
    // TODO(v2): multi-select tenants / combined reporting across selected tenantIds
    allowedTenantIds: string[];
    allowedTabs?: string[];
    allowedProducts?: string[];
    productsByTenant?: Record<string, string[]>;
    tabsByTenant?: Record<string, string[] | null>;
    productsAt?: number;
    userType?: string;
    slsmanCodes?: string[];
    hasGlAccess?: boolean;
    tenants?: { id: string; name?: string | null; companyTag?: string | null }[];
    sid?: string;
  }
}
