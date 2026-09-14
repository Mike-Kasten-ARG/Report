export type DrilldownQuery = {
  metric: string;
  year?: string;
  month?: string;
  salesman?: string;
  branch?: string;
  state?: string;
  shipVia?: string;
  product?: string;
  vendor?: string;
  invoice?: string;
  period?: string;
  cust?: string;
  from?: string;
  page?: string | number;
};

export const DRILLDOWN_METRICS = {
  totalRevenue: "Total Revenue",
  invoiceCount: "Invoice Count",
  avgInvoiceValue: "Avg Invoice Value",
  activeCustomers: "Active Customers",
  grossProfit: "Gross Profit %",
  invoices: "Invoices",
  customers: "Customers",
  lines: "Invoice Lines",
} as const;

export function buildDrilldownHref(q: DrilldownQuery): string {
  const params = new URLSearchParams();
  Object.entries(q).forEach(([key, value]) => {
    if (value == null) return;
    const text = String(value).trim();
    if (!text || text === "all") return;
    params.set(key, text);
  });
  const qs = params.toString();
  return qs ? `/invoice-dash/drilldown?${qs}` : "/invoice-dash/drilldown";
}

export function formatMoney(n: number | null | undefined) {
  if (n == null || Number.isNaN(Number(n))) return "$0.00";
  return "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatDate(value: unknown) {
  if (value == null || value === "") return "";
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return text;
  return date.toISOString().slice(0, 10);
}
