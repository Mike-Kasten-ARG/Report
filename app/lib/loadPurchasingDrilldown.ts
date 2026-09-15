// @ts-nocheck
import { DRILLDOWN_METRICS, EXPORT_ROW_MAX, emptyToNull } from "./drilldown";
import { loadLateInbound, loadOpenPos, loadReceipts } from "./purchasingLib";
import { OPEN_ROW_MAX, parsePurchasingQuery } from "./purchasingQuery";
import { resolveCompanyTag } from "./auth/sessionTenant";

export async function loadPurchasingDrilldown(request: Request, options?: { allRows?: boolean }) {
  const companyTag = await resolveCompanyTag(request);
  const q = Object.assign({}, parsePurchasingQuery(request), { companyTag: companyTag });
  const metric = emptyToNull(new URL(request.url).searchParams.get("metric")) || "poOpenCount";
  const page = Math.max(0, parseInt(new URL(request.url).searchParams.get("page") || "0", 10) || 0);
  const pageSize = 50;
  const limit = options && options.allRows ? EXPORT_ROW_MAX : OPEN_ROW_MAX;
  let packed: any = { rows: [], columns: [] };
  if (metric === "poReceipts" || metric === "poReceivedYtd") {
    const data = await loadReceipts(q);
    packed = {
      columns: [
        { key: "recDate", label: "Date", format: "date" },
        { key: "poNum", label: "PO" },
        { key: "rcvngNum", label: "Rcvng#" },
        { key: "prod", label: "Product" },
        { key: "qty", label: "Qty", format: "number" },
        { key: "ext", label: "Extended $", format: "money" },
        { key: "vendor", label: "Vendor" },
        { key: "branch", label: "Branch" },
        { key: "whse", label: "Whse" },
        { key: "apInvoice", label: "AP invoice" },
      ],
      rows: data.rows,
    };
  } else if (metric === "poLateInbound" || metric === "poOverdue") {
    const data = await loadLateInbound(q);
    packed = {
      columns: [
        { key: "poNum", label: "PO" },
        { key: "vendor", label: "Vendor" },
        { key: "dueDate", label: "Due", format: "date" },
        { key: "openValue", label: "Open $", format: "money" },
        { key: "qtyOpen", label: "Qty open", format: "number" },
        { key: "ageDays", label: "Age", format: "number" },
        { key: "status", label: "Status" },
      ],
      rows: data.rows,
    };
  } else {
    const data = await loadOpenPos(q);
    packed = {
      columns: [
        { key: "poNum", label: "PO" },
        { key: "vendor", label: "Vendor" },
        { key: "buyer", label: "Buyer" },
        { key: "branch", label: "Branch" },
        { key: "whse", label: "Whse" },
        { key: "poDate", label: "PO date", format: "date" },
        { key: "totalValue", label: "Total $", format: "money" },
        { key: "openValue", label: "Open $", format: "money" },
        { key: "status", label: "Status" },
        { key: "ageDays", label: "Age", format: "number" },
      ],
      rows: data.rows,
    };
  }
  const totalRows = packed.rows.length;
  const sliced =
    options && options.allRows
      ? packed.rows.slice(0, limit)
      : packed.rows.slice(page * pageSize, page * pageSize + pageSize);
  return {
    title: DRILLDOWN_METRICS[metric as keyof typeof DRILLDOWN_METRICS] || "Purchasing raw data",
    columns: packed.columns,
    rows: sliced,
    page,
    pageSize,
    totalRows,
  };
}
