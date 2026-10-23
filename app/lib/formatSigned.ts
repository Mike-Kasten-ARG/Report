/** Shared signed / accounting formatters for tables and report numbers. Never emit --0 or -$0. */

const ZERO_EPS = 1e-9;

export function finiteNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  return n === 0 ? 0 : n;
}

export function snappedZero(value: number, digits = 2): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, digits);
  const snapped = Math.round(value * factor) / factor;
  return Math.abs(snapped) < ZERO_EPS ? 0 : snapped;
}

export function isEffectivelyZero(value: number, digits = 2): boolean {
  return snappedZero(value, digits) === 0;
}

function groupInt(abs: number): string {
  return Math.round(abs).toLocaleString("en-US");
}

function groupFixed(abs: number, digits: number): string {
  return abs.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/**
 * Accounting-style money. Negatives are (1,234.56), never $-1.23 / --0 / -$0.
 * Compact tiers keep a clear minus: −$1.2M
 */
export function formatSignedMoney(value: unknown, opts?: { compact?: boolean; digits?: number }): string {
  const n = finiteNumber(value);
  if (n == null) return "—";
  const digits = opts && opts.digits != null ? opts.digits : 2;
  const compact = !!(opts && opts.compact);
  const z = snappedZero(n, compact ? 1 : digits);
  if (z === 0) return compact || digits === 0 ? "$0" : "$" + groupFixed(0, digits);
  const abs = Math.abs(z);
  const neg = z < 0;
  if (compact) {
    let body = "$" + groupInt(abs);
    if (abs >= 1000000) body = "$" + (abs / 1000000).toFixed(2) + "M";
    else if (abs >= 10000) body = "$" + (abs / 1000).toFixed(0) + "K";
    else body = "$" + groupInt(abs);
    return neg ? "−" + body : body;
  }
  const body = "$" + groupFixed(abs, digits);
  return neg ? "(" + body + ")" : body;
}

export function formatSignedNumber(value: unknown, opts?: { digits?: number; compact?: boolean }): string {
  const n = finiteNumber(value);
  if (n == null) return "—";
  const digits = opts && opts.digits != null ? opts.digits : 1;
  const compact = !!(opts && opts.compact);
  const z = snappedZero(n, compact ? 0 : digits);
  if (z === 0) return "0";
  const abs = Math.abs(z);
  const neg = z < 0;
  let body: string;
  if (compact && abs >= 1000000) body = (abs / 1000000).toFixed(2) + "M";
  else if (compact && abs >= 1000) body = (abs / 1000).toFixed(0) + "K";
  else body = abs.toLocaleString("en-US", { maximumFractionDigits: digits });
  return neg ? "−" + body : body;
}

export function formatSignedInt(value: unknown): string {
  const n = finiteNumber(value);
  if (n == null) return "—";
  const z = snappedZero(n, 0);
  if (z === 0) return "0";
  const abs = Math.abs(z);
  const body = Math.round(abs).toLocaleString("en-US");
  return z < 0 ? "−" + body : body;
}

export function formatSignedPct(value: unknown, alreadyPercent = false): string {
  const n = finiteNumber(value);
  if (n == null) return "—";
  const raw = alreadyPercent ? n : n * 100;
  const z = snappedZero(raw, 1);
  if (z === 0) return "0.0%";
  const sign = z > 0 ? "+" : "−";
  return sign + Math.abs(z).toFixed(1) + "%";
}

export type LevelPctOpts = {
  alreadyPercent?: boolean;
  /** Decimal places. Default 1 — same as the original unsigned level formatter. */
  digits?: number;
  /** Null / empty / snapped-zero text. Default "—" for null, "0.0%" for zero. */
  empty?: string;
  /** Trailing unit. Default "%". Pass "" for the old quotes GP% card (12.34, no sign). */
  suffix?: string;
};

function resolveLevelPctOpts(alreadyPercentOrOpts: boolean | LevelPctOpts = false): LevelPctOpts {
  if (alreadyPercentOrOpts && typeof alreadyPercentOrOpts === "object") return alreadyPercentOrOpts;
  return { alreadyPercent: !!alreadyPercentOrOpts };
}

/**
 * Level / rate percents (fill rate, margin %, share, utilization).
 * No leading plus — a 56.2% fill rate is not a +56.2% change.
 */
export function formatLevelPct(value: unknown, alreadyPercentOrOpts: boolean | LevelPctOpts = false): string {
  const opts = resolveLevelPctOpts(alreadyPercentOrOpts);
  const alreadyPercent = !!opts.alreadyPercent;
  const digits = opts.digits != null ? opts.digits : 1;
  const suffix = opts.suffix != null ? opts.suffix : "%";
  const n = finiteNumber(value);
  if (n == null) return opts.empty != null ? opts.empty : "—";
  const raw = alreadyPercent ? n : n * 100;
  const z = snappedZero(raw, digits);
  if (z === 0) {
    if (opts.empty != null) return opts.empty;
    return "0." + "0".repeat(Math.max(0, digits)) + suffix;
  }
  const sign = z < 0 ? "−" : "";
  return sign + Math.abs(z).toFixed(digits) + suffix;
}

/** True when a formatted string still has the ugly double-minus / -$0 shapes. */
export function hasUglyNegative(text: string): boolean {
  return /--0|--\$|-\$0|\$\-0|-\-/.test(String(text || ""));
}
