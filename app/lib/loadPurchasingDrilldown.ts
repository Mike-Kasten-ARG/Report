// @ts-nocheck
import { DRILLDOWN_METRICS, EXPORT_ROW_MAX, emptyToNull } from "./drilldown";
import { loadLateInbound, loadOpenPos, loadOrderedPos, loadReceipts } from "./purchasingLib";
import { packReceiptDrilldown } from "./receiptFeed";
import {
  OPEN_ROW_MAX,
  parsePurchasingQuery,
  purchasingPeriodBounds,
  summarizePurchasingRows,
} from "./purchasingQuery";
import { resolveCompanyTag } from "./auth/sessionTenant";
import { resolveDemoPurchasingQuery } from "./purchasingDemoQuery";

function purchasingColumns(kind: "ordered" | "open" | "late" | "receipts") {
  if (kind === "receipts") {
    return [
      { key: "recDate", label: "Date", format: "date", total: false },
      { key: "poNum", label: "PO", total: false },
      { key: "rcvngNum", label: "Rcvng#", total: false },
      { key: "prod", label: "Product", total: false },
      { key: "qty", label: "Qty", format: "number", total: true },
      { key: "ext", label: "Total $", format: "money", total: true },
      { key: "vendor", label: "Vendor", total: false },
      { key: "branch", label: "Branch", total: false },
      { key: "whse", label: "Whse", total: false },
      { key: "apInvoice", label: "AP invoice", total: false },
    ];
  }
  if (kind === "late") {
    return [
      { key: "poNum", label: "PO", total: false },
      { key: "vendor", label: "Vendor", total: false },
      { key: "dueDate", label: "Due", format: "date", total: false },
      { key: "openValue", label: "Open $", format: "money", total: true },
      { key: "qtyOpen", label: "Qty open", format: "number", total: true },
      { key: "ageDays", label: "Age", format: "number", total: false },
      { key: "status", label: "Status", total: false },
    ];
  }
  const amountKey = kind === "ordered" ? "totalValue" : "openValue";
  const amountLabel = kind === "ordered" ? "Total $" : "Open $";
  return [
    { key: "poNum", label: "PO", total: false },
    { key: "vendor", label: "Vendor", total: false },
    { key: "buyer", label: "Buyer", total: false },
    { key: "branch", label: "Branch", total: false },
    { key: "whse", label: "Whse", total: false },
    { key: "poDate", label: "PO date", format: "date", total: false },
    { key: "totalValue", label: "Total $", format: "money", total: kind === "ordered" },
    { key: "openValue", label: "Open $", format: "money", total: kind !== "ordered" },
    { key: "status", label: "Status", total: false },
    { key: "ageDays", label: "Age", format: "number", total: false },
  ].map(function (col) {
    if (col.key === amountKey) return Object.assign({}, col, { label: amountLabel });
    return col;
  });
}

function packPurchasing(kind: "ordered" | "open" | "late" | "receipts", data, amountKey: string, amountLabel: string) {
  const rows = data.rows || [];
  const summary = summarizePurchasingRows(rows, amountKey);
  if (kind === "receipts") {
    const packed = packReceiptDrilldown(data, summary);
    return {
      columns: purchasingColumns(kind),
      rows: rows,
      amountKey: amountKey,
      amountLabel: amountLabel,
      totals: {
        revenue: packed.revenue,
        lineCount: packed.lineCount,
        poCount: packed.poCount,
      },
      feed_loaded: packed.feed_loaded,
      note: packed.note,
    };
  }
  const totals = data.totals || {};
  const sqlAmount = kind === "open" || kind === "late" ? totals.openValue : totals.totalValue;
  const fullTotal = sqlAmount != null ? Number(sqlAmount) : summary.total;
  const fullPos = totals.poCount != null ? Number(totals.poCount) : summary.poCount;
  const lineCount = totals.matching != null ? Number(totals.matching) : summary.lineCount;
  return {
    columns: purchasingColumns(kind),
    rows: rows,
    amountKey: amountKey,
    amountLabel: amountLabel,
    totals: {
      revenue: fullTotal,
      lineCount: lineCount,
      poCount: fullPos,
    },
  };
}

export async function loadPurchasingDrilldown(
  request: Request,
  options?: { allRows?: boolean; salesmanScope?: import("./auth/salesmanFilter").SalesmanScope | null }
) {
  const companyTag = await resolveCompanyTag(request);
  const parsed = parsePurchasingQuery(request, options && options.salesmanScope);
  const q = await resolveDemoPurchasingQuery(Object.assign({}, parsed, { companyTag: companyTag }));
  const metric = emptyToNull(new URL(request.url).searchParams.get("metric")) || "poOpenCount";
  const period = emptyToNull(new URL(request.url).searchParams.get("period")) || q.period;
  const page = Math.max(0, parseInt(new URL(request.url).searchParams.get("page") || "0", 10) || 0);
  const pageSize = 50;
  const limit = options && options.allRows ? EXPORT_ROW_MAX : OPEN_ROW_MAX;
  let packed: any = { rows: [], columns: [], totals: { revenue: 0, lineCount: 0, poCount: 0 }, amountLabel: "Total $" };
  if (metric === "poReceipts" || metric === "poReceivedYtd") {
    const bounds = purchasingPeriodBounds(q, period);
    const receiptQ = Object.assign({}, q, {
      yearInUrl: true,
      startDate: bounds.start,
      endDate: bounds.end,
      kpiStart: bounds.start,
      kpiEnd: bounds.end,
    });
    const data = await loadReceipts(receiptQ);
    packed = packPurchasing("receipts", data, "ext", "Total $");
  } else if (metric === "poLateInbound" || metric === "poOverdue") {
    const data = await loadLateInbound(q);
    packed = packPurchasing("late", data, "openValue", "Open $");
  } else if (metric === "poOrderedYtd") {
    const data = await loadOrderedPos(q);
    packed = packPurchasing("ordered", data, "totalValue", "Total $");
  } else {
    const data = await loadOpenPos(Object.assign({}, q, { yearInUrl: false, po: null }));
    packed = packPurchasing("open", data, "openValue", "Open $");
  }
  const totalRows = packed.totals.lineCount != null ? packed.totals.lineCount : packed.rows.length;
  const sliced =
    options && options.allRows
      ? packed.rows.slice(0, limit)
      : packed.rows.slice(page * pageSize, page * pageSize + pageSize);
  return {
    title: DRILLDOWN_METRICS[metric as keyof typeof DRILLDOWN_METRICS] || "Purchasing raw data",
    dash: "purchasing",
    amountLabel: packed.amountLabel,
    hideGp: true,
    columns: packed.columns,
    rows: sliced,
    page,
    pageSize,
    totalRows,
    totals: packed.totals,
    feed_loaded: packed.feed_loaded,
    note: packed.note,
  };
}
