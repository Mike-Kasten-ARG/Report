// @ts-nocheck
import { DRILLDOWN_METRICS, EXPORT_ROW_MAX, emptyToNull } from "./drilldown";
import { loadReturnLines } from "./returnsLib";
import { numOrNull, parseReturnsQuery } from "./returnsQuery";
import { resolveCompanyTag } from "./auth/sessionTenant";
import { resolveDemoReturnsQuery } from "./demo/resolveIdentityFilter";

export const RETURNS_DRILLDOWN_COLUMNS = [
  { key: "date", label: "Date", format: "date" },
  { key: "invoice", label: "Invoice #" },
  { key: "customer", label: "Customer" },
  { key: "salesman", label: "Salesman" },
  { key: "branch", label: "Branch" },
  { key: "product", label: "Product" },
  { key: "qty", label: "Qty", format: "number" },
  { key: "absQty", label: "Abs qty", format: "number" },
  { key: "sales", label: "Return $", format: "money" },
  { key: "gp", label: "GP $", format: "money" },
];

function finiteOrNull(value: unknown) {
  const n = numOrNull(value);
  return n == null ? null : n;
}

/** Full filtered-set tiles. Never sum the current page; missing SQL totals stay null. */
export function packReturnsDrilldown(
  data: {
    rows?: Array<{ sales?: unknown; gp?: unknown }>;
    totals?: {
      matching?: unknown;
      loaded?: unknown;
      returnSales?: unknown;
      returnGp?: unknown;
      return_sales?: unknown;
      return_gp?: unknown;
    };
  },
  options?: { page?: number; pageSize?: number; allRows?: boolean; title?: string }
) {
  const rows = data && Array.isArray(data.rows) ? data.rows : [];
  const totalsIn = (data && data.totals) || {};
  const matching = finiteOrNull(totalsIn.matching);
  const returnSales = finiteOrNull(
    totalsIn.returnSales != null ? totalsIn.returnSales : totalsIn.return_sales
  );
  const returnGp = finiteOrNull(totalsIn.returnGp != null ? totalsIn.returnGp : totalsIn.return_gp);
  const page = options && options.page ? options.page : 0;
  const pageSize = options && options.pageSize ? options.pageSize : 50;
  const sliced = options && options.allRows ? rows : rows.slice(page * pageSize, page * pageSize + pageSize);
  return {
    title: (options && options.title) || "Return lines",
    dash: "returns",
    amountLabel: "Return $",
    gpLabel: "GP $",
    columns: RETURNS_DRILLDOWN_COLUMNS,
    rows: sliced,
    page,
    pageSize,
    totalRows: rows.length,
    truncated: matching != null && matching > rows.length,
    totals: {
      revenue: returnSales,
      gp: returnGp,
      rows: matching,
    },
  };
}

export async function loadReturnsDrilldown(
  request: Request,
  options?: { allRows?: boolean; salesmanScope?: import("./auth/salesmanFilter").SalesmanScope | null }
) {
  const companyTag = await resolveCompanyTag(request);
  const q = await resolveDemoReturnsQuery(
    Object.assign({}, parseReturnsQuery(request, options && options.salesmanScope), { companyTag: companyTag })
  );
  const metric = emptyToNull(new URL(request.url).searchParams.get("metric")) || "returnSales";
  const page = Math.max(0, parseInt(new URL(request.url).searchParams.get("page") || "0", 10) || 0);
  const pageSize = 50;
  const data = await loadReturnLines(q, {
    allRows: options && options.allRows,
    limit: options && options.allRows ? EXPORT_ROW_MAX : 400,
  });
  return packReturnsDrilldown(data, {
    page,
    pageSize,
    allRows: options && options.allRows,
    title: DRILLDOWN_METRICS[metric as keyof typeof DRILLDOWN_METRICS] || "Return lines",
  });
}
