/**
 * Compact account softness for Open Opps / pipeline desk / opp detail.
 *
 * Sales $ YTD vs prior-year YTD only (invoice line EXT). Soft / hard is
 * that sales-dollar move — never a pay metric.
 * Reuses Mike's 360 / CRM Account variance math (not Invoice Dash rollup).
 * Chrome-first: the opp list paints first; this batch is a client slice.
 */

import { crmAccountHref } from "./accountsRoutes";
import { crmOpportunityVarianceApiHref } from "./opportunityRoutes";
import {
  type CustomerVarianceDirection,
  type CustomerVarianceSoftness,
  type CustomerVarianceSoftnessLine,
} from "../mikes360/customerVariance";

export const CRM_OPP_VARIANCE_ID_LIMIT = 40;
export const CRM_OPP_VARIANCE_IDS_PARAM = "ids";

export type OpportunityVarianceStatus = "ok" | "unlinked" | "empty" | "error";

export type OpportunityVarianceSoftness = {
  nteCustomerId: string;
  customer: string;
  customerName: string;
  accountHref: string | null;
  accountVarianceHref: string;
  status: OpportunityVarianceStatus;
  direction: CustomerVarianceDirection | null;
  ytd: number;
  lytd: number;
  delta: number;
  pct: number | null;
  currentKind: "YTD" | "MTD";
  productsDown: number;
  linesDown: number;
  topDownLine: CustomerVarianceSoftnessLine | null;
  headline: string;
  reason: string;
};

export type OpportunityVariancePayload = {
  byNteCustomerId: Record<string, OpportunityVarianceSoftness>;
  currentKind: "YTD" | "MTD";
  truncated: boolean;
  limit: number;
};

function text(value: unknown) {
  return String(value == null ? "" : value).trim();
}

export function uniqueOpportunityCustomerIds(
  opportunities: Array<{ nteCustomerId?: string | null } | null | undefined>,
  limit: number = CRM_OPP_VARIANCE_ID_LIMIT
): { ids: string[]; truncated: boolean } {
  const seen: Record<string, boolean> = {};
  const ids: string[] = [];
  for (let i = 0; i < opportunities.length; i++) {
    const id = text(opportunities[i] && opportunities[i]!.nteCustomerId);
    if (!id || seen[id]) continue;
    seen[id] = true;
    ids.push(id);
  }
  const cap = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : CRM_OPP_VARIANCE_ID_LIMIT;
  if (ids.length > cap) return { ids: ids.slice(0, cap), truncated: true };
  return { ids: ids, truncated: false };
}

export function parseOpportunityVarianceIds(raw?: string | string[] | null): string[] {
  const value = Array.isArray(raw) ? raw.join(",") : text(raw);
  if (!value) return [];
  const parts = value.split(",");
  const seen: Record<string, boolean> = {};
  const out: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    let id = text(parts[i]).replace(/,/g, "");
    try {
      id = decodeURIComponent(id);
    } catch {
      /* keep raw token */
    }
    id = text(id);
    if (!id || seen[id]) continue;
    seen[id] = true;
    out.push(id);
  }
  return out;
}

export function formatSoftnessMoney(value: number | null | undefined): string {
  const n = Number(value);
  if (!Number.isFinite(n) || n === 0) return "$0";
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "+";
  if (abs >= 1000000) return sign + "$" + (abs / 1000000).toFixed(1) + "M";
  if (abs >= 1000) return sign + "$" + (abs / 1000).toFixed(1) + "K";
  return sign + "$" + Math.round(abs).toLocaleString("en-US");
}

export function formatSoftnessPct(pct: number | null | undefined): string {
  if (pct == null || !Number.isFinite(pct)) return "—";
  return (pct > 0 ? "+" : "") + pct.toFixed(1) + "%";
}

export function softnessHeadline(opts: {
  status: OpportunityVarianceStatus;
  direction?: CustomerVarianceDirection | null;
  delta?: number;
  pct?: number | null;
  currentKind?: "YTD" | "MTD";
}): string {
  if (opts.status === "unlinked") return "No invoice link";
  if (opts.status === "empty") return "No " + (opts.currentKind || "YTD") + " invoices";
  if (opts.status === "error") return "Variance unavailable";
  const direction = opts.direction || "flat";
  if (direction === "flat") return "Flat vs prior-year " + (opts.currentKind || "YTD");
  const label = direction === "down" ? "Soft" : "Up";
  return label + " " + formatSoftnessMoney(opts.delta) + " · " + formatSoftnessPct(opts.pct);
}

export function softnessReason(opts: {
  status: OpportunityVarianceStatus;
  currentKind?: "YTD" | "MTD";
  topDownLine?: CustomerVarianceSoftnessLine | null;
}): string {
  if (opts.status === "unlinked") {
    return "Needs an Inform customer link to read invoice lines.";
  }
  if (opts.status === "empty") {
    return "No billed lines in this " + (opts.currentKind || "YTD") + " / prior-year window.";
  }
  if (opts.status === "error") return "Could not load account variance.";
  if (opts.topDownLine && opts.topDownLine.label) {
    return opts.topDownLine.label + " " + formatSoftnessMoney(opts.topDownLine.delta);
  }
  return (opts.currentKind || "YTD") + " vs prior-year " + (opts.currentKind || "YTD");
}

export function buildOpportunityVarianceSoftness(opts: {
  nteCustomerId: string;
  customer?: string;
  customerName?: string;
  status: OpportunityVarianceStatus;
  softness?: CustomerVarianceSoftness | null;
  currentKind?: "YTD" | "MTD";
}): OpportunityVarianceSoftness {
  const nteCustomerId = text(opts.nteCustomerId);
  const softness = opts.softness || null;
  const currentKind = (softness && softness.currentKind) || opts.currentKind || "YTD";
  const status = opts.status;
  const direction = status === "ok" && softness ? softness.direction : null;
  const row: OpportunityVarianceSoftness = {
    nteCustomerId: nteCustomerId,
    customer: text(opts.customer) || (softness && softness.customer) || "",
    customerName: text(opts.customerName) || (softness && softness.customerName) || nteCustomerId,
    accountHref: nteCustomerId ? crmAccountHref(nteCustomerId) : null,
    accountVarianceHref: nteCustomerId ? crmAccountHref(nteCustomerId) : "",
    status: status,
    direction: direction,
    ytd: softness ? softness.ytd : 0,
    lytd: softness ? softness.lytd : 0,
    delta: softness ? softness.delta : 0,
    pct: softness ? softness.pct : null,
    currentKind: currentKind,
    productsDown: softness ? softness.productsDown : 0,
    linesDown: softness ? softness.linesDown : 0,
    topDownLine: softness ? softness.topDownLine : null,
    headline: "",
    reason: "",
  };
  row.headline = softnessHeadline({
    status: status,
    direction: row.direction,
    delta: row.delta,
    pct: row.pct,
    currentKind: row.currentKind,
  });
  row.reason = softnessReason({
    status: status,
    currentKind: row.currentKind,
    topDownLine: row.topDownLine,
  });
  return row;
}

export function emptyOpportunityVariancePayload(currentKind: "YTD" | "MTD" = "YTD"): OpportunityVariancePayload {
  return {
    byNteCustomerId: {},
    currentKind: currentKind,
    truncated: false,
    limit: CRM_OPP_VARIANCE_ID_LIMIT,
  };
}

export function countSoftAccounts(rows: OpportunityVarianceSoftness[]): {
  soft: number;
  up: number;
  flat: number;
  unlinked: number;
} {
  const counts = { soft: 0, up: 0, flat: 0, unlinked: 0 };
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.status === "unlinked") counts.unlinked += 1;
    else if (row.direction === "down") counts.soft += 1;
    else if (row.direction === "up") counts.up += 1;
    else if (row.status === "ok") counts.flat += 1;
  }
  return counts;
}

export { crmOpportunityVarianceApiHref };
