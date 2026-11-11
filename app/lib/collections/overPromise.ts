/**
 * Invoices exceeding promise.
 *
 * Customer grain (KPI + page list):
 *   open AR for the customer (aging) > sum of that customer's non-kept PTP.
 *
 * Invoice grain (API `rows`, tagged PTPs):
 *   join is invoiceIds[] on each Coder 5 promise row — not the summary API
 *   (counts only) and not a second invoiceId↔promise table.
 *   Promised $ for an invoice = sum of open / non-kept (open or broken, not
 *   kept/cancelled) promises whose invoiceIds include that invoice id.
 *   Include when open $ > promised $, or the invoice is on a broken PTP with
 *   remaining open AR.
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
  tenantTag?: string;
};

export type OverPromisePromiseInput = {
  id?: string;
  customerId?: string | null;
  customerName?: string | null;
  invoiceIds?: unknown;
  invoiceNum?: string | null;
  amount: number;
  remainingAmount?: number;
  status: string;
  followUpAt: string;
  promisedAt?: string;
  broken?: boolean;
  tenantId?: string | null;
  tenantTag?: string | null;
};

export type OverPromiseRow = {
  invoiceId: string;
  invoiceNum: string;
  customerId: string;
  customerName: string;
  tenantTag?: string;
  promisedAmount: number;
  openAmount: number;
  delta: number;
  excess: number;
  dueDate: string | null;
  followUpAt: string | null;
  status: string;
  reason: OverPromiseReason;
  broken: boolean;
  overPromise: boolean;
  bucket: string;
  customer360Href: string;
  lettersHref: string;
  promiseIds: string[];
};

export type ExceedingPromiseInvoice = {
  invoiceId: string;
  invoiceNum: string;
  openAmount: number;
  promisedAmount: number;
  excess: number;
  dueDate: string | null;
  followUpAt: string | null;
  bucket: string;
  status: string;
};

export type ExceedingPromiseCustomer = {
  customerId: string;
  customerName: string;
  promisedAmount: number;
  openAmount: number;
  excess: number;
  followUpAt: string | null;
  invoiceCount: number;
  invoices: ExceedingPromiseInvoice[];
  broken: boolean;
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
  excessAmount: number;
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

function promisedDollars(row: OverPromisePromiseInput): number {
  if (row.remainingAmount != null && Number.isFinite(Number(row.remainingAmount))) {
    return money(row.remainingAmount);
  }
  return money(row.amount);
}

function promisedDueAt(row: OverPromisePromiseInput): string {
  return parseFollowUpAt(row.promisedAt) || parseFollowUpAt(row.followUpAt) || text(row.followUpAt);
}

/** Open or broken (including open past promised date / followUpAt). Kept and cancelled do not cover. */
export function isNonKeptPromise(row: OverPromisePromiseInput, today?: string): boolean {
  const followUpAt = parseFollowUpAt(row.followUpAt) || text(row.followUpAt);
  const display = displayPromiseStatus(row.status, followUpAt, today, row.promisedAt);
  if (display === "kept" || display === "cancelled") return false;
  if (row.broken === true) return true;
  return display === "open" || display === "broken";
}

export function promiseIsBroken(row: OverPromisePromiseInput, today?: string): boolean {
  if (row.broken === true) return true;
  const followUpAt = parseFollowUpAt(row.followUpAt) || text(row.followUpAt);
  return displayPromiseStatus(row.status, followUpAt, today, row.promisedAt) === "broken";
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

export function uniqueInvoiceTenantKeys(
  promises: OverPromisePromiseInput[],
  scope?: PromiseScope,
  today?: string
): Array<{ tag: string; invoice: string }> {
  const list = Array.isArray(promises) ? promises : [];
  const out: Array<{ tag: string; invoice: string }> = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < list.length; i++) {
    if (!isNonKeptPromise(list[i], today)) continue;
    const tag = promiseTenantTag(list[i], scope);
    if (!tag && scopeIsCombined(scope)) continue;
    const ids = promiseInvoiceIds(list[i]);
    for (let j = 0; j < ids.length; j++) {
      const id = text(ids[j]);
      if (!id) continue;
      const key = tag + "|" + invoiceIdKey(id);
      if (seen[key]) continue;
      seen[key] = true;
      out.push({ tag: tag, invoice: id });
    }
  }
  return out;
}

export function customerIdKey(value: unknown): string {
  return text(value).toLowerCase();
}

/** Customers with an open/broken PTP — used to pull their open AR aging rows. */
export function uniqueCustomerIdsFromPromises(promises: OverPromisePromiseInput[], today?: string): string[] {
  const list = Array.isArray(promises) ? promises : [];
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < list.length; i++) {
    if (!isNonKeptPromise(list[i], today)) continue;
    const id = text(list[i].customerId);
    const key = customerIdKey(id);
    if (!id || seen[key]) continue;
    seen[key] = true;
    out.push(id);
  }
  return out;
}

export type TenantCustKey = { tag: string; cust: string };

export function promiseTenantTag(
  row: { tenantTag?: string | null; tenantId?: string | null },
  scope?: { tenants: Array<{ id: string; tag: string }>; tenantTags?: string[]; mode?: string } | null,
  fallbackTag?: string | null
): string {
  const tagged = text(row && row.tenantTag);
  if (tagged) return tagged;
  const id = text(row && row.tenantId);
  if (id && scope && Array.isArray(scope.tenants)) {
    for (let i = 0; i < scope.tenants.length; i++) {
      if (scope.tenants[i].id === id) return scope.tenants[i].tag;
    }
  }
  if (scope && Array.isArray(scope.tenantTags) && scope.tenantTags.length === 1) return scope.tenantTags[0];
  const fallback = text(fallbackTag);
  if (fallback) return fallback;
  return "";
}

type PromiseScope = {
  tenants: Array<{ id: string; tag: string }>;
  tenantTags?: string[];
  mode?: string;
} | null;

function scopeIsCombined(scope?: PromiseScope | { mode?: string } | null): boolean {
  return !!(scope && "mode" in scope && scope.mode === "combined");
}

export function customerTenantKey(tag: string, cust: string): string {
  const c = customerIdKey(cust);
  const t = text(tag);
  return t ? t + "|" + c : c;
}

export function invoiceTenantKey(tag: string, invoice: string): string {
  const inv = invoiceIdKey(invoice);
  const t = text(tag);
  return t ? t + "|" + inv : inv;
}

function lookupCover<T>(
  covers: Record<string, T>,
  tag: string,
  keys: string[],
  combined: boolean
): T | undefined {
  for (let i = 0; i < keys.length; i++) {
    const qualified = invoiceTenantKey(tag, keys[i]);
    if (qualified && covers[qualified]) return covers[qualified];
  }
  if (!combined || !tag) {
    for (let j = 0; j < keys.length; j++) {
      const bare = invoiceIdKey(keys[j]);
      if (bare && covers[bare]) return covers[bare];
    }
  }
  return undefined;
}

/** Customers with an open/broken PTP, keyed (tenant, cust#) when a tag is known. */
export function uniqueCustomerTenantKeys(
  promises: OverPromisePromiseInput[],
  scope?: PromiseScope,
  today?: string
): TenantCustKey[] {
  const list = Array.isArray(promises) ? promises : [];
  const out: TenantCustKey[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < list.length; i++) {
    if (!isNonKeptPromise(list[i], today)) continue;
    const cust = text(list[i].customerId);
    if (!cust) continue;
    const tag = promiseTenantTag(list[i], scope);
    if (!tag && scopeIsCombined(scope)) continue;
    const key = customerTenantKey(tag, cust);
    if (seen[key]) continue;
    seen[key] = true;
    out.push({ tag: tag, cust: cust });
  }
  return out;
}

function minIsoDate(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a < b ? a : b;
}

function promiseFollowUpAt(row: OverPromisePromiseInput): string | null {
  return promisedDueAt(row) || text(row.followUpAt).slice(0, 10) || null;
}

type PromiseCover = {
  promisedAmount: number;
  broken: boolean;
  promiseIds: string[];
  customerId: string;
  customerName: string;
  followUpAt: string | null;
};

function emptyCover(): PromiseCover {
  return { promisedAmount: 0, broken: false, promiseIds: [], customerId: "", customerName: "", followUpAt: null };
}

/** Sum non-kept promise amounts onto every invoiceId they list (no split table). */
export function promisedCoverByInvoice(
  promises: OverPromisePromiseInput[],
  today?: string,
  scope?: { tenants: Array<{ id: string; tag: string }>; tenantTags?: string[]; mode?: string } | null
): Record<string, PromiseCover> {
  const list = Array.isArray(promises) ? promises : [];
  const byKey: Record<string, PromiseCover> = {};
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    if (!isNonKeptPromise(row, today)) continue;
    const ids = promiseInvoiceIds(row);
    if (!ids.length) continue;
    const amount = promisedDollars(row);
    const broken = promiseIsBroken(row, today);
    const promiseId = text(row.id);
    const customerId = text(row.customerId);
    const customerName = text(row.customerName, customerId);
    const followUpAt = promiseFollowUpAt(row);
    const tag = promiseTenantTag(row, scope);
    for (let j = 0; j < ids.length; j++) {
      const key = invoiceTenantKey(tag, ids[j]);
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
      cover.followUpAt = minIsoDate(cover.followUpAt, followUpAt);
    }
  }
  return byKey;
}

/**
 * Customer-grain cover: sum every non-kept PTP for that customer
 * (invoice-tagged and customer-level / empty invoiceIds).
 */
export function promisedCoverByCustomer(
  promises: OverPromisePromiseInput[],
  today?: string,
  scope?: { tenants: Array<{ id: string; tag: string }>; tenantTags?: string[]; mode?: string } | null
): Record<string, PromiseCover> {
  const list = Array.isArray(promises) ? promises : [];
  const byKey: Record<string, PromiseCover> = {};
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    if (!isNonKeptPromise(row, today)) continue;
    const customerId = text(row.customerId);
    const key = customerTenantKey(promiseTenantTag(row, scope), customerId);
    if (!key) continue;
    let cover = byKey[key];
    if (!cover) {
      cover = emptyCover();
      byKey[key] = cover;
    }
    cover.promisedAmount = money(cover.promisedAmount + promisedDollars(row));
    if (promiseIsBroken(row, today)) cover.broken = true;
    const promiseId = text(row.id);
    if (promiseId && cover.promiseIds.indexOf(promiseId) < 0) cover.promiseIds.push(promiseId);
    if (customerId && !cover.customerId) cover.customerId = customerId;
    const customerName = text(row.customerName, customerId);
    if (customerName && (!cover.customerName || cover.customerName === cover.customerId)) {
      cover.customerName = customerName;
    }
    cover.followUpAt = minIsoDate(cover.followUpAt, promiseFollowUpAt(row));
  }
  return byKey;
}

function bucketFromInvoice(invoice: OverPromiseInvoiceInput): string {
  const named = parseCollectionsBucket(invoice.bucket);
  if (named) return named;
  const days = invoice.daysPastDue;
  if (days == null || !Number.isFinite(Number(days))) return text(invoice.bucket) || "current";
  const d = Math.floor(Number(days));
  if (d < 1) return "current";
  if (d < 30) return "1-30";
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
  scope?: { tenants: Array<{ id: string; tag: string }>; tenantTags?: string[]; mode?: string } | null;
}): OverPromiseRow[] {
  const invoices = Array.isArray(opts.invoices) ? opts.invoices : [];
  const combined = scopeIsCombined(opts.scope);
  const covers = promisedCoverByInvoice(opts.promises, opts.today, opts.scope);
  const out: OverPromiseRow[] = [];
  const seen: Record<string, boolean> = {};

  for (let i = 0; i < invoices.length; i++) {
    const invoice = invoices[i];
    const invoiceNum = text(invoice.invoiceNum || invoice.invoiceId);
    const invoiceId = text(invoice.invoiceId) || invoiceNum;
    const invKey = invoiceIdKey(invoiceId) || invoiceIdKey(invoiceNum);
    const tag = text(invoice.tenantTag);
    const key = invoiceTenantKey(tag, invKey);
    if (!invKey || seen[key]) continue;
    const cover = lookupCover(covers, tag, [invKey, invoiceId, invoiceNum], combined);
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
    const excess = money(openAmount - promisedAmount);
    out.push({
      invoiceId: invoiceId,
      invoiceNum: invoiceNum || invoiceId,
      customerId: customerId,
      customerName: customerName || customerId,
      tenantTag: tag || undefined,
      promisedAmount: promisedAmount,
      openAmount: openAmount,
      delta: excess,
      excess: excess,
      dueDate: invoice.dueDate ? text(invoice.dueDate).slice(0, 10) || null : null,
      followUpAt: cover.followUpAt,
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
    const custKey = row.tenantTag
      ? String(row.tenantTag).trim() + "|" + (row.customerId || row.customerName || "")
      : row.customerId || row.customerName;
    customers[custKey] = true;
    openAmount += row.openAmount;
    promisedAmount += row.promisedAmount;
    deltaAmount += row.delta;
    if (row.broken) brokenCount += 1;
    if (row.overPromise) overPromiseCount += 1;
  }
  const excessAmount = money(deltaAmount);
  return {
    invoiceCount: list.length,
    customerCount: Object.keys(customers).length,
    openAmount: money(openAmount),
    promisedAmount: money(promisedAmount),
    deltaAmount: excessAmount,
    excessAmount: excessAmount,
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
    excessAmount: 0,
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

function agingRank(bucket: string): number {
  if (bucket === "120+") return 4;
  if (bucket === "90-120") return 3;
  if (bucket === "60-90") return 2;
  if (bucket === "30-60") return 1;
  return 0;
}

/**
 * Customer grain: open AR (all open invoices for that customer) exceeds
 * the sum of that customer's non-kept promise-to-pay amounts.
 * Nested invoices are the open AR rows used in the open $ total.
 */
export function buildExceedingPromiseCustomers(opts: {
  invoices: OverPromiseInvoiceInput[];
  promises: OverPromisePromiseInput[];
  today?: string;
  scope?: { tenants: Array<{ id: string; tag: string }>; tenantTags?: string[]; mode?: string } | null;
}): ExceedingPromiseCustomer[] {
  const invoices = Array.isArray(opts.invoices) ? opts.invoices : [];
  const combined = scopeIsCombined(opts.scope);
  const covers = promisedCoverByCustomer(opts.promises, opts.today, opts.scope);
  const invoiceCovers = promisedCoverByInvoice(opts.promises, opts.today, opts.scope);
  const byCustomer: Record<
    string,
    {
      customerId: string;
      customerName: string;
      invoices: ExceedingPromiseInvoice[];
      openAmount: number;
    }
  > = {};

  for (let i = 0; i < invoices.length; i++) {
    const invoice = invoices[i];
    const openAmount = money(invoice.openAmount);
    if (openAmount <= 0) continue;
    const invoiceNum = text(invoice.invoiceNum || invoice.invoiceId);
    const invoiceId = text(invoice.invoiceId) || invoiceNum;
    if (!invoiceId) continue;
    const customerId = text(invoice.customerId);
    const tag = text(invoice.tenantTag);
    const key = customerTenantKey(tag, customerId);
    const customerCover = covers[key] || (!combined ? covers[customerIdKey(customerId)] : undefined);
    if (!key || !customerCover) continue;
    const coverKey = covers[key] ? key : customerIdKey(customerId);
    let bucket = byCustomer[coverKey] || byCustomer[key];
    if (!bucket) {
      bucket = {
        customerId: customerId || customerCover.customerId,
        customerName: text(invoice.customerName, customerCover.customerName || customerId),
        invoices: [],
        openAmount: 0,
      };
      byCustomer[coverKey] = bucket;
      if (key !== coverKey) byCustomer[key] = bucket;
    }
    if (customerId && !bucket.customerId) bucket.customerId = customerId;
    const customerName = text(invoice.customerName);
    if (customerName && (!bucket.customerName || bucket.customerName === bucket.customerId)) {
      bucket.customerName = customerName;
    }
    const invoiceCover = lookupCover(invoiceCovers, tag, [invoiceId, invoiceNum], combined);
    const promisedAmount = invoiceCover ? money(invoiceCover.promisedAmount) : 0;
    bucket.openAmount = money(bucket.openAmount + openAmount);
    bucket.invoices.push({
      invoiceId: invoiceId,
      invoiceNum: invoiceNum || invoiceId,
      openAmount: openAmount,
      promisedAmount: promisedAmount,
      excess: money(openAmount - promisedAmount),
      dueDate: invoice.dueDate ? text(invoice.dueDate).slice(0, 10) || null : null,
      followUpAt: invoiceCover ? invoiceCover.followUpAt : customerCover.followUpAt,
      bucket: bucketFromInvoice(invoice),
      status: invoiceStatus(invoice),
    });
  }

  const out: ExceedingPromiseCustomer[] = [];
  const keys = Object.keys(covers);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const cover = covers[key];
    const group = byCustomer[key] || byCustomer[customerIdKey(cover.customerId)];
    const openAmount = group ? money(group.openAmount) : 0;
    const promisedAmount = money(cover.promisedAmount);
    const excess = money(openAmount - promisedAmount);
    if (excess <= 0) continue;
    const customerId = (group && group.customerId) || cover.customerId;
    const customerName = (group && group.customerName) || cover.customerName || customerId;
    const invoiceList = group ? group.invoices.slice() : [];
    invoiceList.sort(function (a, b) {
      if (b.openAmount !== a.openAmount) return b.openAmount - a.openAmount;
      return a.invoiceNum.localeCompare(b.invoiceNum);
    });
    let oldestBucket = invoiceList.length ? invoiceList[0].bucket : "";
    for (let j = 0; j < invoiceList.length; j++) {
      if (agingRank(invoiceList[j].bucket) > agingRank(oldestBucket)) oldestBucket = invoiceList[j].bucket;
    }
    out.push({
      customerId: customerId,
      customerName: customerName || customerId,
      promisedAmount: promisedAmount,
      openAmount: openAmount,
      excess: excess,
      followUpAt: cover.followUpAt,
      invoiceCount: invoiceList.length,
      invoices: invoiceList,
      broken: cover.broken === true,
      customer360Href: customer360Href({ customerId: customerId }),
      lettersHref: collectionsLettersWorkHref({ bucket: oldestBucket, customerId: customerId }),
      promiseIds: cover.promiseIds.slice(),
    });
  }

  out.sort(function (a, b) {
    if (b.excess !== a.excess) return b.excess - a.excess;
    if (b.openAmount !== a.openAmount) return b.openAmount - a.openAmount;
    return a.customerName.localeCompare(b.customerName);
  });
  return out;
}

export function summarizeExceedingPromise(customers: ExceedingPromiseCustomer[]): OverPromiseSummary {
  const list = Array.isArray(customers) ? customers : [];
  let invoiceCount = 0;
  let openAmount = 0;
  let promisedAmount = 0;
  let excessAmount = 0;
  let brokenCount = 0;
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    invoiceCount += row.invoiceCount;
    openAmount += row.openAmount;
    promisedAmount += row.promisedAmount;
    excessAmount += row.excess;
    if (row.broken) brokenCount += 1;
  }
  const excess = money(excessAmount);
  return {
    invoiceCount: invoiceCount,
    customerCount: list.length,
    openAmount: money(openAmount),
    promisedAmount: money(promisedAmount),
    deltaAmount: excess,
    excessAmount: excess,
    brokenCount: brokenCount,
    overPromiseCount: invoiceCount,
  };
}

export function filterExceedingPromiseCustomers(
  customers: ExceedingPromiseCustomer[],
  q?: string | null
): ExceedingPromiseCustomer[] {
  const needle = text(q).toLowerCase();
  if (!needle) return customers;
  const out: ExceedingPromiseCustomer[] = [];
  for (let i = 0; i < customers.length; i++) {
    const row = customers[i];
    let hay = row.customerId + " " + row.customerName;
    for (let j = 0; j < row.invoices.length; j++) {
      hay += " " + row.invoices[j].invoiceNum + " " + row.invoices[j].invoiceId;
    }
    if (hay.toLowerCase().indexOf(needle) >= 0) out.push(row);
  }
  return out;
}

/** Manager-strip KPI: invoice count + excess $ on customers whose open AR exceeds PTP. */
export function exceedingPromiseMetric(summary: OverPromiseSummary): {
  available: boolean;
  count: number;
  amount: number;
  note: string | null;
} {
  const invoiceCount = summary && Number.isFinite(Number(summary.invoiceCount)) ? Number(summary.invoiceCount) : 0;
  const customerCount = summary && Number.isFinite(Number(summary.customerCount)) ? Number(summary.customerCount) : 0;
  const excess = summary && Number.isFinite(Number(summary.excessAmount != null ? summary.excessAmount : summary.deltaAmount))
    ? Number(summary.excessAmount != null ? summary.excessAmount : summary.deltaAmount)
    : 0;
  return {
    available: true,
    count: invoiceCount,
    amount: money(excess),
    note: customerCount ? customerCount + " customer" + (customerCount === 1 ? "" : "s") : null,
  };
}

