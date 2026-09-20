/** Shared print-pack / preview formatting. No I/O. */

import { formatDateLong, formatMoneyExact } from "../format/display";

export const LETTER_BRAND = "Ask Mike Collections";
export const LETTER_SENDER_FALLBACK = "MCubed Collections";

export function letterSenderName(senderName?: string | null, tenantName?: string | null) {
  return String(senderName || "").trim() || String(tenantName || "").trim() || LETTER_SENDER_FALLBACK;
}

export function formatLetterMoney(value: number) {
  return formatMoneyExact(Number.isFinite(value) ? value : 0, "signed", "$0.00");
}

export function formatLetterDate(value: string | null | undefined) {
  const raw = String(value || "").trim();
  if (!raw) return "-";
  const label = formatDateLong(raw, "");
  return label || raw;
}

export function formatDaysPastDue(value: number) {
  const n = Math.max(0, Number.isFinite(value) ? Math.round(value) : 0);
  if (n === 0) return "Current";
  return n === 1 ? "1 day" : n.toLocaleString("en-US") + " days";
}

export function letterSourceLabel(source?: string | null) {
  return source === "missing-master" ? "master text missing" : "Letter Type Master";
}

/** Name invoices in letter prose. Larger packs point at the statement table. */
export const LETTER_INVOICE_PROSE_MAX = 12;

function cleanInvoiceIds(ids: string[] | null | undefined): string[] {
  const out: string[] = [];
  const list = Array.isArray(ids) ? ids : [];
  for (let i = 0; i < list.length; i++) {
    const id = String(list[i] == null ? "" : list[i]).trim();
    if (id) out.push(id);
  }
  return out;
}

export function invoiceCountLabel(count: number) {
  const n = Math.max(0, Math.round(Number(count) || 0));
  return n.toLocaleString("en-US") + " invoice" + (n === 1 ? "" : "s");
}

/** `{invoiceId}` fill: one id, a short list, or a complete-statement pointer. */
export function invoiceIdsForLetterCopy(ids: string[] | null | undefined): string {
  const clean = cleanInvoiceIds(ids);
  if (!clean.length) return "—";
  if (clean.length === 1) return clean[0];
  if (clean.length <= LETTER_INVOICE_PROSE_MAX) return clean.join(", ");
  return invoiceCountLabel(clean.length) + " listed below";
}

export function remittanceInvoiceReference(ids: string[] | null | undefined): string {
  const clean = cleanInvoiceIds(ids);
  if (clean.length === 1) return " Reference invoice " + clean[0] + " on your remittance.";
  if (clean.length > 1 && clean.length <= LETTER_INVOICE_PROSE_MAX) {
    return " Reference invoice(s) " + clean.join(", ") + " on your remittance.";
  }
  if (clean.length > LETTER_INVOICE_PROSE_MAX) {
    return " Reference the " + invoiceCountLabel(clean.length) + " listed above on your remittance.";
  }
  return " Reference the invoices listed above on your remittance.";
}
