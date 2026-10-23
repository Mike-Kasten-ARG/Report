import { dashHref } from "../dashHref";

type Product360HrefFilters = {
  year?: unknown;
  month?: unknown;
  salesman?: unknown;
  branch?: unknown;
  productLine?: unknown;
  priceGroup?: unknown;
  tenant?: unknown;
};

/** Combined / selected-tenant pages send `tag:SKU` so destinations stay tenant-correct. */
export function tenantQualifiedSku(filters: Product360HrefFilters | null | undefined, product: string) {
  const sku = String(product || "").trim();
  if (!sku) return sku;
  if (sku.indexOf(":") >= 0 || sku.indexOf("|") >= 0) return sku;
  const tenant = String((filters && filters.tenant) || "").trim();
  if (!tenant || tenant.toLowerCase() === "all") return sku;
  return tenant + ":" + sku;
}

/** Invoice-line drill for one SKU, bounded to the card's YTD or LYTD window. */
export function product360SalesDrillHref(
  filters: Product360HrefFilters,
  product: string,
  from: string,
  to: string
) {
  return dashHref("/invoice-dash/drilldown", filters, {
    metric: "lines",
    product: tenantQualifiedSku(filters, product),
    from: from,
    to: to,
  });
}

/** Margin Report for one SKU. Destination reads `product` into its filter state. */
export function product360MarginHref(
  filters: Product360HrefFilters,
  product: string,
  from: string,
  to: string
) {
  return dashHref("/invoice-dash/margin", filters, {
    product: tenantQualifiedSku(filters, product),
    from: from,
    to: to,
  });
}

/** Open Orders for one SKU. Destination reads `product` into its filter state. */
export function product360OrdersHref(filters: Product360HrefFilters, product: string) {
  return dashHref("/open-order-dash/orders", filters, {
    product: tenantQualifiedSku(filters, product),
  });
}

/** Inventory pages read `prod`. Combined / selected-tenant pages send `tag:SKU`. */
export function product360InventoryHref(
  filters: Product360HrefFilters,
  product: string,
  path: "/inventory-dash/overview" | "/inventory-dash/gmroi" | "/inventory-dash/shorts"
) {
  return dashHref(path, filters, {
    prod: tenantQualifiedSku(filters, product),
  });
}

/** Returns products page for one SKU. */
export function product360ReturnsHref(filters: Product360HrefFilters, product: string) {
  return dashHref("/returns-dash/products", filters, {
    product: tenantQualifiedSku(filters, product),
  });
}
