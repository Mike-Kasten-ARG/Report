/** Shared print-pack / preview formatting. No I/O. */

export const LETTER_BRAND = "Ask Mike Collections";
export const LETTER_SENDER_FALLBACK = "MCubed Collections";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function letterSenderName(senderName?: string | null, tenantName?: string | null) {
  return String(senderName || "").trim() || String(tenantName || "").trim() || LETTER_SENDER_FALLBACK;
}

export function formatLetterMoney(value: number) {
  const n = Number.isFinite(value) ? value : 0;
  const sign = n < 0 ? "-" : "";
  return (
    sign +
    "$" +
    Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  );
}

export function formatLetterDate(value: string | null | undefined) {
  const raw = String(value || "").trim();
  if (!raw) return "-";
  const iso = raw.slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return raw;
  const month = MONTHS[Number(m[2]) - 1];
  if (!month) return iso;
  return month + " " + Number(m[3]) + ", " + m[1];
}

export function formatDaysPastDue(value: number) {
  const n = Math.max(0, Number.isFinite(value) ? Math.round(value) : 0);
  if (n === 0) return "Current";
  return n === 1 ? "1 day" : n.toLocaleString("en-US") + " days";
}

export function letterSourceLabel(source?: string | null) {
  return source === "missing-master" ? "master text missing" : "Letter Type Master";
}
