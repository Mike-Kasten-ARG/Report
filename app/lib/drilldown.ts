// @ts-nocheck
import { formatDate as formatDisplayDate, formatMoneyExact, formatPct, UNAVAILABLE_LABEL } from "./format/display";
import { stampImpliedFilterTenant } from "./tenantQualifiedFilter";

export type DrilldownDash =
  | "invoice"
  | "orders"
  | "quotes"
  | "ar-open"
  | "ar-paid"
  | "ap-open"
  | "ap-paid"
  | "inventory"
  | "purchasing"
  | "returns";

export type DrilldownQuery = {
  metric: string;
  dash?: DrilldownDash;
  year?: string;
  month?: string;
  salesman?: string;
  branch?: string;
  state?: string;
  shipVia?: string;
  shpvia?: string;
  product?: string;
  vendor?: string;
  exceptVendors?: string;
  buyer?: string;
  invoice?: string;
  order?: string;
  quote?: string;
  period?: string;
  cust?: string;
  warehouse?: string;
  writer?: string;
  customer?: string;
  age?: string;
  dueBucket?: string;
  terms?: string;
  overdue?: string;
  discounted?: string;
  paidOnTime?: string;
  gl?: string;
  status?: string;
  payStatus?: string;
  expireDays?: string;
  rank?: string;
  line?: string;
  productLine?: string;
  priceGroup?: string;
  demand?: string;
  valueAnalysis?: string;
  cover?: string;
  week?: string;
  atRisk?: string;
  zeroOh?: string;
  belowCover?: string;
  from?: string;
  to?: string;
  page?: string | number;
  po?: string;
  tenant?: string;
  tenantTag?: string;
  whatIf?: string;
  /** Opt-in Backorder Report line grain (QTY.BO > 0, no SP, $ = QTY.BO × NET.PRICE). */
  bo?: string;
  /** With bo=1, keep only backorder lines whose PO# is blank. */
  nopo?: string;
  voided?: string;
};

export const EXPORT_ROW_MAX = 100000;

export const DRILLDOWN_METRICS = {
  totalRevenue: "Total Revenue",
  invoiceCount: "Invoice Count",
  avgInvoiceValue: "Avg Invoice Value",
  activeCustomers: "Active Customers",
  grossProfit: "Gross Profit %",
  invoices: "Invoices",
  customers: "Customers",
  lines: "Invoice Lines",
  openOrders: "Open Orders",
  openMerchandise: "Open Merchandise $",
  openOrderAmt: "Open Order $",
  openGp: "Open Gross Profit $",
  quoted: "Quoted $",
  quotedGp: "Quoted Gross Profit $",
  quotedGpPct: "Quoted Gross Profit %",
  quoteCount: "# of Quotes",
  quoteFulfilled: "% Quotes Fulfilled",
  quoteExpired: "% Quotes Expired",
  quoteOpen: "% Quotes Open",
  avgQuote: "Average Quote $",
  arOpen: "Open AR Invoices",
  arBalance: "Balance Due",
  arDiscount: "Potential Discount",
  arOverdue: "Overdue Invoices",
  arOverdueAmt: "Overdue Invoice $",
  arOverduePct: "AR % Overdue",
  arPaid: "Invoices Paid",
  arPaidAmt: "$ Paid",
  arPaidOnTime: "AR % Paid on Time",
  arDiscTaken: "Discounts Applied",
  arDpo: "DPO",
  apOpen: "Open AP Invoices",
  apBalance: "Balance Due",
  apDiscount: "Open Discount $",
  apOverdue: "Overdue Invoices",
  apOverdueAmt: "Overdue Invoice $",
  apOverduePct: "% Overdue",
  apPaid: "Invoice Payments Made",
  apPaidAmt: "Paid $",
  apDisc: "Discount $",
  apDso: "Average days to pay",
  invTotalValue: "Total Value",
  invProducts: "Products",
  invOnHand: "Total On Hand",
  demandWindow: "Demand window",
  demandWeek: "Shipped demand",
  avgWeeklyDemand: "Average of Avg Weekly Demand",
  peakWeeklyDemand: "Average of Peak Weekly Demand",
  invRevenue: "Inventory Analysis — Revenue",
  invValue: "Inventory Analysis — On Hand Value",
  invTurns: "Inventory Analysis — Turnover",
  gmroi: "GMROI (annualized)",
  periodGmroi: "12-week GMROI",
  invGmPct: "Gross margin %",
  invDio: "Days inventory",
  invCogsTurns: "COGS turns (annualized)",
  cover: "Weeks of cover",
  atRiskSkus: "SKUs at risk",
  shortValue: "$ of gap",
  shortQty: "Units short",
  aItemWeeksCover: "A-item weeks of cover",
  zeroOh: "Zero on-hand with demand",
  belowCover: "Below 4 weeks of cover",
  cells: "Warehouse stock",
  poOpenCount: "Open POs",
  poOpenValue: "Open PO $",
  poOrderedYtd: "Ordered $",
  poReceivedYtd: "Received $",
  poLinesComplete: "PO lines",
  poOverdue: "Late inbound",
  poReceipts: "Receipts",
  poLateInbound: "Late inbound",
  returnSales: "Return $",
  returnLines: "Return lines",
  returnQty: "Return qty",
  returnGp: "Return GP $",
  returnRate: "Returns % of sales",
  grossSales: "Gross sales $",
  voided: "Voided Orders",
} as const;

export function drilldownPath(dash?: string | null) {
  if (dash === "orders" || dash === "quotes") return "/open-order-dash/drilldown";
  if (dash === "ar-open" || dash === "ar-paid" || dash === "ap-open" || dash === "ap-paid") return "/ar-ap-dash/drilldown";
  if (dash === "inventory") return "/inventory-dash/drilldown";
  if (dash === "purchasing") return "/purchasing-dash/drilldown";
  if (dash === "returns") return "/returns-dash/drilldown";
  return "/invoice-dash/drilldown";
}

export function buildDrilldownHref(q: DrilldownQuery): string {
  const stamped = stampImpliedFilterTenant(q);
  const params = new URLSearchParams();
  Object.entries(stamped).forEach(([key, value]) => {
    if (value == null) return;
    const text = String(value).trim();
    if (!text || text === "all") return;
    if (key === "dash" && text === "invoice") return;
    params.set(key, text);
  });
  const path = drilldownPath(q.dash);
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

export function formatMoney(n: number | null | undefined) {
  return formatMoneyExact(n, "signed", "$0.00");
}

/** Tile totals: missing/unavailable stay blank, genuine zero stays $0.00. */
export function formatDrilldownTotal(format: string | undefined, value: unknown) {
  if (value == null || value === "") return UNAVAILABLE_LABEL;
  if (format === "number") return Number(value).toLocaleString("en-US");
  if (format === "pct") return formatPct(value, { empty: UNAVAILABLE_LABEL });
  return formatMoneyExact(value, "signed", UNAVAILABLE_LABEL);
}

/** Purchasing Line count / POs tiles: unloaded feed stays Not available, never 0. */
export function formatPurchasingDrilldownCount(
  value: unknown,
  fallback: number,
  feedLoaded: boolean | undefined
) {
  if (feedLoaded === false) return formatDrilldownTotal("number", value);
  return formatDrilldownTotal("number", value == null || value === "" ? fallback : value);
}

export function formatDate(value: unknown) {
  if (value == null || value === "") return "";
  return formatDisplayDate(value, "");
}

export function emptyToNull(value: string | null | undefined) {
  const text = (value || "").trim();
  return text && text !== "all" ? text : null;
}
