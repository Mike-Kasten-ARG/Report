/**
 * Letters worklist load: core-then-slices (same class of hang as Mike's 360 select).
 *
 * core=1  → chrome + lite customer rows (no invoice_h join, no nested invoice book)
 * slices=1 → invoice lines to merge after first paint
 *
 * Scoring hooks for #126: lite rows include one stub invoice with the customer's
 * worst bucket / max daysPastDue so rankLetterCustomers(customers) still works
 * before slices replace the stubs. Do not fetch PTP / history / letter types here.
 */

import { parseCollectionsBucket, type CollectionsBucket } from "./buckets";
import type { LetterCustomer, LetterInvoice } from "./invoiceShape";

export const LETTER_INVOICES_PATH = "/api/collections/letters/invoices";
export const LETTER_WORKLIST_LITE_MAX = 400;
export const LETTER_INVOICE_SLICE_MAX = 2000;

export type LetterLoadMode = "core" | "slices" | "full";
export type LetterLoadPartial = "core" | "slices" | "full";

export function letterLoadMode(searchParams: URLSearchParams): LetterLoadMode {
  if (searchParams.get("core") === "1") return "core";
  if (searchParams.get("slices") === "1") return "slices";
  return "full";
}

export function letterInvoicesQuery(bucket: CollectionsBucket | null, mode?: LetterLoadMode): string {
  const params = new URLSearchParams();
  if (bucket) params.set("bucket", bucket);
  if (mode === "core") params.set("core", "1");
  if (mode === "slices") params.set("slices", "1");
  const qs = params.toString();
  return qs ? "?" + qs : "";
}

export function progressiveLetterInvoiceUrls(bucket: CollectionsBucket | null): { core: string; slices: string } {
  return {
    core: LETTER_INVOICES_PATH + letterInvoicesQuery(bucket, "core"),
    slices: LETTER_INVOICES_PATH + letterInvoicesQuery(bucket, "slices"),
  };
}

/** Match letters SQL: NULL → Unknown, inclusive 30/60/90/120 bounds. */
export function letterBucketFromDaysPastDue(daysPastDue: number | null | undefined): string {
  if (daysPastDue == null || !Number.isFinite(Number(daysPastDue))) return "Unknown";
  const days = Number(daysPastDue);
  if (days <= 30) return "0-30";
  if (days <= 60) return "30-60";
  if (days <= 90) return "60-90";
  if (days <= 120) return "90-120";
  return "120+";
}

export function isLiteInvoiceStub(invoice: Pick<LetterInvoice, "id" | "invoiceNum"> | null | undefined): boolean {
  if (!invoice) return true;
  const id = String(invoice.id || "");
  if (id.slice(-5) === ":lite") return true;
  return !String(invoice.invoiceNum || "").trim();
}

export function customerInvoiceDetailsPending(customer: LetterCustomer): boolean {
  const invoices = customer.invoices || [];
  if (!invoices.length) return customer.invoiceCount > 0;
  if (invoices.length < customer.invoiceCount) return true;
  for (let i = 0; i < invoices.length; i++) {
    if (isLiteInvoiceStub(invoices[i])) return true;
  }
  return false;
}

/** One stub invoice so #126 worstAgingBand(customer.invoices) reads the lite grain. */
export function liteWorklistCustomer(opts: {
  id: string;
  name: string;
  invoiceCount: number;
  balance: number;
  bucket?: string | null;
  daysPastDue?: number | null;
}): LetterCustomer {
  const invoiceCount = Math.max(0, Number(opts.invoiceCount) || 0);
  const balance = Number(opts.balance) || 0;
  const days = opts.daysPastDue == null ? null : Number(opts.daysPastDue);
  const bucket =
    parseCollectionsBucket(opts.bucket) ||
    letterBucketFromDaysPastDue(days) ||
    String(opts.bucket || "");
  const stub: LetterInvoice = {
    id: opts.id + ":lite",
    invoiceNum: "",
    customerId: opts.id,
    customerName: opts.name,
    branch: "",
    dueDate: null,
    invoiceDate: null,
    balance: balance,
    bucket: bucket === "Unknown" ? "" : bucket,
    daysPastDue: days,
    status: "Open",
  };
  return {
    id: opts.id,
    name: opts.name,
    invoiceCount: invoiceCount,
    balance: balance,
    invoices: invoiceCount > 0 ? [stub] : [],
  };
}

export function mergeLetterCustomerSlices(core: LetterCustomer[], slices: LetterCustomer[]): LetterCustomer[] {
  const byId: Record<string, LetterCustomer> = {};
  for (let i = 0; i < slices.length; i++) {
    byId[slices[i].id] = slices[i];
  }
  const seen: Record<string, boolean> = {};
  const out: LetterCustomer[] = [];
  for (let j = 0; j < core.length; j++) {
    const row = core[j];
    seen[row.id] = true;
    const full = byId[row.id];
    if (!full || !full.invoices || !full.invoices.length || isLiteInvoiceStub(full.invoices[0])) {
      out.push(row);
      continue;
    }
    out.push({
      id: row.id,
      name: full.name || row.name,
      invoiceCount: full.invoices.length || full.invoiceCount || row.invoiceCount,
      balance: full.balance,
      invoices: full.invoices,
    });
  }
  for (let k = 0; k < slices.length; k++) {
    if (seen[slices[k].id]) continue;
    out.push(slices[k]);
  }
  return out;
}
