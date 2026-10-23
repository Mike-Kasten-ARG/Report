/**
 * Incoming SKU / product filter from Product 360 (and inventory `prod`).
 *
 * URL: `product=BX122` (also reads `prod`). Combined/All may send a
 * tenant-qualified token (`cpg:BX122` / `bf:BX122`); a bare SKU matches
 * that code in every tenant. Salesman lock is applied separately.
 */

import { splitTenantQualifiedFilter } from "./tenantQualifiedFilter";

function emptyToNull(value: string | null | undefined) {
  const text = String(value == null ? "" : value).trim();
  return text && text.toLowerCase() !== "all" ? text : null;
}

export type ProductFilter = {
  /** Inform PROD code, or null when unset. */
  product: string | null;
  /** Tenant tag when the URL used `tag:SKU`; empty means every tenant. */
  productTenant: string;
};

/** SQL sentinel: a `tag:SKU` that disagrees with the session tenant matches nothing. */
export const PRODUCT_TENANT_MISMATCH = "__tenant_mismatch__";

/** Split `tag:SKU` / `tag|SKU` / bare SKU. Tag case is preserved; compare with resolveProductCompanyTag. */
export function parseProductToken(raw: string | null | undefined): ProductFilter {
  const parts = splitTenantQualifiedFilter(emptyToNull(raw));
  return { product: parts.value, productTenant: parts.tenant };
}

export function parseProductFilter(searchParams: {
  get(name: string): string | null;
}): ProductFilter {
  return parseProductToken(searchParams.get("product") || searchParams.get("prod"));
}

/**
 * Intersect the session tenant with a `tag:SKU` tenant. Tags compare
 * case-insensitively (`yb` / `YB`). A mismatch narrows to empty, never widens.
 */
export function resolveProductCompanyTag(
  companyTag: string | null | undefined,
  productTenant: string | null | undefined
): string | null {
  const tag = String(productTenant || "").trim();
  if (!tag) return companyTag == null ? null : String(companyTag);
  const scoped = String(companyTag || "").trim();
  if (!scoped || scoped.toLowerCase() === "all") return tag.toLowerCase();
  if (scoped.toLowerCase() === tag.toLowerCase()) return scoped;
  return PRODUCT_TENANT_MISMATCH;
}

/** SKU-scoped drills must not rewrite a mismatched tag (`cpg:BX122`) onto the session tenant. */
export function product360SkuHrefsAllowed(
  companyTag: string | null | undefined,
  productTenant: string | null | undefined
): boolean {
  return resolveProductCompanyTag(companyTag, productTenant) !== PRODUCT_TENANT_MISMATCH;
}

export function parseProductFilterFromRequest(request: Request): ProductFilter {
  return parseProductFilter(new URL(request.url).searchParams);
}

/** Drop SKU params so a chip/clear control returns to the unfiltered view. */
export function clearProductFilterParams(params: URLSearchParams) {
  params.delete("product");
  params.delete("prod");
  return params;
}

/**
 * When a `tag:SKU` token is the only tenant hint (URL tenant is All / empty),
 * the destination sidebar should show that tenant.
 */
export function sidebarTenantFromSearch(opts: {
  urlTenant?: string | null;
  productTenant?: string | null;
}): string {
  const url = String((opts && opts.urlTenant) || "").trim();
  if (url && url.toLowerCase() !== "all") return url;
  const skuTenant = String((opts && opts.productTenant) || "").trim();
  if (skuTenant) return skuTenant;
  return url;
}
