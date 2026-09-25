/**
 * CRM homepage product-access adapter.
 *
 * LIVE gate is app/lib/auth/productAccess.ts (tenant_product_access + master override).
 * Layout already calls requireProductPage("crm"). This adapter keeps the homepage
 * in sync and still accepts explicit tenantFlags if a caller has them.
 *
 * Do not invent a flag table. Do not read NTE_*.
 */

import { canAccessProduct } from "../auth/productAccess";
import { canAccessCrmForTenantUser } from "../auth/crmUserAccess";

export type TenantProductFlags = {
  crm?: boolean | null;
  collections?: boolean | null;
};

export type CrmProductAccessInput = {
  isMaster?: boolean;
  is_master?: boolean;
  forceDemo?: boolean;
  force_demo?: boolean;
  username?: string | null;
  tenantFlags?: TenantProductFlags | null;
  allowedProducts?: string[] | null;
  /** Explicit CRM User Master revoke for this tenant. */
  crmUserEnabled?: boolean | null;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function boolOrNull(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  return null;
}

function productIds(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const out: string[] = [];
  for (let i = 0; i < value.length; i++) {
    const id = String(value[i] == null ? "" : value[i]).trim().toLowerCase();
    if (id) out.push(id);
  }
  return out;
}

function hasProduct(ids: string[] | null | undefined, id: string): boolean {
  if (!ids) return false;
  return ids.indexOf(id) >= 0;
}

function normalizeFlags(value: unknown): TenantProductFlags | null {
  const row = asRecord(value);
  if (!row) return null;
  const crm = boolOrNull(row.crm != null ? row.crm : row.crmEnabled);
  const collections = boolOrNull(row.collections != null ? row.collections : row.collectionsEnabled);
  if (crm == null && collections == null) return null;
  return { crm: crm, collections: collections };
}

/** Reads session.user.allowedProducts from tenant product auth, plus older flag shapes. */
export function readTenantProductFlags(source?: unknown): TenantProductFlags | null {
  const row = asRecord(source);
  if (!row) return null;
  const allowed = productIds(row.allowedProducts);
  if (allowed) {
    return {
      crm: hasProduct(allowed, "crm"),
      collections: hasProduct(allowed, "collections"),
    };
  }
  if (row.productFlags != null) return normalizeFlags(row.productFlags);
  if (row.tenantProductFlags != null) return normalizeFlags(row.tenantProductFlags);
  return normalizeFlags(row);
}

export function readAllowedProducts(source?: unknown): string[] | null {
  const row = asRecord(source);
  if (!row) return null;
  return productIds(row.allowedProducts);
}

/** Master always has CRM. Tenant users follow allowedProducts / explicit crm flag. */
export function canAccessCrmProduct(opts: CrmProductAccessInput): boolean {
  if (
    !canAccessCrmForTenantUser({
      isMaster: opts.isMaster,
      is_master: opts.is_master,
      forceDemo: opts.forceDemo,
      force_demo: opts.force_demo,
      username: opts.username,
      tenantCrm: opts.tenantFlags ? opts.tenantFlags.crm : null,
      allowedProducts: opts.allowedProducts,
      crmUserEnabled: opts.crmUserEnabled,
    })
  ) {
    return false;
  }
  if (
    canAccessProduct(
      {
        isMaster: opts.isMaster,
        is_master: opts.is_master,
        forceDemo: opts.forceDemo,
        force_demo: opts.force_demo,
        username: opts.username,
        allowedProducts: opts.allowedProducts,
      },
      "crm"
    )
  ) {
    return true;
  }
  return !!(opts.tenantFlags && opts.tenantFlags.crm === true);
}
