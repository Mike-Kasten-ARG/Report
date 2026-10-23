/**
 * Visible data-quality layer on top of `display.ts` (Ask Mike BI P0 #262).
 * Money / dates / months stay in display.ts. This file only strips junk
 * placeholders, title-cases Inform ALL-CAPS labels, and formats phones.
 *
 * Never rewrite Demo overlay keys — Demo names are already mixed-case
 * fictional labels. Warehouse NTE_* columns are not altered.
 */

import { ACRONYM_LOOKUP } from "./acronyms";
import { DISPLAY_LOCALE } from "./display";

export const QUALITY_EMPTY = "—";

const JUNK_EXACT: Record<string, true> = {
  "": true,
  "-": true,
  "--": true,
  "—": true,
  "–": true,
  ".": true,
  "?": true,
  "*": true,
  "n/a": true,
  "n.a.": true,
  "n.a": true,
  na: true,
  "#n/a": true,
  "#na": true,
  null: true,
  undefined: true,
  none: true,
  nil: true,
  tbd: true,
  todo: true,
  "not available": true,
  "not applicable": true,
  unknown: true,
  "<null>": true,
  "<undefined>": true,
  "(null)": true,
  "(undefined)": true,
  "null string": true,
  empty: true,
};

const SMALL_WORDS: Record<string, true> = {
  and: true,
  or: true,
  of: true,
  the: true,
  for: true,
  to: true,
  a: true,
  an: true,
  in: true,
  on: true,
  at: true,
  by: true,
};

const COMPANY_NAME_SKIP: Record<string, true> = { id: true, so: true, oh: true };

const COMPANY_ACRONYMS: Record<string, true> = Object.assign(
  {
    inc: true,
    co: true,
    uk: true,
    ny: true,
    nj: true,
    pa: true,
    ct: true,
    ma: true,
    dc: true,
  },
  ACRONYM_LOOKUP
);
const COMPANY_SKIP_KEYS = Object.keys(COMPANY_NAME_SKIP);
for (let i = 0; i < COMPANY_SKIP_KEYS.length; i++) {
  delete COMPANY_ACRONYMS[COMPANY_SKIP_KEYS[i]];
}

const STATUS_MAP: Record<string, string> = {
  a: "Active",
  act: "Active",
  active: "Active",
  i: "Inactive",
  inact: "Inactive",
  inactive: "Inactive",
  hold: "Hold",
  ok: "OK",
  open: "Open",
  closed: "Closed",
  converted: "Converted",
  expired: "Expired",
};

export type QualityOpts = {
  empty?: string;
  keepUnknown?: boolean;
};

function emptyLabel(opts?: QualityOpts) {
  return opts && opts.empty != null ? opts.empty : QUALITY_EMPTY;
}

export function rawText(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  if (value instanceof Date) return isNaN(value.getTime()) ? "" : value.toISOString();
  return String(value).trim();
}

export function isJunkPlaceholder(value: unknown, opts?: QualityOpts): boolean {
  if (value == null) return true;
  const text = rawText(value);
  if (!text) return true;
  const lower = text.toLowerCase();
  if (opts && opts.keepUnknown && lower === "unknown") return false;
  return !!JUNK_EXACT[lower];
}

export function displayText(value: unknown, opts?: QualityOpts): string {
  if (isJunkPlaceholder(value, opts)) return emptyLabel(opts);
  return rawText(value);
}

function letterCase(text: string): "upper" | "lower" | "mixed" | "none" {
  const letters = text.replace(/[^A-Za-z]/g, "");
  if (!letters) return "none";
  if (letters === letters.toUpperCase()) return "upper";
  if (letters === letters.toLowerCase()) return "lower";
  return "mixed";
}

function titleCaseWord(word: string, index: number, acronyms?: Record<string, true>): string {
  if (!word) return word;
  if (/^[A-Za-z]&[A-Za-z]/.test(word)) return word.toUpperCase();
  const compact = word.replace(/[^A-Za-z]/g, "").toLowerCase();
  if (acronyms && compact && acronyms[compact] && word.length <= 5) return word.toUpperCase();
  const lower = word.toLowerCase();
  if (index > 0 && SMALL_WORDS[lower]) return lower;
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/** Title-case ALL-CAPS / all-lowercase Inform labels. Mixed case (Demo names) stays. */
export function titleCaseLabel(value: unknown, acronyms?: Record<string, true>): string {
  const text = rawText(value);
  if (!text) return "";
  const kind = letterCase(text);
  if (kind === "mixed" || kind === "none") return text;
  const parts = text.split(/(\s+|[-/])/);
  let wordIndex = 0;
  return parts
    .map(function (part) {
      if (/^\s+$/.test(part) || part === "-" || part === "/") return part;
      const next = titleCaseWord(part, wordIndex, acronyms);
      wordIndex += 1;
      return next;
    })
    .join("");
}

export function displayPersonName(value: unknown, opts?: QualityOpts): string {
  if (isJunkPlaceholder(value, opts)) return emptyLabel(opts);
  return titleCaseLabel(value) || emptyLabel(opts);
}

export function displayCompanyName(value: unknown, opts?: QualityOpts): string {
  if (isJunkPlaceholder(value, opts)) return emptyLabel(opts);
  return titleCaseLabel(value, COMPANY_ACRONYMS) || emptyLabel(opts);
}

export function displayJobTitle(value: unknown, opts?: QualityOpts): string {
  if (isJunkPlaceholder(value, opts)) return emptyLabel(opts);
  const raw = rawText(value);
  if (/^[A-Za-z]{2,4}$/.test(raw)) return raw.toUpperCase();
  return titleCaseLabel(raw, COMPANY_ACRONYMS) || emptyLabel(opts);
}

export function displayStatus(value: unknown, opts?: QualityOpts): string {
  if (isJunkPlaceholder(value, opts)) return emptyLabel(opts);
  const raw = rawText(value);
  const mapped = STATUS_MAP[raw.toLowerCase()];
  if (mapped) return mapped;
  return titleCaseLabel(raw) || emptyLabel(opts);
}

export function displayEmail(value: unknown, opts?: QualityOpts): string {
  if (isJunkPlaceholder(value, opts)) return emptyLabel(opts);
  const raw = rawText(value).toLowerCase();
  if (!raw || raw.indexOf("@") < 0) return emptyLabel(opts);
  return raw;
}

export function displayPhone(value: unknown, opts?: QualityOpts): string {
  if (isJunkPlaceholder(value, opts)) return emptyLabel(opts);
  const raw = rawText(value);
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 11 && digits.charAt(0) === "1") {
    return (
      "(" +
      digits.slice(1, 4) +
      ") " +
      digits.slice(4, 7) +
      "-" +
      digits.slice(7)
    );
  }
  if (digits.length === 10) {
    return "(" + digits.slice(0, 3) + ") " + digits.slice(3, 6) + "-" + digits.slice(6);
  }
  return raw;
}

export function displayCity(value: unknown, opts?: QualityOpts): string {
  if (isJunkPlaceholder(value, opts)) return emptyLabel(opts);
  return titleCaseLabel(value) || emptyLabel(opts);
}

/** "BROOKLYN, NY 11230" → "Brooklyn, NY 11230" */
export function displayPlace(value: unknown, opts?: QualityOpts): string {
  if (isJunkPlaceholder(value, opts)) return emptyLabel(opts);
  const raw = rawText(value);
  const parts = raw.split(",").map(function (part) {
    return part.trim();
  });
  if (!parts.length) return emptyLabel(opts);
  const city = displayCity(parts[0], { empty: "" });
  if (parts.length === 1) return city || raw;
  const rest = parts.slice(1).join(", ");
  const stateZip = /^([A-Za-z]{2})(?:\s+(\d{5}(?:-\d{4})?))?$/.exec(rest);
  if (stateZip) {
    const zip = stateZip[2] ? " " + stateZip[2] : "";
    return (city || parts[0]) + ", " + stateZip[1].toUpperCase() + zip;
  }
  return (city || parts[0]) + ", " + rest;
}

export function displayCode(value: unknown, opts?: QualityOpts): string {
  if (isJunkPlaceholder(value, opts)) return emptyLabel(opts);
  return rawText(value);
}

export function polishStoredText(value: unknown): string {
  return isJunkPlaceholder(value) ? "" : rawText(value);
}

export function polishPersonName(value: unknown): string {
  const label = displayPersonName(value, { empty: "" });
  return label;
}

export function polishCompanyName(value: unknown): string {
  return displayCompanyName(value, { empty: "" });
}

export function polishPhone(value: unknown): string {
  return displayPhone(value, { empty: "" });
}

export function polishEmail(value: unknown): string {
  return displayEmail(value, { empty: "" });
}

export function polishJobTitle(value: unknown): string {
  return displayJobTitle(value, { empty: "" });
}

export function polishStatus(value: unknown): string {
  return displayStatus(value, { empty: "" });
}

export function polishPlace(value: unknown): string {
  return displayPlace(value, { empty: "" });
}

export function formatCountLabel(value: unknown, empty = QUALITY_EMPTY): string {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return empty;
  return n.toLocaleString(DISPLAY_LOCALE);
}
