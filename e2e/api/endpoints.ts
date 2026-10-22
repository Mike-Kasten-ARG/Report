import type { E2eUserKey } from "../env";
import type { EndpointContract } from "./sum";
import { ABS_PER_TENANT_SKIP, NOT_SUMMABLE_TOP12 } from "./sum";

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
    arrays: [
      {
        path: "adjustments",
        groupBy: "label",
        additive: ["value"],
        op: "abs-per-tenant",
        signedField: "signed",
        skipReason:
          ABS_PER_TENANT_SKIP +
          " — AR Paid label breakdowns apply Math.abs per tenant in the presented JSON; signed parts are not exposed (combined 4361.41 vs cpg 4461.10 must not false-fail)",
      },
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
      {
        path: "paidTotal",
        op: "sum",
        skipSum: true,
        skipReason: NOT_SUMMABLE_TOP12 + " — /api/ap/paid paidTotal is the top-12 vendor slice, not the tenant total",
      },
    ],
  },
  {
    path: "/api/monthly-revenue",
    fields: [],
    arrays: [{ path: "", groupBy: "month", additive: ["revenue", "orders"] }],
  },
  {
    path: "/api/gl/cash-flow",
    fields: [
      { path: "beginCash", op: "sum" },
      { path: "endCash", op: "sum" },
      { path: "operating", op: "sum" },
      { path: "investing", op: "sum" },
      { path: "financing", op: "sum" },
    ],
    cashFlowZeroGuard: true,
  },
];

export function addSumEndpoints(entries: EndpointContract[]): void {
  const list = Array.isArray(entries) ? entries : [];
  for (let i = 0; i < list.length; i++) SUM_ENDPOINTS.push(list[i]);
}

export function isGlSumPath(path: string): boolean {
  const p = String(path || "");
  return p === "/api/gl" || p.indexOf("/api/gl/") === 0;
}

/** Rep-locked users cannot read GL; drop those contracts for sales_code. */
export function sumEndpointsForUser(user: E2eUserKey, endpoints?: EndpointContract[]): EndpointContract[] {
  const list = endpoints || SUM_ENDPOINTS;
  if (user !== "sales_code") return list.slice();
  const out: EndpointContract[] = [];
  for (let i = 0; i < list.length; i++) {
    if (isGlSumPath(list[i].path)) continue;
    out.push(list[i]);
  }
  return out;
}
