/**
 * Published disputes + exceptions contract for other Collections lanes.
 *
 * This slice owns create / update / resolve of collection_exceptions only.
 *
 * Coder 1 (aging / chase / late-payment population):
 *   READ excludeFromAging / excludeFromChase and the helpers below.
 *   Do not dual-write aging loaders, eligible-invoice SQL, or nte_accounting_open_ar.
 *   Consume GET /api/collections/exceptions and /summary.
 *   #323 (a3a3d89) is on main as loadEligibleInvoicePopulation({ companyTag }).
 *     import { loadEligibleInvoicePopulation } from "./eligibleInvoices"
 *     const book = await loadEligibleInvoicePopulation({ companyTag })
 *     applyExceptionsToEligiblePopulation(book, exceptions)
 *   Probe-and-import lives in exceptionEligible.ts and degrades if that
 *   module is missing. Do not fork a second open-AR query. Do not edit
 *   eligibleInvoices.ts / loadEligibleInvoices.ts.
 *
 * Coder 5 (collector ownership / queues):
 *   READ counts, openExceptions[], and byCustomerId from
 *   GET /api/collections/exceptions/summary (same shape as PTP summary).
 *   Do not write collection_exceptions, assignment tables, or queue chrome
 *   from that lane.
 */

import type { CollectionException } from "./types";
import type { ExceptionCustomerSummary, ExceptionAgingFlag } from "./exceptionWorkflow";
import { excludeInvoicesByExceptions, flagInvoiceForExceptions } from "./exceptionWorkflow";
import {
  EXCEPTION_STATUSES,
  EXCEPTION_TYPES,
  isActiveExceptionStatus,
  type ExceptionStatus,
  type ExceptionType,
} from "./exceptionModel";

export const COLLECTIONS_EXCEPTIONS_API = "/api/collections/exceptions";
export const COLLECTIONS_EXCEPTIONS_SUMMARY_API = "/api/collections/exceptions/summary";
export const COLLECTIONS_EXCEPTIONS_CONTEXT_API = "/api/collections/context";

export { EXCEPTION_TYPES, EXCEPTION_STATUSES };
export {
  applyExceptionsToEligiblePopulation,
  importEligibleInvoicePopulation,
  loadEligiblePopulationWithExceptions,
  remainingEligibleAfterExceptions,
  COLLECTIONS_ELIGIBLE_POPULATION_EXPORT,
} from "./exceptionEligible";
export type { ExceptionType, ExceptionStatus, ExceptionCustomerSummary, ExceptionAgingFlag };
export type {
  EligibleInvoiceLike,
  EligiblePopulationLike,
  ExceptionEligibleBook,
  ExceptionFlaggedInvoice,
} from "./exceptionEligible";

export type CollectionsExceptionRow = Pick<
  CollectionException,
  | "id"
  | "customerId"
  | "customerName"
  | "invoiceIds"
  | "exceptionType"
  | "status"
  | "reason"
  | "notes"
  | "amount"
  | "excludeFromAging"
  | "excludeFromChase"
  | "updatedAt"
>;

export type CollectionsExceptionSummary = ExceptionCustomerSummary;

export function toExceptionRow(row: CollectionException): CollectionsExceptionRow {
  return {
    id: row.id,
    customerId: row.customerId,
    customerName: row.customerName,
    invoiceIds: row.invoiceIds,
    exceptionType: row.exceptionType,
    status: row.status,
    reason: row.reason,
    notes: row.notes,
    amount: row.amount,
    excludeFromAging: row.excludeFromAging,
    excludeFromChase: row.excludeFromChase,
    updatedAt: row.updatedAt,
  };
}

export function openExceptionRows(rows: CollectionException[]): CollectionsExceptionRow[] {
  const list = Array.isArray(rows) ? rows : [];
  const out: CollectionsExceptionRow[] = [];
  for (let i = 0; i < list.length; i++) {
    if (isActiveExceptionStatus(list[i].status) || list[i].excludeFromAging) out.push(toExceptionRow(list[i]));
  }
  return out;
}

/** Coder 1: flag one aging / letter / task invoice against open exceptions. */
export function agingFlagForInvoice<T extends { invoiceNum?: string | null; customerKey?: string; customerId?: string }>(
  invoice: T,
  exceptions: CollectionException[]
): ExceptionAgingFlag {
  return flagInvoiceForExceptions(invoice, exceptions);
}

/** Coder 1: drop invoices that have an open / in-review exception. */
export function agingInvoicesWithoutExceptions<T extends { invoiceNum?: string | null; customerKey?: string; customerId?: string }>(
  invoices: T[],
  exceptions: CollectionException[]
): T[] {
  return excludeInvoicesByExceptions(invoices, exceptions);
}
