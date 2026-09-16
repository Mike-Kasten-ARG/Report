/**
 * Optional pause-chase flag.
 *
 * Effective pause = explicit row (paused=true) OR an open promise-to-pay
 * on the same customer/invoice (public.collection_promises.status = 'open'
 * when that table exists — Coder 5 / PR #123). Missing PTP table is fine.
 */

export const CHASE_PAUSE_REASONS = ["open-ptp", "manual"] as const;
export type ChasePauseReason = (typeof CHASE_PAUSE_REASONS)[number];

export type ChasePauseRow = {
  id: string;
  scopeKey: string;
  customerId: string | null;
  invoiceId: string | null;
  paused: boolean;
  reason: string | null;
  pausedBy: string | null;
  pausedByUserId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ChasePauseStatus = {
  pauseChase: boolean;
  paused: boolean;
  openPtp: boolean;
  reason: string | null;
  customerId: string | null;
  invoiceId: string | null;
  matching: ChasePauseRow[];
};

export type ChasePauseWrite = {
  customerId: string | null;
  invoiceId: string | null;
  paused: boolean;
  reason: string | null;
};

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

export function chasePauseScopeKey(customerId?: string | null, invoiceId?: string | null): string | null {
  const customer = text(customerId).slice(0, 80);
  const invoice = text(invoiceId).slice(0, 80);
  if (!customer && !invoice) return null;
  if (customer && invoice) return "c:" + customer + "|i:" + invoice;
  if (customer) return "c:" + customer;
  return "i:" + invoice;
}

/** Explicit pause rows that apply to this customer/invoice (invoice inherits customer pause). */
export function matchingChasePauseKeys(customerId?: string | null, invoiceId?: string | null): string[] {
  const customer = text(customerId).slice(0, 80);
  const invoice = text(invoiceId).slice(0, 80);
  const keys: string[] = [];
  const seen: Record<string, boolean> = {};
  function add(key: string | null) {
    if (!key || seen[key]) return;
    seen[key] = true;
    keys.push(key);
  }
  add(chasePauseScopeKey(customer, invoice));
  if (customer && invoice) add(chasePauseScopeKey(customer, null));
  if (invoice) add(chasePauseScopeKey(null, invoice));
  return keys;
}

export function parseChasePauseReason(value: unknown): string | null {
  const raw = text(value);
  if (!raw) return null;
  const key = raw.toLowerCase().replace(/[_\s]+/g, "-");
  if (key === "open-ptp" || key === "ptp" || key === "promise" || key === "promise-to-pay") return "open-ptp";
  if (key === "manual") return "manual";
  return raw.slice(0, 80);
}

export function parsePausedFlag(value: unknown, fallback = true): boolean {
  if (value == null || value === "") return fallback;
  if (typeof value === "boolean") return value;
  const raw = text(value).toLowerCase();
  if (raw === "1" || raw === "true" || raw === "yes" || raw === "paused") return true;
  if (raw === "0" || raw === "false" || raw === "no" || raw === "resume") return false;
  return fallback;
}

export function parseChasePauseBody(body: unknown): ChasePauseWrite | { error: string } {
  const rec = asRecord(body);
  const customerId = text(rec.customerId ?? rec.customer_id).slice(0, 80) || null;
  const invoiceId = text(rec.invoiceId ?? rec.invoice_id ?? rec.invoiceNum ?? rec.invoice_num).slice(0, 80) || null;
  if (!customerId && !invoiceId) {
    return { error: "customerId or invoiceId is required" };
  }
  const paused = parsePausedFlag(rec.paused ?? rec.pauseChase ?? rec.pause_chase, true);
  let reason = parseChasePauseReason(rec.reason);
  if (!reason) reason = paused ? "manual" : null;
  return {
    customerId: customerId,
    invoiceId: invoiceId,
    paused: paused,
    reason: reason,
  };
}

export function isChasePauseWriteError(
  value: ChasePauseWrite | { error: string }
): value is { error: string } {
  return !!(value as { error?: string }).error;
}

/**
 * Effective chase pause: explicit flag OR open PTP.
 * Unpausing the explicit row does not resume chase while a PTP is still open.
 */
export function effectivePauseChase(opts: { paused?: boolean; openPtp?: boolean }): boolean {
  return !!opts.paused || !!opts.openPtp;
}

export function pauseChaseReason(opts: { paused?: boolean; openPtp?: boolean; reason?: string | null }): string | null {
  if (opts.openPtp) return opts.reason && opts.reason !== "manual" ? opts.reason : "open-ptp";
  if (opts.paused) return opts.reason || "manual";
  return null;
}

export function isoTimestamp(value: unknown): string {
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const d = new Date(String(value || ""));
  if (!isNaN(d.getTime())) return d.toISOString();
  return new Date().toISOString();
}

export function mapChasePauseRow(row: unknown): ChasePauseRow {
  const rec = asRecord(row);
  return {
    id: text(rec.id),
    scopeKey: text(rec.scope_key ?? rec.scopeKey),
    customerId: text(rec.customer_id ?? rec.customerId) || null,
    invoiceId: text(rec.invoice_id ?? rec.invoiceId) || null,
    paused: rec.paused === true || rec.paused === "t" || rec.paused === "true" || rec.paused === 1,
    reason: text(rec.reason) || null,
    pausedBy: text(rec.paused_by ?? rec.pausedBy) || null,
    pausedByUserId: text(rec.paused_by_user_id ?? rec.pausedByUserId) || null,
    createdAt: isoTimestamp(rec.created_at ?? rec.createdAt),
    updatedAt: isoTimestamp(rec.updated_at ?? rec.updatedAt),
  };
}
