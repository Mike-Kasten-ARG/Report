/**
 * Types and labels for the Collections outbound letter-send ledger.
 * History / KPI reads only — bulk letter send is gone.
 */

export const LETTERS_SENDS_PATH = "/api/collections/letters/sends";
export const LETTERS_SENDS_BOUNCE_PATH = "/api/collections/letters/sends/bounce";

export type LetterSendMode = "preview" | "dry_run" | "mock";
export type LetterSendProvider = "none" | "mock";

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
