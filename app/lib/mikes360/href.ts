/**
 * Mike's 360 deep links with sidebar filters pre-filled.
 * Customer identity still uses customerHref (Collections/CRM contract).
 * Brief / Invoice chrome should call mikes360Href so year/month/salesman/branch travel too.
 */

import { dashHref } from "../dashHref";
import { customer360Id } from "./customerHref";

export type Mikes360HrefKind = "customer" | "vendor" | "salesman" | "product" | "product-line";

export type Mikes360HrefFilters = {
  year?: string | number | null;
  month?: string | number | null;
  salesman?: string | null;
  branch?: string | null;
  productLine?: string | null;
  priceGroup?: string | null;
  customer?: string | null;
  vendor?: string | null;
  product?: string | null;
  tenant?: string | null;
  tenantId?: string | null;
  companyTag?: string | null;
};

export const MIKES_360_LABELS: Record<Mikes360HrefKind, string> = {
  customer: "Customer 360",
  vendor: "Vendor 360",
  salesman: "Salesman 360",
  product: "Product 360",
  "product-line": "Product Line 360",
};

function cleanEntity(value: string | null | undefined) {
  const text = String(value == null ? "" : value).trim();
  if (!text) return "";
  if (text.toLowerCase() === "all" || text.toLowerCase() === "unknown") return "";
  return text;
}

/** Product Line 360 only opens when a single line is selected (not a csv mix). */
export function singleProductLine(value: string | null | undefined) {
  const text = cleanEntity(value);
  if (!text || text.indexOf(",") >= 0) return "";
  return text;
}

function chromeFilters(filters?: Mikes360HrefFilters | null) {
  const src = filters || {};
  return {
    year: src.year,
    month: src.month,
    salesman: src.salesman,
    branch: src.branch,
    productLine: src.productLine,
    priceGroup: src.priceGroup,
    tenant: src.tenant || src.tenantId || src.companyTag,
  };
}

export function mikes360Href(
  kind: Mikes360HrefKind,
  entity?: string | null,
  filters?: Mikes360HrefFilters | null
) {
  const chrome = chromeFilters(filters);
  if (kind === "customer") {
    const id = customer360Id(entity || (filters && filters.customer));
    return dashHref("/mikes-360/customer", chrome, id ? { customer: id } : undefined);
  }
  if (kind === "vendor") {
    const id = cleanEntity(entity || (filters && filters.vendor));
    return dashHref("/mikes-360/vendor", chrome, id ? { vendor: id } : undefined);
  }
  if (kind === "salesman") {
    const id = cleanEntity(entity || (filters && filters.salesman));
    return dashHref(
      "/mikes-360/salesman",
      {
        year: chrome.year,
        month: chrome.month,
        branch: chrome.branch,
        productLine: chrome.productLine,
        priceGroup: chrome.priceGroup,
        tenant: chrome.tenant,
      },
      id ? { salesman: id } : undefined
    );
  }
  if (kind === "product") {
    const id = cleanEntity(entity || (filters && filters.product));
    return dashHref("/mikes-360/product", chrome, id ? { product: id } : undefined);
  }
  const line = singleProductLine(entity || (filters && filters.productLine));
  return dashHref(
    "/mikes-360/product-line",
    {
      year: chrome.year,
      month: chrome.month,
      salesman: chrome.salesman,
      branch: chrome.branch,
      priceGroup: chrome.priceGroup,
      tenant: chrome.tenant,
    },
    line ? { productLine: line } : undefined
  );
}
