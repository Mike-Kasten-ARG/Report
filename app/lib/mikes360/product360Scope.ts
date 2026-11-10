/**
 * Product 360 tenant lock.
 *
 * Combined Ask used to pass companyTag=null, and the loader's
 * `(${companyTag} IS NULL OR tenant_id = companyTag)` then read every tenant.
 * Resolve the session's scope tags here, intersect a client tag:SKU, and never
 * fall open. A selected tenant (Masters included) never widens to other
 * memberships. Out-of-scope tags become a mismatch sentinel that matches no
 * warehouse row.
 */

import { TenantAuthError } from "../auth/sessionTenant";
import { nteTenantInSql } from "../tenant-scope";
import {
  ALL_TENANTS_SELECTION,
  PICK_ONE_TENANT,
  PICK_ONE_TENANT_STATUS,
} from "../tenantScopeConstants";
import { splitTenantQualifiedFilter } from "../tenantQualifiedFilter";

export const PRODUCT_360_TENANT_MISMATCH = "__tenant_mismatch__";

export type Product360ScopeLike = {
  tenantTags?: string[] | null;
};

export type Product360TenantQuery = {
  product: string;
  productTenant: string;
  tenantTags: string[];
  companyTag: string | null;
  mismatch: boolean;
};

function trim(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function tagInList(tags: string[], wanted: string): string | null {
  const needle = trim(wanted).toLowerCase();
  if (!needle) return null;
  for (let i = 0; i < tags.length; i++) {
    if (trim(tags[i]).toLowerCase() === needle) return tags[i];
  }
  return null;
}

export function selectedProduct360CompanyTag(companyTag?: string | null): string {
  const tag = trim(companyTag);
  if (!tag || tag.toLowerCase() === ALL_TENANTS_SELECTION) return "";
  return tag;
}

function scopeTags(scope?: Product360ScopeLike | null): string[] {
  const raw = scope && Array.isArray(scope.tenantTags) ? scope.tenantTags : [];
  const out: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const tag = trim(raw[i]);
    if (tag) out.push(tag);
  }
  return out;
}

function mismatchQuery(product: string, productTenant: string): Product360TenantQuery {
  nteTenantInSql("d", "${tenantTags}");
  return {
    product: product,
    productTenant: productTenant,
    tenantTags: [PRODUCT_360_TENANT_MISMATCH],
    companyTag: null,
    mismatch: true,
  };
}

/** Allowed NTE tags for this Product 360 call. Never empty; never all-tenants. */
export function resolveProduct360TenantQuery(opts: {
  companyTag?: string | null;
  tenantScope?: Product360ScopeLike | null;
  product?: string | null;
  productTenant?: string | null;
}): Product360TenantQuery {
  const parts = splitTenantQualifiedFilter(opts.product);
  const product = parts.value || "";
  const productTenant = trim(opts.productTenant) || parts.tenant;
  const scoped = scopeTags(opts.tenantScope);
  const selected = selectedProduct360CompanyTag(opts.companyTag);

  let allowed: string[] = [];
  if (selected) {
    if (scoped.length) {
      const match = tagInList(scoped, selected);
      if (!match) return mismatchQuery(product, productTenant);
      allowed = [match];
    } else {
      allowed = [selected];
    }
  } else if (scoped.length) {
    allowed = scoped.slice();
  }

  if (!allowed.length) {
    throw new TenantAuthError(PICK_ONE_TENANT_STATUS, PICK_ONE_TENANT);
  }

  nteTenantInSql("d", "${tenantTags}");
  if (productTenant) {
    const match = tagInList(allowed, productTenant);
    if (!match) return mismatchQuery(product, productTenant);
    return {
      product: product,
      productTenant: productTenant,
      tenantTags: [match],
      companyTag: match,
      mismatch: false,
    };
  }

  const single = allowed.length === 1 ? allowed[0] : null;
  return {
    product: product,
    productTenant: "",
    tenantTags: allowed,
    companyTag: single,
    mismatch: false,
  };
}
