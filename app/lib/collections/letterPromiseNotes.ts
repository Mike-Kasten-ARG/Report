import { displayPromiseStatus, invoiceIdsFromDb, parseFollowUpAt } from "./promiseModel";

export type LetterPromiseNote = {
  followUpAt: string;
  status: string;
  amount: number;
  broken: boolean;
};

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function money(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function rankNote(note: LetterPromiseNote) {
  if (note.broken) return 0;
  if (note.status === "open") return 1;
  return 2;
}

function prefer(current: LetterPromiseNote | undefined, next: LetterPromiseNote) {
  if (!current) return next;
  const a = rankNote(current);
  const b = rankNote(next);
  if (b < a) return next;
  if (b > a) return current;
  if (next.followUpAt && current.followUpAt && next.followUpAt < current.followUpAt) return next;
  return current;
}

/** Attach the most relevant open/broken PTP per invoice id (case-insensitive). */
export function indexPromiseNotes(
  rows: Array<{
    invoiceNum?: unknown;
    invoiceIds?: unknown;
    amount?: unknown;
    followUpAt?: unknown;
    status?: unknown;
  }>
): Record<string, LetterPromiseNote> {
  const out: Record<string, LetterPromiseNote> = {};
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const followUpAt = parseFollowUpAt(row.followUpAt) || "";
    const status = displayPromiseStatus(text(row.status) || "open", followUpAt);
    const note: LetterPromiseNote = {
      followUpAt: followUpAt,
      status: status,
      amount: money(row.amount),
      broken: status === "broken",
    };
    const ids = invoiceIdsFromDb(row.invoiceIds, row.invoiceNum);
    for (let j = 0; j < ids.length; j++) {
      const key = ids[j].toLowerCase();
      out[key] = prefer(out[key], note);
    }
  }
  return out;
}

export function promiseNoteForInvoice(
  promises: Record<string, LetterPromiseNote | null | undefined> | null | undefined,
  invoiceId: string
): LetterPromiseNote | null {
  if (!promises) return null;
  const key = String(invoiceId || "").trim().toLowerCase();
  if (!key) return null;
  return promises[key] || promises[invoiceId] || null;
}

export function promiseNotesForInvoices(
  promises: Record<string, LetterPromiseNote | null | undefined> | null | undefined,
  invoiceIds: string[]
): LetterPromiseNote[] {
  const seen: Record<string, boolean> = {};
  const out: LetterPromiseNote[] = [];
  for (let i = 0; i < invoiceIds.length; i++) {
    const note = promiseNoteForInvoice(promises, invoiceIds[i]);
    if (!note) continue;
    const key = note.followUpAt + "|" + note.status + "|" + note.amount;
    if (seen[key]) continue;
    seen[key] = true;
    out.push(note);
  }
  return out;
}
