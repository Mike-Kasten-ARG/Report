import type { EndpointContract } from "./sum";

/**
 * Converted combined routes with additive KPI fields.
 * Later batches append contracts for newly converted endpoints.
 */
export const SUM_ENDPOINTS: EndpointContract[] = [
  {
    path: "/api/kpis",
    fields: [
      { path: "totalRevenue", op: "sum" },
      { path: "invoiceCount", op: "sum" },
      { path: "activeCustomers", op: "sum" },
      { path: "currentRevenue", op: "sum" },
      { path: "previousRevenue", op: "sum" },
      { path: "currentInvoices", op: "sum" },
      { path: "previousInvoices", op: "sum" },
      { path: "priorPeriodRevenue", op: "sum" },
      { path: "priorPeriodInvoices", op: "sum" },
      { path: "avgInvoiceValue", op: "ratio", num: "totalRevenue", den: "invoiceCount" },
    ],
    arrays: [{ path: "monthlyRevenue", groupBy: "month", additive: ["revenue", "invoices"] }],
  },
  {
    path: "/api/ar/open",
    fields: [
      { path: "kpis.invoices", op: "sum" },
      { path: "kpis.balance", op: "sum" },
      { path: "kpis.discount", op: "sum" },
      { path: "kpis.overdueInvoices", op: "sum" },
      { path: "kpis.overdueAmt", op: "sum" },
      { path: "kpis.overduePct", op: "ratio", num: "kpis.overdueAmt", den: "kpis.balance", scale: 100 },
    ],
  },
  {
    path: "/api/ar/paid",
    fields: [
      { path: "kpis.invoices", op: "sum" },
      { path: "kpis.paid", op: "sum" },
      { path: "kpis.discount", op: "sum" },
    ],
  },
  {
    path: "/api/ap/open",
    fields: [
      { path: "kpis.invoices", op: "sum" },
      { path: "kpis.balance", op: "sum" },
      { path: "kpis.discount", op: "sum" },
      { path: "kpis.overdueInvoices", op: "sum" },
      { path: "kpis.overdueAmt", op: "sum" },
      { path: "kpis.overduePct", op: "ratio", num: "kpis.overdueAmt", den: "kpis.balance", scale: 100 },
    ],
  },
  {
    path: "/api/ap/paid",
    fields: [
      { path: "kpis.payments", op: "sum" },
      { path: "kpis.paid", op: "sum" },
      { path: "kpis.discount", op: "sum" },
      { path: "paidTotal", op: "sum" },
    ],
  },
  {
    path: "/api/monthly-revenue",
    fields: [],
    arrays: [{ path: "", groupBy: "month", additive: ["revenue", "orders"] }],
  },
];

export function addSumEndpoints(entries: EndpointContract[]): void {
  const list = Array.isArray(entries) ? entries : [];
  for (let i = 0; i < list.length; i++) SUM_ENDPOINTS.push(list[i]);
}
