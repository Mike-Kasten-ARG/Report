// @ts-nocheck
import { DRILLDOWN_METRICS, EXPORT_ROW_MAX, emptyToNull } from "./drilldown";
import { loadReturnLines } from "./returnsLib";
import { parseReturnsQuery } from "./returnsQuery";
import { resolveCompanyTag } from "./auth/sessionTenant";
import { resolveDemoReturnsQuery } from "./demo/resolveIdentityFilter";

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
  const data = await loadReturnLines(q, { allRows: options && options.allRows, limit: options && options.allRows ? EXPORT_ROW_MAX : 400 });
  const columns = [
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
  const totalRows = data.rows.length;
  const sliced =
    options && options.allRows ? data.rows : data.rows.slice(page * pageSize, page * pageSize + pageSize);
  return {
    title: DRILLDOWN_METRICS[metric as keyof typeof DRILLDOWN_METRICS] || "Return lines",
    columns,
    rows: sliced,
    page,
    pageSize,
    totalRows,
  };
}
