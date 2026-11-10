/**
 * Cheap text-date window predicates for Inform NTE columns stored as text.
 *
 * paid_date / check_date / invoice_date are not real DATE values. Wrapping them
 * in to_date() before BETWEEN forces a sequential parse of every row, so no
 * btree can serve the window. Prefix LIKE 'YYYY%' on the raw column is sargable
 * for ISO and YYYYMMDD values; contains likes cover US MM/DD/YYYY and YY dates.
 * The likes are a superset — callers must still apply the parsed BETWEEN so
 * totals stay exact for the same window.
 *
 * Never ALTER nte_*.
 */

export type TextDateLikeSets = {
  prefix: string[];
  contains: string[];
};

function yearFromIso(iso: string | null | undefined): number | null {
  const text = String(iso == null ? "" : iso).trim();
  if (!/^\d{4}-\d{2}-\d{2}/.test(text)) return null;
  const year = parseInt(text.slice(0, 4), 10);
  if (!year || year < 1900 || year > 2100) return null;
  return year;
}

export function textDateWindowYears(startDate: string | null | undefined, endDate: string | null | undefined): number[] {
  const start = yearFromIso(startDate);
  const end = yearFromIso(endDate);
  if (start == null && end == null) return [];
  const from = start == null ? (end as number) : end == null ? start : Math.min(start, end);
  const to = end == null ? (start as number) : start == null ? end : Math.max(start, end);
  const years: number[] = [];
  for (let year = from; year <= to; year++) years.push(year);
  return years;
}

/**
 * Prefix likes ('2024%') can use a btree on the raw text column.
 * Contains likes catch US dates where the year is a suffix, 2-digit years,
 * and leading/trailing junk the parser still accepts.
 */
export function textDateWindowLikeSets(
  startDate: string | null | undefined,
  endDate: string | null | undefined
): TextDateLikeSets {
  const years = textDateWindowYears(startDate, endDate);
  if (!years.length) {
    return { prefix: ["%"], contains: ["%"] };
  }
  const prefix: string[] = [];
  const contains: string[] = [];
  for (let i = 0; i < years.length; i++) {
    const y = String(years[i]);
    const yy = y.slice(-2);
    prefix.push(y + "%");
    contains.push("%" + y + "%");
    contains.push("%/" + yy + "%");
  }
  return { prefix: prefix, contains: contains };
}

function likeToRegExp(pattern: string) {
  let out = "";
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === "%") out += ".*";
    else if (ch === "_") out += ".";
    else if ("\\^$*+?.()|[]{}".indexOf(ch) >= 0) out += "\\" + ch;
    else out += ch;
  }
  return new RegExp("^" + out + "$");
}

export function textDateLikeHits(raw: unknown, likes: string[]): boolean {
  const text = raw == null ? "" : String(raw);
  if (!text) return false;
  for (let i = 0; i < likes.length; i++) {
    if (likeToRegExp(likes[i]).test(text)) return true;
  }
  return false;
}

export function textDateWindowHits(
  raw: unknown,
  startDate: string | null | undefined,
  endDate: string | null | undefined
): boolean {
  const sets = textDateWindowLikeSets(startDate, endDate);
  return textDateLikeHits(raw, sets.prefix) || textDateLikeHits(raw, sets.contains);
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function isoDay(year: number, month: number, day: number): string | null {
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() + 1 !== month || dt.getUTCDate() !== day) return null;
  return year + "-" + pad2(month) + "-" + pad2(day);
}

/**
 * JS mirror of the AR Paid LATERAL paid_date CASE. Used to prove the text
 * likes are a superset of rows the parser would keep in a BETWEEN window.
 */
export function parseNteTextDate(raw: unknown): string | null {
  const text = String(raw == null ? "" : raw).trim();
  if (!text) return null;
  let m = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return isoDay(parseInt(m[3], 10), parseInt(m[1], 10), parseInt(m[2], 10));
  m = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) return isoDay(parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10));
  m = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return isoDay(parseInt(m[3], 10), parseInt(m[1], 10), parseInt(m[2], 10));
  m = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2})([^0-9]|$)/);
  if (m) {
    const yy = parseInt(m[3], 10);
    const year = yy >= 70 ? 1900 + yy : 2000 + yy;
    return isoDay(year, parseInt(m[1], 10), parseInt(m[2], 10));
  }
  m = text.match(/^(\d{1,2})-(\d{1,2})-(\d{4})/);
  if (m) return isoDay(parseInt(m[3], 10), parseInt(m[1], 10), parseInt(m[2], 10));
  m = text.match(/^(\d{8})/);
  if (m) {
    return isoDay(parseInt(m[1].slice(0, 4), 10), parseInt(m[1].slice(4, 6), 10), parseInt(m[1].slice(6, 8), 10));
  }
  return null;
}
