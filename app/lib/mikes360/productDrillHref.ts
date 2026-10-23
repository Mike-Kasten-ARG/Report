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

/** Invoice-line drill for one SKU, bounded to the card's YTD or LYTD window. */
export function product360SalesDrillHref(
  filters: Product360HrefFilters,
  product: string,
  from: string,
  to: string
) {
  return dashHref("/invoice-dash/drilldown", filters, {
    metric: "lines",
    product: product,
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
    product: product,
    from: from,
    to: to,
  });
}

/** Open Orders for one SKU. Destination reads `product` into its filter state. */
export function product360OrdersHref(filters: Product360HrefFilters, product: string) {
  return dashHref("/open-order-dash/orders", filters, {
    product: product,
  });
}
