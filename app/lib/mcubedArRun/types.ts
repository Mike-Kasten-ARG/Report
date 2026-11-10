import type { EmailDeliveryStatus, EmailSendStatus, InvoiceRow } from "../mcubedAr";
import { formatInvoiceNumber, sendGateForEmail } from "../mcubedAr";

export const MCUBED_AR_ISSUER = "M Cubed Business Insights LLC";
export const MCUBED_AR_FROM = "M Cubed Business Insights <info@mcubedbi.net>";
export const MCUBED_AR_REPLY_TO = "info@mcubedbi.net";
export const MCUBED_AR_CONTACT = "info@mcubedbi.net";
export const MCUBED_AR_TERMS = "Due on receipt";
export const HELD_CPO_LABEL = "Held: needs CPO approval";
export const INVOICE_NOT_OPEN_EMAIL = "Invoice is not open";
export const STUCK_SEND_ERROR = "Send interrupted";
export const RESEND_CONFIRM_ERROR =
  "Confirm resend; Resend idempotency keys expire after 24 hours";
export const MCUBED_AR_AUTOSEND_ENV = "MCUBED_AR_AUTOSEND";
export const MCUBED_AR_ALLOWLIST_ENV = "MCUBED_AR_SEND_ALLOWLIST";
export const TERMINAL_DELIVERY_STATUSES = ["delivered", "bounced", "failed", "complained"] as const;
export const DELIVERY_REFRESH_BATCH = 25;
export const MAX_SEND_ATTEMPTS = 3;
export const STUCK_SEND_AGE_MINUTES = 10;

export type { EmailDeliveryStatus, InvoiceEmail, InvoiceRow } from "../mcubedAr";
export { formatInvoiceNumber as formatMcbiNumber };

export type ArEmailStatus = EmailSendStatus;

export type ArEmailLog = {
  id: string;
  invoice_id: string;
  to_email: string;
  idempotency_key: string;
  status: ArEmailStatus;
  resend_id: string | null;
  error: string | null;
  attempts: number;
  sent_at: string | null;
  delivery_status: string | null;
  delivery_checked_at: string | null;
};

export type InvoiceDoc = Pick<
  InvoiceRow,
  "id" | "customerName" | "mcbiNumber" | "displayNumber" | "amountCents" | "invoiceDate" | "periodStart" | "periodEnd"
>;

/** DB column, matching #395 generate.ts (`ins.id::text`). */
export function dbEmailIdempotencyKey(invoiceId: string) {
  return String(invoiceId || "").trim();
}

/** Resend HTTP Idempotency-Key. Confirmed manual retries suffix the attempt. */
export function resendIdempotencyKey(invoiceId: string, attempt?: number) {
  const id = String(invoiceId || "").trim();
  const n = Number(attempt) || 0;
  if (n > 1) return "mcubed-ar-" + id + "-r" + String(n);
  return "mcubed-ar-" + id;
}

export function emailIdempotencyKey(invoiceId: string, attempt?: number) {
  return resendIdempotencyKey(invoiceId, attempt);
}

/** Neon returns timestamptz as Date. Never String(date) — that writes locale TZ text Postgres rejects. */
export function isoStamp(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  const text = String(value).trim();
  if (!text) return null;
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? text : parsed.toISOString();
}

export function serializeArEmail(row: ArEmailLog | null | undefined) {
  if (!row) return null;
  return {
    status: row.status,
    deliveryStatus: row.delivery_status,
    resendId: row.resend_id,
    toEmail: row.to_email,
    sentAt: row.sent_at,
    error: row.error || null,
    sendGate: sendGateForEmail(row.to_email),
  };
}

export function isTerminalDelivery(status: string | null | undefined) {
  const key = String(status || "").trim().toLowerCase();
  for (let i = 0; i < TERMINAL_DELIVERY_STATUSES.length; i++) {
    if (TERMINAL_DELIVERY_STATUSES[i] === key) return true;
  }
  return false;
}

export function terminalDeliveryStatus(raw: string | null | undefined): EmailDeliveryStatus | null {
  const key = String(raw || "").trim().toLowerCase();
  if (key === "delivered" || key === "bounced" || key === "complained" || key === "failed") return key;
  return null;
}
