/**
 * Browser client for `/api/admin/ar`.
 * Bank / payables / invoices / templates talk to #395 (PR A).
 * Send / PDF / run talk to #396 (PR B) cookie-gated routes.
 */

import { arApiPath, arInvoicePdfHref } from "./routes";
import type {
  ArSummary,
  ArTenantRow,
  BalanceAuditRow,
  GenerateWouldCreate,
  InvoiceEmail,
  InvoiceRow,
  InvoiceSource,
  InvoiceStatus,
  LedgerRow,
  PayableRow,
  TemplateCycle,
  TemplateRow,
} from "./types";

export type ArRunPreview = {
  today: string;
  wouldCreate: GenerateWouldCreate[];
  wouldSend: GenerateWouldCreate[];
  held: GenerateWouldCreate[];
};

export type ArRunLive = {
  today: string;
  created: number;
  sent: number;
  held: number;
  deliveryRefreshed: number;
};

export class McubedArApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "McubedArApiError";
    this.status = status;
  }
}

export function arRequestFailedMessage(status?: number): string {
  if (typeof status === "number" && status > 0) return "Request failed (" + status + ")";
  return "Request failed";
}

export function arErrorMessage(data: unknown, fallback = "Request failed"): string {
  if (data && typeof data === "object") {
    const err = (data as { error?: unknown }).error;
    if (typeof err === "string" && err.trim()) return err.trim();
  }
  return fallback;
}

export type ArFormattedError = {
  status: number;
  title: string;
  message: string;
};

export function formatArHttpError(err: unknown, fallback = "Request failed"): ArFormattedError {
  const api = asError(err, fallback);
  const status = api.status;
  const raw = String(api.message || fallback).trim() || fallback;
  if (status === 404) {
    return { status: status, title: "Not found", message: "Not found" };
  }
  if (status >= 500 || status === 0) {
    return { status: status || 500, title: "Something went wrong", message: raw };
  }
  return { status: status, title: fallback, message: raw };
}

async function readBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function asError(err: unknown, fallback: string, status = 400): McubedArApiError {
  if (err instanceof McubedArApiError) return err;
  const rec = err as { message?: string; status?: number };
  const message = rec && rec.message ? String(rec.message) : fallback;
  const code = rec && typeof rec.status === "number" ? rec.status : status;
  return new McubedArApiError(message, code);
}

async function liveJson<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(arApiPath(path), {
    method: method,
    headers: body == null ? undefined : { "Content-Type": "application/json" },
    body: body == null ? undefined : JSON.stringify(body),
  });
  const data = await readBody(res);
  if (!res.ok) {
    throw new McubedArApiError(arErrorMessage(data, arRequestFailedMessage(res.status)), res.status);
  }
  return data as T;
}

export async function loadArSummary(): Promise<ArSummary> {
  return liveJson<ArSummary>("GET", "summary");
}

export async function loadArLedger(opts?: { limit?: number; cursor?: string | null }): Promise<{
  rows: LedgerRow[];
  nextCursor: string | null;
}> {
  const limit = opts && opts.limit != null ? opts.limit : 25;
  const cursor = opts && opts.cursor ? opts.cursor : "";
  const qs = new URLSearchParams();
  qs.set("limit", String(limit));
  if (cursor) qs.set("cursor", cursor);
  return liveJson<{ rows: LedgerRow[]; nextCursor: string | null }>("GET", "ledger?" + qs.toString());
}

export async function postArBalance(input: { newBalanceCents: number; note: string }): Promise<{
  balanceCents: number;
  auditId: string;
}> {
  return liveJson<{ balanceCents: number; auditId: string }>("POST", "balance", input);
}

export async function loadArBalanceAudit(): Promise<{ rows: BalanceAuditRow[] }> {
  return liveJson<{ rows: BalanceAuditRow[] }>("GET", "balance/audit");
}

export async function loadArPayables(): Promise<{ rows: PayableRow[] }> {
  return liveJson<{ rows: PayableRow[] }>("GET", "payables");
}

export async function createArPayable(input: {
  paidDate: string;
  payee: string;
  amountCents: number;
  memo: string;
}): Promise<{ payable: PayableRow }> {
  return liveJson<{ payable: PayableRow }>("POST", "payables", input);
}

export async function voidArPayable(id: string, reason: string): Promise<{ payable: PayableRow }> {
  return liveJson<{ payable: PayableRow }>("POST", "payables/" + encodeURIComponent(id) + "/void", { reason: reason });
}

export async function loadArInvoices(query?: {
  status?: InvoiceStatus | "";
  source?: InvoiceSource | "";
  customer?: string;
}): Promise<{ rows: InvoiceRow[] }> {
  const qs = new URLSearchParams();
  if (query && query.status) qs.set("status", query.status);
  if (query && query.source) qs.set("source", query.source);
  if (query && query.customer) qs.set("customer", query.customer);
  const extra = qs.toString();
  return liveJson<{ rows: InvoiceRow[] }>("GET", extra ? "invoices?" + extra : "invoices");
}

export async function createArManualInvoice(input: {
  tenantId?: string;
  customerName: string;
  externalInvNo: string;
  amountCents: number;
  invoiceDate: string;
}): Promise<{ invoice: InvoiceRow }> {
  return liveJson<{ invoice: InvoiceRow }>("POST", "invoices", input);
}

export async function markArInvoicePaid(
  id: string,
  paidDate?: string
): Promise<{ invoice: InvoiceRow; balanceCents: number }> {
  return liveJson<{ invoice: InvoiceRow; balanceCents: number }>(
    "POST",
    "invoices/" + encodeURIComponent(id) + "/mark-paid",
    { paidDate: paidDate }
  );
}

export async function undoArInvoicePaid(id: string): Promise<{ invoice: InvoiceRow; balanceCents: number }> {
  return liveJson<{ invoice: InvoiceRow; balanceCents: number }>(
    "POST",
    "invoices/" + encodeURIComponent(id) + "/undo-paid"
  );
}

export async function voidArInvoice(id: string, reason: string): Promise<{ invoice: InvoiceRow }> {
  return liveJson<{ invoice: InvoiceRow }>("POST", "invoices/" + encodeURIComponent(id) + "/void", { reason: reason });
}

/**
 * Manual invoices never write an email_log (#395). Template invoices always
 * get a recipient on the joined email row. Send only when open, not manual,
 * a recipient is on file, and the email state is an allowlist: none (no log
 * row) / pending / held / failed. Unknown or any other status hides Send.
 */
export function canSendArInvoice(row: {
  status?: string | null;
  source?: string | null;
  email?: { status?: string | null; toEmail?: string | null } | null;
}): boolean {
  if (String(row.status || "") !== "open") return false;
  if (String(row.source || "") === "manual") return false;
  const to = row.email && String(row.email.toEmail || "").trim();
  if (!to) return false;
  const emailStatus = String((row.email && row.email.status) || "").trim().toLowerCase();
  if (!emailStatus) return true;
  return emailStatus === "pending" || emailStatus === "held" || emailStatus === "failed";
}

/** #396 409 when a failed email_log is resent without confirm. */
export const AR_RESEND_CONFIRM_ERROR =
  "Confirm resend; Resend idempotency keys expire after 24 hours";

export function isArResendConfirmError(err: unknown): boolean {
  const api = asError(err, AR_RESEND_CONFIRM_ERROR);
  return api.status === 409 && api.message === AR_RESEND_CONFIRM_ERROR;
}

/**
 * POST /api/admin/ar/invoices/:id/send — #396, requireMcubedArAdmin, `{ email }`.
 * Body `{ confirm: true }` is required to resend a previously failed row.
 */
export async function sendArInvoice(
  id: string,
  opts?: { confirm?: boolean }
): Promise<{ email: InvoiceEmail }> {
  return liveJson<{ email: InvoiceEmail }>("POST", "invoices/" + encodeURIComponent(id) + "/send", {
    confirm: opts && opts.confirm === false ? false : true,
  });
}

export function arInvoicePdfUrl(id: string): string {
  return arInvoicePdfHref(id);
}

/** POST /api/admin/ar/run?dryRun=1 — #396 preview. */
export async function previewArRun(): Promise<ArRunPreview> {
  return liveJson<ArRunPreview>("POST", "run?dryRun=1");
}

/** POST /api/admin/ar/run — #396 live generate + send pending + delivery poll. */
export async function runArDueInvoices(): Promise<ArRunLive> {
  return liveJson<ArRunLive>("POST", "run");
}

export async function loadArTemplates(): Promise<{ rows: TemplateRow[]; sendAllowlist?: string[] }> {
  return liveJson<{ rows: TemplateRow[]; sendAllowlist?: string[] }>("GET", "templates");
}

export async function createArTemplate(input: {
  tenantId?: string;
  customerName: string;
  cycle: TemplateCycle;
  amountCents: number;
  recipientEmail: string;
  startDate: string;
  autoSend: boolean;
}): Promise<{ template: TemplateRow }> {
  return liveJson<{ template: TemplateRow }>("POST", "templates", input);
}

export async function patchArTemplate(
  id: string,
  patch: Partial<{
    tenantId: string | null;
    customerName: string;
    cycle: TemplateCycle;
    amountCents: number;
    recipientEmail: string;
    startDate: string;
    autoSend: boolean;
    active: boolean;
  }>
): Promise<{ template: TemplateRow }> {
  return liveJson<{ template: TemplateRow }>("PATCH", "templates/" + encodeURIComponent(id), patch);
}

export async function loadArTenants(): Promise<{ rows: ArTenantRow[] }> {
  return liveJson<{ rows: ArTenantRow[] }>("GET", "tenants");
}

export function catchArError(err: unknown, fallback: string): string {
  const formatted = formatArHttpError(err, fallback);
  if (formatted.status >= 500 || formatted.status === 0) {
    if (formatted.message && formatted.message !== formatted.title) {
      return formatted.title + ". " + formatted.message;
    }
    return formatted.title;
  }
  return formatted.message;
}
