import { withRowTenant } from "./combinedChartLabel";
import { buildDrilldownHref, type DrilldownDash, type DrilldownQuery } from "./drilldown";

export type RowDrilldownData = {
  grain?: string | null;
  dash?: string | null;
};

/** Invoice / AR / order table row → next drill query. Combined rows stamp tenant=. */
export function rowDrilldownQuery(
  data: RowDrilldownData | null | undefined,
  row: { tenant?: unknown; tenantTag?: unknown; [key: string]: unknown } | null | undefined
): DrilldownQuery | null {
  if (!row) return null;
  const grain = data && data.grain;
  const dash = (data && data.dash) || "invoice";
  let query: DrilldownQuery | null = null;
  if (dash === "inventory" && grain !== "cells" && row.prod) {
    query = { dash: "inventory", metric: "cells", product: String(row.prod) };
  } else if (dash === "orders" && grain === "headers" && row.orderNum) {
    query = { dash: "orders", metric: "lines", order: String(row.orderNum) };
  } else if (dash === "quotes" && grain === "headers" && row.quoteNum) {
    query = { dash: "quotes", metric: "lines", order: String(row.quoteNum) };
  } else if (grain === "customers" && row.custNum) {
    query = { metric: "invoices", cust: String(row.custNum) };
  } else if (grain === "invoices" && row.invoiceNum) {
    query = { metric: "lines", invoice: String(row.invoiceNum) };
  }
  if (!query) return null;
  if (dash && dash !== "invoice" && !query.dash) {
    query = Object.assign({ dash: dash as DrilldownDash }, query);
  }
  return withRowTenant(query, row);
}

export function rowDrilldownHref(
  data: RowDrilldownData | null | undefined,
  row: { tenant?: unknown; tenantTag?: unknown; [key: string]: unknown } | null | undefined
): string | null {
  const query = rowDrilldownQuery(data, row);
  return query ? buildDrilldownHref(query) : null;
}
