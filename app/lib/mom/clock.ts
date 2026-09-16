export const MOM_TIMEZONE = "America/New_York";

const MONTH_LONG = [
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

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export type NyDateParts = {
  year: number;
  month: number;
  day: number;
};

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

export function nyParts(now = new Date()): NyDateParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: MOM_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const num = (type: string) => {
    const part = parts.filter((p) => p.type === type)[0];
    return parseInt(part ? part.value : "0", 10);
  };
  return { year: num("year"), month: num("month"), day: num("day") };
}

export function monthKeyFromParts(year: number, month: number) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) return "";
  return year + "-" + pad2(month);
}

export function currentMonthKey(now = new Date()) {
  const parts = nyParts(now);
  return monthKeyFromParts(parts.year, parts.month);
}

export function parseMonthKey(value: unknown): { year: number; month: number } | null {
  const text = String(value || "").trim();
  const match = /^([0-9]{4})-([0-9]{2})$/.exec(text);
  if (!match) return null;
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  if (year < 2000 || year > 2100 || month < 1 || month > 12) return null;
  return { year: year, month: month };
}

export function monthLabel(monthKey: string) {
  const parsed = parseMonthKey(monthKey);
  if (!parsed) return monthKey || "—";
  return MONTH_LONG[parsed.month - 1] + " " + parsed.year;
}

export function monthShortLabel(monthKey: string) {
  const parsed = parseMonthKey(monthKey);
  if (!parsed) return monthKey || "—";
  return MONTH_SHORT[parsed.month - 1] + " " + String(parsed.year).slice(2);
}

/**
 * Auto-capture window: 1st of the month in America/New_York, plus the 2nd
 * as a grace day if nightly sync or the day-1 cron missed.
 */
export function shouldAutoCapture(now = new Date()) {
  const parts = nyParts(now);
  return parts.day === 1 || parts.day === 2;
}

export function isCurrentMonthKey(monthKey: string, now = new Date()) {
  return monthKey === currentMonthKey(now);
}
