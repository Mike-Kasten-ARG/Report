/**
 * Pure mapping for the Collections letter send ledger.
 * Keep this file off the database client so UI tests can import it.
 */

import { parseHistoryDate, parseHistoryLimit, parseInvoiceIdsJson } from "./letterHistory";
import { resolveLetterType, type CollectionLetterType } from "./letterTypes";
import { invoiceFingerprint, type LetterSendEvent } from "./letterSendSafeguards";

export type LetterSendFilters = {
  customerId: string | null;
  invoiceId: string | null;
  letterTypeId: string | null;
  status: string | null;
  from: string | null;
  to: string | null;
  limit: number;
};

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function isoTimestamp(value: unknown): string {
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const d = new Date(String(value || ""));
  if (!isNaN(d.getTime())) return d.toISOString();
  return new Date().toISOString();
}

export function mapLetterSendRow(row: unknown, catalog?: CollectionLetterType[] | null): LetterSendEvent {
  const rec = asRecord(row);
  const letterType = resolveLetterType(rec.letter_type_id ?? rec.letterTypeId, catalog) || {
    id: text(rec.letter_type_id ?? rec.letterTypeId) || "unknown",
    key: text(rec.letter_type_id ?? rec.letterTypeId) || "unknown",
    name: text(rec.letter_type_id ?? rec.letterTypeId) || "unknown",
  };
  const invoiceIds = parseInvoiceIdsJson(rec.invoice_ids ?? rec.invoiceIds);
  return {
    id: text(rec.id),
    when: isoTimestamp(rec.created_at ?? rec.when ?? rec.createdAt),
    customerId: text(rec.customer_id ?? rec.customerId),
    customerName: text(rec.customer_name ?? rec.customerName) || null,
    recipient: text(rec.recipient_email ?? rec.recipient) || null,
    emailStatus: text(rec.email_status ?? rec.emailStatus) || null,
    emailSource: text(rec.email_source ?? rec.emailSource) || null,
    subject: text(rec.subject) || null,
    filename: text(rec.filename) || null,
    messageText: text(rec.message_text ?? rec.messageText) || null,
    invoiceIds: invoiceIds,
    invoiceFingerprint: text(rec.invoice_fingerprint ?? rec.invoiceFingerprint) || invoiceFingerprint(invoiceIds),
    sendMode: text(rec.send_mode ?? rec.sendMode) || "mock",
    status: text(rec.status) || "failed",
    skipReason: text(rec.skip_reason ?? rec.skipReason) || null,
    error: text(rec.error) || null,
    provider: text(rec.provider) || "none",
    providerMessageId: text(rec.provider_message_id ?? rec.providerMessageId) || null,
    duplicateOf: text(rec.duplicate_of ?? rec.duplicateOf) || null,
    template: { id: letterType.id, key: letterType.key, name: letterType.name },
    user: {
      id: text(rec.created_by_user_id ?? rec.createdByUserId) || null,
      username: text(rec.created_by ?? rec.createdBy) || null,
    },
  };
}

export function parseLetterSendQuery(
  searchParams: URLSearchParams | Record<string, string | string[] | undefined> | null | undefined
): LetterSendFilters {
  const get = function (key: string): string {
    if (!searchParams) return "";
    if (typeof (searchParams as URLSearchParams).get === "function") {
      return text((searchParams as URLSearchParams).get(key));
    }
    const rec = searchParams as Record<string, string | string[] | undefined>;
    const value = rec[key];
    if (Array.isArray(value)) return text(value[0]);
    return text(value);
  };
  const letterTypeRaw = get("letterTypeId") || get("letterType") || get("key");
  const letterType = resolveLetterType(letterTypeRaw);
  const status = get("status").toLowerCase();
  return {
    customerId: get("customerId") || get("customer_id") || null,
    invoiceId: get("invoiceId") || get("invoice_id") || get("invoice") || null,
    letterTypeId: letterType ? letterType.id : letterTypeRaw || null,
    status: status || null,
    from: parseHistoryDate(get("from") || get("fromDate")),
    to: parseHistoryDate(get("to") || get("toDate")),
    limit: parseHistoryLimit(get("limit")),
  };
}
