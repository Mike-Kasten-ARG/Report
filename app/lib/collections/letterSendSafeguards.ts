/**
 * Collections letter outbound safeguards.
 *
 * HARD RULE: live bulk send to real customers is disabled. Flip
 * LIVE_COLLECTIONS_BULK_SEND_ENABLED only in an explicit future PR after
 * staging / provider work. Env `COLLECTIONS_LETTER_SEND_MODE=live` is ignored.
 */

import { normalizeCustomerEmail, type CustomerEmailResolution } from "./customerEmailXref";

/** Dead switch. Must stay false until a dedicated live-send PR. */
export const LIVE_COLLECTIONS_BULK_SEND_ENABLED = false;

export const LETTERS_SENDS_PATH = "/api/collections/letters/sends";
export const LETTERS_SENDS_BOUNCE_PATH = "/api/collections/letters/sends/bounce";

export type LetterSendMode = "preview" | "dry_run" | "mock";
export type LetterSendProvider = "none" | "mock";
export type LetterSendDisposition = "would_send" | "skip" | "block";

export type LetterSendLedgerStatus =
  | "preview"
  | "dry_run"
  | "mocked"
  | "skipped"
  | "blocked"
  | "failed"
  | "bounced";

export type LetterSendSkipReason =
  | "xref_not_loaded"
  | "missing_email"
  | "invalid_email"
  | "unknown_customer"
  | "no_invoices"
  | "customer_cap"
  | "already_sent"
  | "live_send_blocked"
  | "mailer_unconfigured";

export type DuplicateLetterSend = {
  id: string;
  when: string;
  recipient: string | null;
  status: string;
};

export type LetterSendDecision = {
  disposition: LetterSendDisposition;
  skipReason: LetterSendSkipReason | null;
  duplicateOf: string | null;
};

export function resolveLetterSendMode(env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env): LetterSendMode {
  const raw = String(env.COLLECTIONS_LETTER_SEND_MODE || env.COLLECTIONS_LETTER_BLAST_MODE || "mock")
    .trim()
    .toLowerCase();
  if (raw === "live" || raw === "production" || raw === "resend" || raw === "prod") {
    return "mock";
  }
  if (raw === "dry_run" || raw === "dry-run" || raw === "preview") return "dry_run";
  return "mock";
}

export function liveBulkSendBlocked(): boolean {
  return !LIVE_COLLECTIONS_BULK_SEND_ENABLED;
}

export function assertLiveBulkSendBlocked() {
  if (LIVE_COLLECTIONS_BULK_SEND_ENABLED) {
    throw new Error("LIVE_COLLECTIONS_BULK_SEND_ENABLED is on — refuse this build.");
  }
}

export function invoiceFingerprint(invoiceIds: string[]): string {
  const seen: Record<string, boolean> = {};
  const out: string[] = [];
  const list = Array.isArray(invoiceIds) ? invoiceIds : [];
  for (let i = 0; i < list.length; i++) {
    const id = String(list[i] == null ? "" : list[i]).trim().toLowerCase();
    if (!id || seen[id]) continue;
    seen[id] = true;
    out.push(id);
  }
  out.sort();
  return out.join("|");
}

export function classifyTypedEmail(value: unknown): { raw: string; email: string | null; invalid: boolean } {
  const raw = String(value == null ? "" : value).trim();
  if (!raw) return { raw: "", email: null, invalid: false };
  const email = normalizeCustomerEmail(raw);
  if (!email) return { raw: raw, email: null, invalid: true };
  return { raw: raw, email: email, invalid: false };
}

export function decideLetterSendDisposition(opts: {
  customerId: string;
  invoiceIds: string[];
  resolution: CustomerEmailResolution;
  duplicate?: DuplicateLetterSend | null;
  liveEnabled?: boolean;
}): LetterSendDecision {
  const customerId = String(opts.customerId || "").trim();
  if (!customerId) {
    return { disposition: "skip", skipReason: "unknown_customer", duplicateOf: null };
  }
  if (!opts.invoiceIds || !opts.invoiceIds.length) {
    return { disposition: "skip", skipReason: "no_invoices", duplicateOf: null };
  }
  if (opts.liveEnabled === true || LIVE_COLLECTIONS_BULK_SEND_ENABLED) {
    return { disposition: "block", skipReason: "live_send_blocked", duplicateOf: null };
  }
  if (opts.resolution.status === "invalid") {
    return { disposition: "block", skipReason: "invalid_email", duplicateOf: null };
  }
  const duplicate = opts.duplicate || null;
  if (duplicate && duplicate.id) {
    return { disposition: "skip", skipReason: "already_sent", duplicateOf: duplicate.id };
  }
  if (opts.resolution.status === "found" && opts.resolution.email) {
    return { disposition: "would_send", skipReason: null, duplicateOf: null };
  }
  if (opts.resolution.status === "missing") {
    return { disposition: "skip", skipReason: "missing_email", duplicateOf: null };
  }
  return { disposition: "skip", skipReason: "xref_not_loaded", duplicateOf: null };
}

export function mockProviderMessageId(sendId: string): string {
  return "mock_" + String(sendId || "letter").replace(/[^A-Za-z0-9_-]+/g, "").slice(0, 40);
}

export function dispatchMockLetterSend(opts: {
  mode: LetterSendMode;
  sendId: string;
  to: string;
}): { ok: true; provider: LetterSendProvider; providerMessageId: string | null; status: "dry_run" | "mocked" } {
  assertLiveBulkSendBlocked();
  const email = normalizeCustomerEmail(opts.to);
  if (!email) {
    throw new Error("Mock send refused — recipient is not a valid email.");
  }
  if (opts.mode === "dry_run" || opts.mode === "preview") {
    return { ok: true, provider: "none", providerMessageId: null, status: "dry_run" };
  }
  return {
    ok: true,
    provider: "mock",
    providerMessageId: mockProviderMessageId(opts.sendId),
    status: "mocked",
  };
}

export type LetterSendEvent = {
  id: string;
  when: string;
  customerId: string;
  customerName: string | null;
  recipient: string | null;
  emailStatus: string | null;
  emailSource: string | null;
  subject: string | null;
  filename: string | null;
  messageText: string | null;
  invoiceIds: string[];
  invoiceFingerprint: string;
  sendMode: string;
  status: LetterSendLedgerStatus | string;
  skipReason: string | null;
  error: string | null;
  provider: string;
  providerMessageId: string | null;
  duplicateOf: string | null;
  template: { id: string; key: string; name: string };
  user: { id: string | null; username: string | null };
};

export function letterSendStatusLabel(status: string): string {
  if (status === "dry_run") return "Dry-run";
  if (status === "mocked") return "Mocked";
  if (status === "skipped") return "Skipped";
  if (status === "blocked") return "Blocked";
  if (status === "failed") return "Failed";
  if (status === "bounced") return "Bounced";
  if (status === "preview") return "Preview";
  if (status === "sent") return "Sent";
  return status || "Unknown";
}

export function letterSendSkipLabel(reason: string | null | undefined): string {
  if (reason === "missing_email") return "Missing email — skipped";
  if (reason === "invalid_email") return "Invalid email — blocked";
  if (reason === "xref_not_loaded") return "Xref not loaded — skipped";
  if (reason === "already_sent") return "Already recorded for this customer + invoices";
  if (reason === "live_send_blocked") return "Live bulk send is blocked";
  if (reason === "unknown_customer") return "Unknown customer — skipped";
  if (reason === "no_invoices") return "No invoices — skipped";
  if (reason === "customer_cap") return "Over customer cap — skipped";
  if (reason === "mailer_unconfigured") return "Live mailer unused — mocked path only";
  return "";
}
