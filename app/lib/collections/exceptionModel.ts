/**
 * Collections disputes + exceptions.
 * Status set matches Collections PTP language (open / cancelled) plus in-review
 * and resolved for items that are not normal late payment.
 */

import { invoiceIdsFromDb, parseInvoiceIds } from "./promiseModel";

export const EXCEPTION_TYPES = [
  "invoice_dispute",
  "short_pay",
  "unapplied_cash",
  "missing_pod",
  "pricing",
  "tax",
  "account_hold",
] as const;
export type ExceptionType = (typeof EXCEPTION_TYPES)[number];

export const EXCEPTION_STATUSES = ["open", "in_review", "resolved", "cancelled"] as const;
export type ExceptionStatus = (typeof EXCEPTION_STATUSES)[number];

export const ACTIVE_EXCEPTION_STATUSES = ["open", "in_review"] as const;
export type ActiveExceptionStatus = (typeof ACTIVE_EXCEPTION_STATUSES)[number];

export const DEFAULT_EXCEPTION_STATUS: ExceptionStatus = "open";

const TYPE_ALIASES: Record<string, ExceptionType> = {
  invoice_dispute: "invoice_dispute",
  dispute: "invoice_dispute",
  disputed: "invoice_dispute",
  invoice_disputes: "invoice_dispute",
  invoicedispute: "invoice_dispute",
  short_pay: "short_pay",
  shortpay: "short_pay",
  short: "short_pay",
  short_paid: "short_pay",
  unapplied_cash: "unapplied_cash",
  unapplied: "unapplied_cash",
  unappliedcash: "unapplied_cash",
  cash: "unapplied_cash",
  missing_pod: "missing_pod",
  pod: "missing_pod",
  missingpod: "missing_pod",
  proof_of_delivery: "missing_pod",
  proofofdelivery: "missing_pod",
  pricing: "pricing",
  price: "pricing",
  pricing_problem: "pricing",
  pricingproblem: "pricing",
  tax: "tax",
  tax_issue: "tax",
  taxissue: "tax",
  taxes: "tax",
  account_hold: "account_hold",
  hold: "account_hold",
  accounthold: "account_hold",
  credit_hold: "account_hold",
  credithold: "account_hold",
};

const STATUS_ALIASES: Record<string, ExceptionStatus> = {
  open: "open",
  pending: "open",
  new: "open",
  in_review: "in_review",
  inreview: "in_review",
  review: "in_review",
  reviewing: "in_review",
  resolved: "resolved",
  clear: "resolved",
  cleared: "resolved",
  closed: "resolved",
  done: "resolved",
  cancelled: "cancelled",
  canceled: "cancelled",
  void: "cancelled",
};

function normalizeKey(value: unknown): string {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

export function parseExceptionType(value: unknown, fallback?: ExceptionType | null): ExceptionType | null {
  const raw = normalizeKey(value);
  if (TYPE_ALIASES[raw]) return TYPE_ALIASES[raw];
  for (let i = 0; i < EXCEPTION_TYPES.length; i++) {
    if (EXCEPTION_TYPES[i] === raw) return EXCEPTION_TYPES[i];
  }
  return fallback === undefined ? null : fallback;
}

export function requireExceptionType(value: unknown): ExceptionType {
  const parsed = parseExceptionType(value);
  if (!parsed) {
    throw new Error(
      "exceptionType is required (invoice_dispute, short_pay, unapplied_cash, missing_pod, pricing, tax, account_hold)"
    );
  }
  return parsed;
}

export function parseExceptionStatus(value: unknown, fallback: ExceptionStatus = DEFAULT_EXCEPTION_STATUS): ExceptionStatus {
  const raw = normalizeKey(value);
  if (STATUS_ALIASES[raw]) return STATUS_ALIASES[raw];
  for (let i = 0; i < EXCEPTION_STATUSES.length; i++) {
    if (EXCEPTION_STATUSES[i] === raw) return EXCEPTION_STATUSES[i];
  }
  return fallback;
}

export function parseExceptionStatusFilter(value: unknown): ExceptionStatus | "active" | null {
  const raw = normalizeKey(value);
  if (!raw || raw === "all") return null;
  if (raw === "active" || raw === "open_active") return "active";
  return parseExceptionStatus(raw);
}

export function isActiveExceptionStatus(status: unknown): boolean {
  const st = parseExceptionStatus(status);
  return st === "open" || st === "in_review";
}

export function exceptionExcludesFromAging(status: unknown): boolean {
  return isActiveExceptionStatus(status);
}

export function exceptionExcludesFromChase(status: unknown): boolean {
  return isActiveExceptionStatus(status);
}

export function exceptionTypeLabel(value: unknown): string {
  const type = parseExceptionType(value);
  if (type === "invoice_dispute") return "Invoice dispute";
  if (type === "short_pay") return "Short pay";
  if (type === "unapplied_cash") return "Unapplied cash";
  if (type === "missing_pod") return "Missing POD";
  if (type === "pricing") return "Pricing problem";
  if (type === "tax") return "Tax issue";
  if (type === "account_hold") return "Account hold";
  return "Exception";
}

export function exceptionStatusLabel(value: unknown): string {
  const st = parseExceptionStatus(value);
  if (st === "in_review") return "In review";
  if (st === "resolved") return "Resolved";
  if (st === "cancelled") return "Cancelled";
  return "Open";
}

export function exceptionInvoiceIds(invoiceIds: unknown, invoiceNum?: unknown): string[] {
  return parseInvoiceIds(invoiceIds, invoiceNum);
}

export function exceptionInvoiceIdsFromDb(invoiceIds: unknown, invoiceNum?: unknown): string[] {
  return invoiceIdsFromDb(invoiceIds, invoiceNum);
}
