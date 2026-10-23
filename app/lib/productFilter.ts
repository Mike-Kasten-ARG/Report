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

export function parseProductFilter(searchParams: {
  get(name: string): string | null;
}): ProductFilter {
  const raw = emptyToNull(searchParams.get("product") || searchParams.get("prod"));
  const parts = splitTenantQualifiedFilter(raw);
  return { product: parts.value, productTenant: parts.tenant };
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
