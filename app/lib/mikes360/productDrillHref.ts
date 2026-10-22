import { dashHref } from "../dashHref";

/** Invoice-line drill for one SKU, bounded to the card's YTD or LYTD window. */
export function product360SalesDrillHref(
  filters: {
    year?: unknown;
    month?: unknown;
    salesman?: unknown;
    branch?: unknown;
    productLine?: unknown;
    priceGroup?: unknown;
    tenant?: unknown;
  },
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
