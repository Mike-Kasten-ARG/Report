/**
 * Collections exception workflow helpers.
 *
 * Active statuses (open / in_review) are not normal late payment.
 * Coder 1 aging population should exclude or flag those invoices.
 * Coder 5 ownership reads counts / open rows / by-customer summaries.
 * This slice does not write aging loaders or collector assignment.
 *
 * Optional DB columns (owner-setup.sql): notes, amount, resolved_at, resolved_by.
 * If any are missing the API degrades — exception still saves on type, status,
 * reason, and invoice tags.
 */

import {
  exceptionStatusLabel,
  exceptionTypeLabel,
  isActiveExceptionStatus,
  parseExceptionStatus,
  parseExceptionType,
  type ExceptionStatus,
  type ExceptionType,
} from "./exceptionModel";

export type ExceptionWorkflowCaps = {
  notes: boolean;
  amount: boolean;
  resolvedAt: boolean;
};

export const MISSING_EXCEPTION_COLUMNS_NOTE =
  "Some exception columns are not installed yet. Disputes still save with type, status, reason, and invoices. Run app/lib/collections/owner-setup.sql as the database owner to add notes, amount, and resolved timestamps.";

export const MISSING_EXCEPTION_TABLE_NOTE =
  "Disputes and exceptions are not installed yet. Promise-to-pay and notes still work. Run app/lib/collections/owner-setup.sql as the database owner to add collection_exceptions.";

export function emptyExceptionWorkflowCaps(): ExceptionWorkflowCaps {
  return { notes: false, amount: false, resolvedAt: false };
}

export function mergeExceptionWorkflowCaps(partial?: Partial<ExceptionWorkflowCaps> | null): ExceptionWorkflowCaps {
  return {
    notes: !!(partial && partial.notes),
    amount: !!(partial && partial.amount),
    resolvedAt: !!(partial && partial.resolvedAt),
  };
}

export function exceptionCapabilitiesNote(caps: ExceptionWorkflowCaps, tablePresent = true): string | null {
  if (!tablePresent) return MISSING_EXCEPTION_TABLE_NOTE;
  if (shouldCacheExceptionWorkflowCaps(caps)) return null;
  return MISSING_EXCEPTION_COLUMNS_NOTE;
}

/** Only cache a complete probe. Incomplete results must re-check after owner SQL lands. */
export function shouldCacheExceptionWorkflowCaps(caps?: ExceptionWorkflowCaps | null): boolean {
  return !!(caps && caps.notes && caps.amount && caps.resolvedAt);
}

export function moneyCents(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}

export function requireExceptionReason(value: unknown): string {
  const reason = String(value == null ? "" : value).trim();
  if (!reason) throw new Error("reason is required");
  if (reason.length > 2000) throw new Error("reason is too long");
  return reason;
}

export function parseExceptionNotes(value: unknown): string {
  const notes = String(value == null ? "" : value).trim();
  if (notes.length > 8000) throw new Error("notes is too long");
  return notes;
}

export function requireExceptionAmount(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new Error("amount must be a number 0 or greater");
  return Math.round(n * 100) / 100;
}

export type ExceptionHistoryKind = "created" | "updated" | "status";

export function exceptionHistoryBody(
  kind: ExceptionHistoryKind,
  opts: {
    exceptionType: unknown;
    status?: unknown;
    reason?: string;
    previousStatus?: unknown;
    invoiceIds?: string[];
  }
): string {
  const typeLabel = exceptionTypeLabel(opts.exceptionType);
  const statusLabel = exceptionStatusLabel(opts.status || "open");
  const invoices =
    Array.isArray(opts.invoiceIds) && opts.invoiceIds.length ? " · " + opts.invoiceIds.join(", ") : "";
  if (kind === "created") {
    return "Exception opened: " + typeLabel + " · " + statusLabel + invoices + ". " + String(opts.reason || "").trim();
  }
  if (kind === "status") {
    const from = opts.previousStatus != null ? exceptionStatusLabel(opts.previousStatus) + " → " : "";
    return "Exception marked " + from + statusLabel + ": " + typeLabel + invoices + ".";
  }
  return "Exception updated: " + typeLabel + " · " + statusLabel + invoices + ".";
}

export function resolvedTimestampNeeded(status: ExceptionStatus, previous?: ExceptionStatus | null): boolean {
  const nowResolved = status === "resolved" || status === "cancelled";
  const wasResolved = previous === "resolved" || previous === "cancelled";
  return nowResolved && !wasResolved;
}

export function shouldClearResolvedAt(status: ExceptionStatus, previous?: ExceptionStatus | null): boolean {
  const nowActive = isActiveExceptionStatus(status);
  const wasResolved = previous === "resolved" || previous === "cancelled";
  return nowActive && !!wasResolved;
}

export type ExceptionScope = {
  customerId: string;
  invoiceNum?: string | null;
  invoiceIds?: string[];
};

export function exceptionAppliesToInvoice(
  exception: ExceptionScope & { status?: unknown },
  invoice: { invoiceNum?: string | null; customerKey?: string; customerId?: string }
): boolean {
  if (exception.status != null && !isActiveExceptionStatus(exception.status)) return false;
  const customer = String(invoice.customerKey || invoice.customerId || "").trim();
  if (!customer || customer !== String(exception.customerId || "").trim()) return false;
  const ids = Array.isArray(exception.invoiceIds) ? exception.invoiceIds : [];
  const invoiceNum = String(exception.invoiceNum || "").trim();
  if (!ids.length && !invoiceNum) return true;
  const target = String(invoice.invoiceNum || "").trim();
  if (!target) return true;
  if (invoiceNum && invoiceNum === target) return true;
  for (let i = 0; i < ids.length; i++) {
    if (ids[i] === target) return true;
  }
  return false;
}

export type ExceptionAgingFlag = {
  invoiceNum: string;
  customerKey: string;
  excludeFromAging: boolean;
  excludeFromChase: boolean;
  openExceptionCount: number;
  exceptionTypes: ExceptionType[];
};

export function flagInvoiceForExceptions<T extends { invoiceNum?: string | null; customerKey?: string; customerId?: string }>(
  invoice: T,
  exceptions: Array<
    ExceptionScope & {
      status?: unknown;
      exceptionType?: unknown;
    }
  >
): ExceptionAgingFlag {
  const invoiceNum = String(invoice.invoiceNum || "").trim();
  const customerKey = String(invoice.customerKey || invoice.customerId || "").trim();
  const types: ExceptionType[] = [];
  const seen: Record<string, true> = {};
  let openExceptionCount = 0;
  const list = Array.isArray(exceptions) ? exceptions : [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    if (!exceptionAppliesToInvoice(row, { invoiceNum: invoiceNum, customerKey: customerKey })) continue;
    openExceptionCount += 1;
    const type = parseExceptionType(row.exceptionType);
    if (type && !seen[type]) {
      seen[type] = true;
      types.push(type);
    }
  }
  const active = openExceptionCount > 0;
  return {
    invoiceNum: invoiceNum,
    customerKey: customerKey,
    excludeFromAging: active,
    excludeFromChase: active,
    openExceptionCount: openExceptionCount,
    exceptionTypes: types,
  };
}

export function excludeInvoicesByExceptions<T extends { invoiceNum?: string | null; customerKey?: string; customerId?: string }>(
  invoices: T[],
  exceptions: Array<ExceptionScope & { status?: unknown; exceptionType?: unknown }>
): T[] {
  const list = Array.isArray(invoices) ? invoices : [];
  const out: T[] = [];
  for (let i = 0; i < list.length; i++) {
    if (!flagInvoiceForExceptions(list[i], exceptions).excludeFromAging) out.push(list[i]);
  }
  return out;
}

export type ExceptionCustomerSummary = {
  customerId: string;
  customerName: string;
  openExceptionCount: number;
  inReviewCount: number;
  resolvedCount: number;
  cancelledCount: number;
  excludeFromAging: boolean;
  excludeFromChase: boolean;
  types: ExceptionType[];
  latestUpdatedAt: string | null;
};

export function emptyExceptionSummary(customerId: string, customerName?: string): ExceptionCustomerSummary {
  return {
    customerId: customerId,
    customerName: customerName || customerId,
    openExceptionCount: 0,
    inReviewCount: 0,
    resolvedCount: 0,
    cancelledCount: 0,
    excludeFromAging: false,
    excludeFromChase: false,
    types: [],
    latestUpdatedAt: null,
  };
}

export function summarizeExceptionsByCustomer(
  rows: Array<{
    customerId: string;
    customerName?: string;
    status: unknown;
    exceptionType?: unknown;
    updatedAt?: string | null;
  }>
): ExceptionCustomerSummary[] {
  const byId: Record<string, ExceptionCustomerSummary> = {};
  const order: string[] = [];
  const list = Array.isArray(rows) ? rows : [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    const id = String(row.customerId || "").trim();
    if (!id) continue;
    let summary = byId[id];
    if (!summary) {
      summary = emptyExceptionSummary(id, row.customerName);
      byId[id] = summary;
      order.push(id);
    }
    if (row.customerName && summary.customerName === summary.customerId) {
      summary.customerName = String(row.customerName);
    }
    const status = parseExceptionStatus(row.status);
    if (status === "open") summary.openExceptionCount += 1;
    else if (status === "in_review") {
      summary.inReviewCount += 1;
      summary.openExceptionCount += 1;
    } else if (status === "resolved") summary.resolvedCount += 1;
    else if (status === "cancelled") summary.cancelledCount += 1;
    const type = parseExceptionType(row.exceptionType);
    if (type && summary.types.indexOf(type) < 0) summary.types.push(type);
    const updated = row.updatedAt ? String(row.updatedAt) : "";
    if (updated && (!summary.latestUpdatedAt || updated > summary.latestUpdatedAt)) {
      summary.latestUpdatedAt = updated;
    }
  }
  const out: ExceptionCustomerSummary[] = [];
  for (let j = 0; j < order.length; j++) {
    const row = byId[order[j]];
    row.excludeFromAging = row.openExceptionCount > 0;
    row.excludeFromChase = row.openExceptionCount > 0;
    out.push(row);
  }
  return out;
}
