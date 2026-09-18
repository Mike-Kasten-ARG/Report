/**
 * Letter history log: one append-only row per assign, PDF print pack, or blast email.
 * Stored in public.collection_letter_assignments (same table as #119).
 *
 * GET /api/collections/letters/history
 *   ?customerId=&invoiceId=&letterTypeId=&action=assign|pdf|email&from=&to=&limit=
 */

import { LETTER_TYPES, resolveLetterType, uniqueInvoiceIds, type CollectionLetterType } from "./letterTypes";

export const LETTER_HISTORY_ACTIONS = ["assign", "pdf", "email"] as const;
export type LetterHistoryAction = (typeof LETTER_HISTORY_ACTIONS)[number];

export type LetterHistoryEvent = {
  id: string;
  action: LetterHistoryAction;
  when: string;
  user: { id: string | null; username: string | null };
  template: { id: string; key: string; name: string };
  invoiceIds: string[];
  customerId: string | null;
};

export type LetterHistoryFilters = {
  customerId: string | null;
  invoiceId: string | null;
  letterTypeId: string | null;
  action: LetterHistoryAction | null;
  from: string | null;
  to: string | null;
  limit: number;
};

export const LETTER_HISTORY_LIMIT_DEFAULT = 100;
export const LETTER_HISTORY_LIMIT_MAX = 500;

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

/** YYYY-MM-DD calendar day, or null. */
export function parseHistoryDate(value: unknown): string | null {
  const raw = text(value);
  if (!raw || raw === "null" || raw === "undefined") return null;
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return null;
  }
  return match[1] + "-" + match[2] + "-" + match[3];
}

export function parseLetterHistoryAction(value: unknown): LetterHistoryAction | null {
  const raw = text(value).toLowerCase();
  if (raw === "assign" || raw === "pdf" || raw === "email") return raw;
  if (raw === "print" || raw === "printed") return "pdf";
  if (raw === "emailed" || raw === "blast" || raw === "blast-email") return "email";
  return null;
}

export function parseHistoryLimit(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return LETTER_HISTORY_LIMIT_DEFAULT;
  return Math.min(LETTER_HISTORY_LIMIT_MAX, Math.max(1, Math.floor(n)));
}

function firstParam(value: string | string[] | null | undefined): string {
  if (Array.isArray(value)) return text(value[0]);
  return text(value);
}

export function parseLetterHistoryQuery(
  searchParams: URLSearchParams | Record<string, string | string[] | undefined> | null | undefined
): LetterHistoryFilters {
  const get = function (key: string): string {
    if (!searchParams) return "";
    if (typeof (searchParams as URLSearchParams).get === "function") {
      return text((searchParams as URLSearchParams).get(key));
    }
    const rec = searchParams as Record<string, string | string[] | undefined>;
    return firstParam(rec[key]);
  };
  const letterTypeRaw = get("letterTypeId") || get("letterType") || get("key") || get("template");
  const letterType = resolveLetterType(letterTypeRaw);
  const invoiceRaw = get("invoiceId") || get("invoice_id") || get("invoiceNum") || get("invoice");
  const invoiceIds = uniqueInvoiceIds(invoiceRaw ? [invoiceRaw] : []);
  return {
    customerId: get("customerId") || get("customer_id") || null,
    invoiceId: invoiceIds[0] || null,
    letterTypeId: letterType ? letterType.id : letterTypeRaw || null,
    action: parseLetterHistoryAction(get("action")),
    from: parseHistoryDate(get("from") || get("fromDate")),
    to: parseHistoryDate(get("to") || get("toDate")),
    limit: parseHistoryLimit(get("limit")),
  };
}

export function letterTypeForHistory(id: unknown, catalog?: CollectionLetterType[] | null): CollectionLetterType {
  const resolved = resolveLetterType(id, catalog);
  if (resolved) return resolved;
  const fallback = text(id) || "unknown";
  return { id: fallback, key: fallback, name: fallback };
}

export function parseInvoiceIdsJson(value: unknown): string[] {
  if (Array.isArray(value)) return uniqueInvoiceIds(value);
  if (typeof value === "string") {
    const raw = value.trim();
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return uniqueInvoiceIds(parsed);
    } catch {
      return uniqueInvoiceIds(raw.split(","));
    }
  }
  return [];
}

function isoTimestamp(value: unknown): string {
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const d = new Date(String(value || ""));
  if (!isNaN(d.getTime())) return d.toISOString();
  return new Date().toISOString();
}

export function mapLetterHistoryRow(row: unknown, catalog?: CollectionLetterType[] | null): LetterHistoryEvent {
  const rec = asRecord(row);
  const template = letterTypeForHistory(rec.letter_type_id ?? rec.letterTypeId, catalog);
  const action = parseLetterHistoryAction(rec.action) || "assign";
  const username = text(rec.assigned_by ?? rec.assignedBy) || null;
  const userId = text(rec.assigned_by_user_id ?? rec.assignedByUserId) || null;
  return {
    id: text(rec.id),
    action: action,
    when: isoTimestamp(rec.created_at ?? rec.when ?? rec.createdAt),
    user: { id: userId, username: username },
    template: { id: template.id, key: template.key, name: template.name },
    invoiceIds: parseInvoiceIdsJson(rec.invoice_ids ?? rec.invoiceIds),
    customerId: text(rec.customer_id ?? rec.customerId) || null,
  };
}

export function letterHistoryKnownTypeIds(): string[] {
  return LETTER_TYPES.map(function (row) {
    return row.id;
  });
}
