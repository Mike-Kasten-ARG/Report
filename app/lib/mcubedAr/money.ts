/**
 * Integer-cents money for M Cubed internal AR.
 * Never round-trip through floats — dollars and cents stay whole numbers.
 */

export function isIntCents(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && Math.trunc(value) === value;
}

function groupInt(n: number): string {
  const abs = n < 0 ? -n : n;
  const s = String(abs);
  let out = "";
  let i = s.length;
  while (i > 3) {
    out = "," + s.slice(i - 3, i) + out;
    i -= 3;
  }
  return s.slice(0, i) + out;
}

/** Format integer cents as USD, e.g. -123456 → -$1,234.56. */
export function formatCentsUsd(cents: unknown, empty = "—"): string {
  if (!isIntCents(cents)) return empty;
  const sign = cents < 0 ? "-" : "";
  const abs = cents < 0 ? -cents : cents;
  const rem = abs % 100;
  const dollars = (abs - rem) / 100;
  return sign + "$" + groupInt(dollars) + "." + String(rem).padStart(2, "0");
}

/** Form value without `$` or grouping, e.g. 240000 → "2400.00". */
export function formatCentsInput(cents: unknown): string {
  if (!isIntCents(cents)) return "";
  const sign = cents < 0 ? "-" : "";
  const abs = cents < 0 ? -cents : cents;
  const rem = abs % 100;
  const dollars = (abs - rem) / 100;
  return sign + String(dollars) + "." + String(rem).padStart(2, "0");
}

export type ParseCentsResult =
  | { ok: true; cents: number }
  | { ok: false; error: string };

function stripMoneyDecorations(raw: string): { text: string; negative: boolean } {
  let text = String(raw || "").trim();
  let negative = false;
  if (!text) return { text: "", negative: false };
  if (text.charAt(0) === "(" && text.charAt(text.length - 1) === ")") {
    negative = true;
    text = text.slice(1, -1).trim();
  }
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (ch === "$" || ch === "," || ch === " " || ch === "\t") continue;
    out += ch;
  }
  if (out.charAt(0) === "+") out = out.slice(1);
  if (out.charAt(0) === "-") {
    negative = !negative;
    out = out.slice(1);
  }
  return { text: out, negative: negative };
}

/**
 * Parse a USD string to integer cents with no float math.
 * Accepts `$1,234.56`, `(12.00)`, `12`, `12.5`, `.50`.
 * Rejects more than two decimal places.
 */
export function parseUsdToCents(raw: string): ParseCentsResult {
  const stripped = stripMoneyDecorations(raw);
  const text = stripped.text;
  if (!text) return { ok: false, error: "Amount is required" };
  let dollarsPart = "";
  let centsPart = "";
  const dot = text.indexOf(".");
  if (dot < 0) {
    dollarsPart = text;
  } else {
    dollarsPart = text.slice(0, dot);
    centsPart = text.slice(dot + 1);
    if (text.indexOf(".", dot + 1) >= 0) {
      return { ok: false, error: "Enter a USD amount with at most two decimal places" };
    }
    if (centsPart.length > 2) {
      return { ok: false, error: "Enter a USD amount with at most two decimal places" };
    }
  }
  if (dollarsPart && !/^\d+$/.test(dollarsPart)) {
    return { ok: false, error: "Enter a USD amount with at most two decimal places" };
  }
  if (centsPart && !/^\d+$/.test(centsPart)) {
    return { ok: false, error: "Enter a USD amount with at most two decimal places" };
  }
  if (!dollarsPart && !centsPart) {
    return { ok: false, error: "Amount is required" };
  }
  const dollarsStr = dollarsPart || "0";
  if (dollarsStr.length > 13) return { ok: false, error: "Amount is too large" };
  const dollars = Number(dollarsStr);
  if (!Number.isSafeInteger(dollars)) return { ok: false, error: "Amount is too large" };
  const padded = (centsPart + "00").slice(0, 2);
  const frac = Number(padded);
  if (!Number.isSafeInteger(frac) || frac < 0 || frac > 99) {
    return { ok: false, error: "Enter a USD amount with at most two decimal places" };
  }
  const cents = dollars * 100 + frac;
  if (!Number.isSafeInteger(cents)) return { ok: false, error: "Amount is too large" };
  return { ok: true, cents: stripped.negative ? -cents : cents };
}

export function parsePositiveUsdToCents(raw: string): ParseCentsResult {
  const parsed = parseUsdToCents(raw);
  if (!parsed.ok) return parsed;
  if (parsed.cents <= 0) return { ok: false, error: "Amount must be greater than zero" };
  return parsed;
}
