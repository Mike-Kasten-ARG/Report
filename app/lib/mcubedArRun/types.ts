export const MCUBED_AR_ISSUER = "M Cubed Business Insights LLC";
export const MCUBED_AR_FROM = "M Cubed Business Insights <info@mcubedbi.net>";
export const MCUBED_AR_REPLY_TO = "info@mcubedbi.net";
export const MCUBED_AR_CONTACT = "info@mcubedbi.net";
export const MCUBED_AR_TERMS = "Due on receipt";
export const HELD_CPO_LABEL = "Held: needs CPO approval";
export const MCUBED_AR_TZ = "America/New_York";
export const MCUBED_AR_AUTOSEND_ENV = "MCUBED_AR_AUTOSEND";
export const MCUBED_AR_ALLOWLIST_ENV = "MCUBED_AR_SEND_ALLOWLIST";
export const TERMINAL_DELIVERY_STATUSES = ["delivered", "bounced", "failed", "complained"] as const;
export const DELIVERY_REFRESH_BATCH = 25;

export type ArCycle = "monthly" | "quarterly";
export type ArInvoiceSource = "manual" | "template";
export type ArInvoiceStatus = "open" | "paid" | "void";
export type ArEmailStatus = "pending" | "sending" | "sent" | "held" | "failed";

export type ArTemplate = {
  id: string;
  tenant_id: string;
  customer_name: string;
  cycle: ArCycle;
  amount_cents: number;
  recipient_email: string;
  start_date: string;
  anchor_day: number;
  auto_send: boolean;
  active: boolean;
  paused_at: string | null;
};

export type ArPeriod = {
  period_start: string;
  period_end: string;
};

export type ArInvoice = {
  id: string;
  source: ArInvoiceSource;
  tenant_id: string;
  customer_name: string;
  customer_key: string;
  mcbi_number: string;
  external_inv_no: string | null;
  amount_cents: number;
  invoice_date: string;
  period_start: string;
  period_end: string;
  template_id: string | null;
  status: ArInvoiceStatus;
  paid_date: string | null;
  paid_ledger_id: string | null;
};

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

export type ArEmailShape = {
  id: string;
  invoice_id: string;
  to_email: string;
  status: ArEmailStatus;
  resend_id: string | null;
  error: string | null;
  attempts: number;
  sent_at: string | null;
  delivery_status: string | null;
  delivery_checked_at: string | null;
  label?: string;
};

export type PlannedInvoice = {
  template_id: string;
  tenant_id: string;
  customer_name: string;
  customer_key: string;
  amount_cents: number;
  invoice_date: string;
  period_start: string;
  period_end: string;
  recipient_email: string;
  auto_send: boolean;
};

export type ArTx = {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
};

export function formatMcbiNumber(n: number) {
  const num = Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
  return "MCBI-" + String(num).padStart(6, "0");
}

export function emailIdempotencyKey(invoiceId: string) {
  return "mcubed-ar-" + String(invoiceId || "").trim();
}

export function customerKeyFor(template: Pick<ArTemplate, "tenant_id" | "customer_name">) {
  return String(template.tenant_id || "").trim() + "|" + String(template.customer_name || "").trim().toLowerCase();
}

export function serializeArEmail(row: ArEmailLog | null | undefined): ArEmailShape | null {
  if (!row) return null;
  const held = row.status === "held";
  return {
    id: row.id,
    invoice_id: row.invoice_id,
    to_email: row.to_email,
    status: row.status,
    resend_id: row.resend_id,
    error: row.error,
    attempts: row.attempts,
    sent_at: row.sent_at,
    delivery_status: row.delivery_status,
    delivery_checked_at: row.delivery_checked_at,
    label: held ? HELD_CPO_LABEL : undefined,
  };
}

export function isTerminalDelivery(status: string | null | undefined) {
  const key = String(status || "").trim().toLowerCase();
  for (let i = 0; i < TERMINAL_DELIVERY_STATUSES.length; i++) {
    if (TERMINAL_DELIVERY_STATUSES[i] === key) return true;
  }
  return false;
}
