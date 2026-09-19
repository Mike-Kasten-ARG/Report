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
