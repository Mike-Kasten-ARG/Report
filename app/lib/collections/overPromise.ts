/**
 * Over-promise invoice worklist join.
 *
 * Join is invoiceIds[] on each Coder 5 promise row — not the summary API
 * (counts only) and not a second invoiceId↔promise table.
 *
 * Promised $ for an invoice = sum of open / non-kept (open or broken, not
 * kept/cancelled) promises whose invoiceIds include that invoice id.
 * Include when open $ > promised $, or the invoice is on a broken PTP with
 * remaining open AR.
 */

import { customer360Href } from "../mikes360/customerHref";
import { parseCollectionsBucket } from "./buckets";
import { displayPromiseStatus, invoiceIdsFromDb, parseFollowUpAt } from "./promiseModel";
import { collectionsLettersWorkHref } from "./routes";

export const OVER_PROMISE_API = "/api/collections/over-promise";
export const OVER_PROMISE_HREF = "/collections/over-promise";

export type OverPromiseReason = "over-promise" | "broken" | "over-promise+broken";

export type OverPromiseInvoiceInput = {
  invoiceId: string;
  invoiceNum?: string | null;
  customerId?: string | null;
  customerName?: string | null;
  openAmount: number;
  dueDate?: string | null;
  status?: string | null;
  bucket?: string | null;
  daysPastDue?: number | null;
  found?: boolean;
};

export type OverPromisePromiseInput = {
  id?: string;
  customerId?: string | null;
  customerName?: string | null;
  invoiceIds?: unknown;
  invoiceNum?: string | null;
  amount: number;
  status: string;
  followUpAt: string;
  broken?: boolean;
};

export type OverPromiseRow = {
  invoiceId: string;
  invoiceNum: string;
  customerId: string;
  customerName: string;
  promisedAmount: number;
  openAmount: number;
  delta: number;
  dueDate: string | null;
  status: string;
  reason: OverPromiseReason;
  broken: boolean;
  overPromise: boolean;
  bucket: string;
  customer360Href: string;
  lettersHref: string;
  promiseIds: string[];
};

export type OverPromiseSummary = {
  invoiceCount: number;
  customerCount: number;
  openAmount: number;
  promisedAmount: number;
  deltaAmount: number;
  brokenCount: number;
  overPromiseCount: number;
};

function money(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

function text(value: unknown, fallback = ""): string {
  const out = String(value == null ? "" : value).trim();
  return out || fallback;
}

export function invoiceIdKey(value: unknown): string {
  return text(value).toLowerCase();
}

export function promiseInvoiceIds(row: OverPromisePromiseInput): string[] {
  return invoiceIdsFromDb(row.invoiceIds, row.invoiceNum);
}

/** Open or broken (including open past followUpAt). Kept and cancelled do not cover. */
export function isNonKeptPromise(row: OverPromisePromiseInput, today?: string): boolean {
  const followUpAt = parseFollowUpAt(row.followUpAt) || text(row.followUpAt);
  const display = displayPromiseStatus(row.status, followUpAt, today);
  if (display === "kept" || display === "cancelled") return false;
  if (row.broken === true) return true;
  return display === "open" || display === "broken";
}

export function promiseIsBroken(row: OverPromisePromiseInput, today?: string): boolean {
  if (row.broken === true) return true;
  const followUpAt = parseFollowUpAt(row.followUpAt) || text(row.followUpAt);
  return displayPromiseStatus(row.status, followUpAt, today) === "broken";
}

export function uniqueInvoiceIdsFromPromises(promises: OverPromisePromiseInput[], today?: string): string[] {
  const list = Array.isArray(promises) ? promises : [];
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < list.length; i++) {
    if (!isNonKeptPromise(list[i], today)) continue;
    const ids = promiseInvoiceIds(list[i]);
    for (let j = 0; j < ids.length; j++) {
      const id = text(ids[j]);
      const key = invoiceIdKey(id);
      if (!id || seen[key]) continue;
      seen[key] = true;
      out.push(id);
    }
  }
  return out;
}

type PromiseCover = {
  promisedAmount: number;
  broken: boolean;
  promiseIds: string[];
  customerId: string;
  customerName: string;
};

function emptyCover(): PromiseCover {
  return { promisedAmount: 0, broken: false, promiseIds: [], customerId: "", customerName: "" };
}

/** Sum non-kept promise amounts onto every invoiceId they list (no split table). */
export function promisedCoverByInvoice(
  promises: OverPromisePromiseInput[],
  today?: string
): Record<string, PromiseCover> {
  const list = Array.isArray(promises) ? promises : [];
  const byKey: Record<string, PromiseCover> = {};
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    if (!isNonKeptPromise(row, today)) continue;
    const ids = promiseInvoiceIds(row);
    if (!ids.length) continue;
    const amount = money(row.amount);
    const broken = promiseIsBroken(row, today);
    const promiseId = text(row.id);
    const customerId = text(row.customerId);
    const customerName = text(row.customerName, customerId);
    for (let j = 0; j < ids.length; j++) {
      const key = invoiceIdKey(ids[j]);
      if (!key) continue;
      let cover = byKey[key];
      if (!cover) {
        cover = emptyCover();
        byKey[key] = cover;
      }
      cover.promisedAmount = money(cover.promisedAmount + amount);
      if (broken) cover.broken = true;
      if (promiseId && cover.promiseIds.indexOf(promiseId) < 0) cover.promiseIds.push(promiseId);
      if (customerId && !cover.customerId) cover.customerId = customerId;
      if (customerName && (!cover.customerName || cover.customerName === cover.customerId)) {
        cover.customerName = customerName;
      }
    }
  }
  return byKey;
}

function bucketFromInvoice(invoice: OverPromiseInvoiceInput): string {
  const named = parseCollectionsBucket(invoice.bucket);
  if (named) return named;
  const days = invoice.daysPastDue;
  if (days == null || !Number.isFinite(Number(days))) return text(invoice.bucket);
  const d = Math.max(0, Math.floor(Number(days)));
  if (d < 30) return "0-30";
  if (d < 60) return "30-60";
  if (d < 90) return "60-90";
  if (d < 120) return "90-120";
  return "120+";
}

function invoiceStatus(invoice: OverPromiseInvoiceInput): string {
  const named = text(invoice.status);
  if (named) return named;
  const days = invoice.daysPastDue;
  if (days != null && Number(days) > 0) return "Overdue";
  return "Open";
}

function reasonFor(overPromise: boolean, broken: boolean): OverPromiseReason {
  if (overPromise && broken) return "over-promise+broken";
  if (broken) return "broken";
  return "over-promise";
}

export function overPromiseReasonLabel(reason: OverPromiseReason): string {
  if (reason === "over-promise+broken") return "Broken · Over-promise";
  if (reason === "broken") return "Broken PTP";
  return "Over-promise";
}

/**
 * Invoice grain: join open AR rows to promises via invoiceIds[].
 * Skip invoices with no related non-kept PTP. Skip zero/negative open $.
 * Include when open $ > promised $ and/or related PTP is broken.
 */
export function buildOverPromiseRows(opts: {
  invoices: OverPromiseInvoiceInput[];
  promises: OverPromisePromiseInput[];
  today?: string;
}): OverPromiseRow[] {
  const invoices = Array.isArray(opts.invoices) ? opts.invoices : [];
  const covers = promisedCoverByInvoice(opts.promises, opts.today);
  const out: OverPromiseRow[] = [];
  const seen: Record<string, boolean> = {};

  for (let i = 0; i < invoices.length; i++) {
    const invoice = invoices[i];
    const invoiceNum = text(invoice.invoiceNum || invoice.invoiceId);
    const invoiceId = text(invoice.invoiceId) || invoiceNum;
    const key = invoiceIdKey(invoiceId) || invoiceIdKey(invoiceNum);
    if (!key || seen[key]) continue;
    const cover = covers[key];
    if (!cover) continue;
    const openAmount = money(invoice.openAmount);
    if (openAmount <= 0) continue;
    const promisedAmount = money(cover.promisedAmount);
    const overPromise = openAmount > promisedAmount;
    const broken = cover.broken === true;
    if (!overPromise && !broken) continue;
    seen[key] = true;
    const customerId = text(invoice.customerId, cover.customerId);
    const customerName = text(invoice.customerName, cover.customerName || customerId);
    const bucket = bucketFromInvoice(invoice);
    out.push({
      invoiceId: invoiceId,
      invoiceNum: invoiceNum || invoiceId,
      customerId: customerId,
      customerName: customerName || customerId,
      promisedAmount: promisedAmount,
      openAmount: openAmount,
      delta: money(openAmount - promisedAmount),
      dueDate: invoice.dueDate ? text(invoice.dueDate).slice(0, 10) || null : null,
      status: invoiceStatus(invoice),
      reason: reasonFor(overPromise, broken),
      broken: broken,
      overPromise: overPromise,
      bucket: bucket,
      customer360Href: customer360Href({ customerId: customerId }),
      lettersHref: collectionsLettersWorkHref({ bucket: bucket, customerId: customerId }),
      promiseIds: cover.promiseIds.slice(),
    });
  }

  out.sort(function (a, b) {
    if (b.delta !== a.delta) return b.delta - a.delta;
    if (b.openAmount !== a.openAmount) return b.openAmount - a.openAmount;
    return a.invoiceNum.localeCompare(b.invoiceNum);
  });
  return out;
}

export function summarizeOverPromise(rows: OverPromiseRow[]): OverPromiseSummary {
  const list = Array.isArray(rows) ? rows : [];
  const customers: Record<string, boolean> = {};
  let openAmount = 0;
  let promisedAmount = 0;
  let deltaAmount = 0;
  let brokenCount = 0;
  let overPromiseCount = 0;
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    customers[row.customerId || row.customerName] = true;
    openAmount += row.openAmount;
    promisedAmount += row.promisedAmount;
    deltaAmount += row.delta;
    if (row.broken) brokenCount += 1;
    if (row.overPromise) overPromiseCount += 1;
  }
  return {
    invoiceCount: list.length,
    customerCount: Object.keys(customers).length,
    openAmount: money(openAmount),
    promisedAmount: money(promisedAmount),
    deltaAmount: money(deltaAmount),
    brokenCount: brokenCount,
    overPromiseCount: overPromiseCount,
  };
}

export function emptyOverPromiseSummary(): OverPromiseSummary {
  return {
    invoiceCount: 0,
    customerCount: 0,
    openAmount: 0,
    promisedAmount: 0,
    deltaAmount: 0,
    brokenCount: 0,
    overPromiseCount: 0,
  };
}

export function filterOverPromiseRows(
  rows: OverPromiseRow[],
  q?: string | null
): OverPromiseRow[] {
  const needle = text(q).toLowerCase();
  if (!needle) return rows;
  const out: OverPromiseRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const hay =
      (row.invoiceNum + " " + row.invoiceId + " " + row.customerId + " " + row.customerName).toLowerCase();
    if (hay.indexOf(needle) >= 0) out.push(row);
  }
  return out;
}

