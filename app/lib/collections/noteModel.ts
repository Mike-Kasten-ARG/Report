/**
 * Promise notes + collection call logs.
 * Same `collection_notes` table as PR #123 — type + optional PTP/invoice links.
 * Do not fork a second notes store. PTP scoring stays on collection_promises.
 */

import { isUuid } from "./ids";
import { invoiceIdsFromDb, parseInvoiceIds } from "./promiseModel";

export const NOTE_TYPES = ["call_log", "promise_note", "exception_note"] as const;
export type CollectionNoteType = (typeof NOTE_TYPES)[number];

export const DEFAULT_NOTE_TYPE: CollectionNoteType = "call_log";

const PROMISE_NOTE_ALIASES: Record<string, true> = {
  promise_note: true,
  promise: true,
  ptp: true,
  promisenote: true,
  promise_to_pay: true,
};

const CALL_LOG_ALIASES: Record<string, true> = {
  call_log: true,
  call: true,
  log: true,
  calllog: true,
  call_note: true,
  callnote: true,
  note: true,
};

const EXCEPTION_NOTE_ALIASES: Record<string, true> = {
  exception_note: true,
  exception: true,
  exceptions: true,
  dispute: true,
  disputes: true,
  exceptionnote: true,
};

function normalizeNoteTypeKey(value: unknown): string {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

export function parseNoteType(value: unknown, fallback: CollectionNoteType = DEFAULT_NOTE_TYPE): CollectionNoteType {
  const raw = normalizeNoteTypeKey(value);
  if (PROMISE_NOTE_ALIASES[raw]) return "promise_note";
  if (EXCEPTION_NOTE_ALIASES[raw]) return "exception_note";
  if (CALL_LOG_ALIASES[raw]) return "call_log";
  return fallback;
}

/** Query filter. Empty / `all` means no type restriction. */
export function parseNoteTypeFilter(value: unknown): CollectionNoteType | null {
  const raw = normalizeNoteTypeKey(value);
  if (!raw || raw === "all") return null;
  return parseNoteType(raw);
}

export function noteTypeLabel(value: unknown): string {
  const type = parseNoteType(value);
  if (type === "promise_note") return "Promise note";
  if (type === "exception_note") return "Exception note";
  return "Call log";
}

export function parseLinkedPromiseId(value: unknown): string | null {
  const id = String(value == null ? "" : value).trim();
  return isUuid(id) ? id : null;
}

export function noteInvoiceIds(invoiceIds: unknown, invoiceNum?: unknown): string[] {
  return parseInvoiceIds(invoiceIds, invoiceNum);
}

export function noteInvoiceIdsFromDb(invoiceIds: unknown, invoiceNum?: unknown): string[] {
  return invoiceIdsFromDb(invoiceIds, invoiceNum);
}

export function noteTypeAuditLabel(value: unknown): string {
  const type = parseNoteType(value);
  if (type === "promise_note") return "promise note";
  if (type === "exception_note") return "exception note";
  return "call log";
}
