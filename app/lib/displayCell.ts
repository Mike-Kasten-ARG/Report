/** Visible data-quality helpers for tables and report builder. Never emit null/undefined literals. */

import { isAcronym } from "./format/acronyms";
import { humanizeFieldLabel, isKnownFieldKey } from "./format/labels";

const BLANK_TOKENS: Record<string, boolean> = {
  "": true,
  "-": true,
  "—": true,
  "–": true,
  "n/a": true,
  null: true,
  undefined: true,
  nan: true,
};

function normToken(value: unknown): string {
  return String(value == null ? "" : value)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
}

export function isBlankDisplay(value: unknown): boolean {
  if (value == null) return true;
  if (typeof value === "number") return !Number.isFinite(value);
  const text = String(value).trim();
  if (!text) return true;
  return !!BLANK_TOKENS[normToken(text)];
}

export function displayCell(value: unknown, formatted?: string): string {
  if (formatted != null) return isBlankDisplay(formatted) ? "—" : String(formatted);
  if (isBlankDisplay(value)) return "—";
  return String(value);
}

export function humanizeKey(key?: string): string {
  return humanizeFieldLabel(key);
}

function tokensAreKeptPlain(text: string): boolean {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return false;
  return tokens.every(function (token) {
    return isAcronym(token);
  });
}

/**
 * Raw warehouse keys (QTY.BO, WHSE) get mapped. Already-plain labels whose
 * tokens are known acronyms (YTD GP, AR, OH) pass through unchanged.
 */
function looksRawFieldKey(text: string): boolean {
  if (!text) return false;
  if (/[.#_$]/.test(text)) return true;
  if (tokensAreKeptPlain(text)) return false;
  return isKnownFieldKey(text);
}

export function displayLabel(label: unknown, key?: string): string {
  if (!isBlankDisplay(label)) {
    const text = String(label).trim();
    if (looksRawFieldKey(text)) {
      const mapped = humanizeFieldLabel(text);
      if (mapped) return mapped;
    }
    if (key && text === key) {
      const pretty = humanizeFieldLabel(key);
      if (pretty) return pretty;
    }
    return text;
  }
  return humanizeFieldLabel(key) || "Column";
}
