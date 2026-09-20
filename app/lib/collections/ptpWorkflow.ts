/**
 * Collections promise-to-pay workflow helpers.
 *
 * Dates are two fields:
 *   promisedAt  — when the customer said they will pay
 *   followUpAt  — next collector follow-up (Coder 2 Task List calendar)
 * Do not collapse them. Calendar writes stay on followUpAt only.
 *
 * Optional DB columns (owner-setup.sql): promised_at, paid_amount.
 * If either is missing the API degrades — PTP still saves on the
 * existing collection_promises row; UI shows an honest setup note.
 */

import { parseFollowUpAt, parsePromiseStatus, type PromiseStatus } from "./promiseModel";

export const PROMISED_AT_FIELD = "promisedAt" as const;
export const PAID_AMOUNT_FIELD = "paidAmount" as const;

export type PromiseWorkflowCaps = {
  promisedAt: boolean;
  paidAmount: boolean;
};

export const MISSING_PTP_COLUMNS_NOTE =
  "Promised date and remaining-balance columns are not installed yet. Promise-to-pay still saves with amount, status, and next follow-up. Run app/lib/collections/owner-setup.sql as the database owner to add promised_at and paid_amount.";

export function moneyCents(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

export function requireMoney(value: unknown, label = "amount"): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new Error(label + " must be a number 0 or greater");
  return moneyCents(n);
}

export function remainingPromiseAmount(amount: unknown, paidAmount: unknown): number {
  return Math.max(0, moneyCents(moneyCents(amount) - moneyCents(paidAmount)));
}

export function parsePromisedAt(value: unknown): string | null {
  return parseFollowUpAt(value);
}

export function requirePromisedAt(value: unknown): string {
  const date = parsePromisedAt(value);
  if (!date) throw new Error("promisedAt is required as an ISO date (YYYY-MM-DD)");
  return date;
}

/**
 * Broken / still-pending due date prefers promisedAt.
 * Legacy rows (no promised date) fall back to followUpAt.
 */
export function promiseDueDate(promisedAt?: unknown, followUpAt?: unknown): string | null {
  return parsePromisedAt(promisedAt) || parseFollowUpAt(followUpAt);
}

export function resolvePromiseDates(opts: { promisedAt?: unknown; followUpAt?: unknown }): {
  promisedAt: string;
  followUpAt: string;
} {
  const promisedAt = parsePromisedAt(opts.promisedAt);
  const followUpAt = parseFollowUpAt(opts.followUpAt);
  if (!promisedAt && !followUpAt) {
    throw new Error("promisedAt and followUpAt are required as ISO dates (YYYY-MM-DD)");
  }
  const promised = promisedAt || (followUpAt as string);
  const follow = followUpAt || promised;
  return { promisedAt: promised, followUpAt: follow };
}

export function promiseStatusLabel(status: string, broken?: boolean): string {
  const st = parsePromiseStatus(status);
  if (broken === true || st === "broken") return "Broken";
  if (st === "kept") return "Kept";
  if (st === "cancelled") return "Cancelled";
  return "Pending";
}

export type PartialPaymentResult = {
  paidAmount: number;
  remainingAmount: number;
  status: PromiseStatus;
  fullyKept: boolean;
};

export function applyPartialPayment(opts: {
  amount: unknown;
  paidAmount?: unknown;
  payment: unknown;
  status?: unknown;
}): PartialPaymentResult {
  const amount = requireMoney(opts.amount, "amount");
  const previousPaid = moneyCents(opts.paidAmount);
  const payment = Number(opts.payment);
  if (!Number.isFinite(payment) || payment <= 0) {
    throw new Error("payment must be a number greater than 0");
  }
  const stored = parsePromiseStatus(opts.status);
  if (stored === "cancelled") {
    throw new Error("Cannot record a partial payment on a cancelled promise");
  }
  const paidAmount = Math.min(amount, moneyCents(previousPaid + payment));
  const remainingAmount = remainingPromiseAmount(amount, paidAmount);
  const fullyKept = remainingAmount <= 0;
  let status: PromiseStatus = stored;
  if (fullyKept) status = "kept";
  else if (stored === "kept") status = "open";
  return {
    paidAmount: paidAmount,
    remainingAmount: remainingAmount,
    status: status,
    fullyKept: fullyKept,
  };
}

export type PromiseHistoryKind = "created" | "status" | "partial";

export function promiseHistoryBody(
  kind: PromiseHistoryKind,
  opts: {
    amount: number;
    promisedAt?: string | null;
    followUpAt?: string | null;
    status?: string;
    payment?: number;
    paidAmount?: number;
    remainingAmount?: number;
  }
): string {
  const amount = moneyCents(opts.amount);
  const remaining =
    opts.remainingAmount != null ? moneyCents(opts.remainingAmount) : remainingPromiseAmount(amount, opts.paidAmount);
  if (kind === "created") {
    return (
      "PTP created: $" +
      amount.toFixed(2) +
      " promised " +
      (opts.promisedAt || "—") +
      ". Next follow-up " +
      (opts.followUpAt || "—") +
      "."
    );
  }
  if (kind === "partial") {
    return (
      "Partial payment $" +
      moneyCents(opts.payment).toFixed(2) +
      " recorded. Paid $" +
      moneyCents(opts.paidAmount).toFixed(2) +
      " of $" +
      amount.toFixed(2) +
      ". Remaining $" +
      remaining.toFixed(2) +
      "."
    );
  }
  return (
    "PTP marked " +
    promiseStatusLabel(opts.status || "open") +
    ". Remaining $" +
    remaining.toFixed(2) +
    "."
  );
}

export function capabilitiesNote(caps: PromiseWorkflowCaps): string | null {
  if (shouldCachePromiseWorkflowCaps(caps)) return null;
  return MISSING_PTP_COLUMNS_NOTE;
}

/** Only cache a complete probe. Incomplete results must re-check after owner SQL lands. */
export function shouldCachePromiseWorkflowCaps(caps?: PromiseWorkflowCaps | null): boolean {
  return !!(caps && caps.promisedAt && caps.paidAmount);
}

export function emptyPromiseWorkflowCaps(): PromiseWorkflowCaps {
  return { promisedAt: false, paidAmount: false };
}

export function mergePromiseWorkflowCaps(partial?: Partial<PromiseWorkflowCaps> | null): PromiseWorkflowCaps {
  return {
    promisedAt: !!(partial && partial.promisedAt),
    paidAmount: !!(partial && partial.paidAmount),
  };
}
