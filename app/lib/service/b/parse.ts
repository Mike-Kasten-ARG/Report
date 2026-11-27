/**
 * Stream B input parsers. Curated 400s only — never send driver text.
 */

import { serviceClientError } from "../db";

const MONEY_MAX = 9999999999.99;
const HOURS_MAX = 9999.99;

export function bodyField(body: Record<string, unknown>, ...keys: string[]): unknown {
  for (let i = 0; i < keys.length; i++) {
    if (Object.prototype.hasOwnProperty.call(body, keys[i])) return body[keys[i]];
  }
  return undefined;
}

export function likeEscape(value: string): string {
  return String(value || "")
    .replace(/\\/g, "\\\\")
    .replace(/%/g, "\\%")
    .replace(/_/g, "\\_");
}

function moneyFromNumber(n: number): number {
  const cents = Math.round(Number((n * 100).toFixed(8)));
  return cents / 100;
}

export function parseMoney(value: unknown): number {
  if (value == null || value === "") return 0;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0 || value > MONEY_MAX) throw serviceClientError(400, "Invalid amount");
    return moneyFromNumber(value);
  }
  const s = String(value).trim().replace(/[$,\s]/g, "");
  if (!s) return 0;
  if (!/^\d+(\.\d+)?$/.test(s)) throw serviceClientError(400, "Invalid amount");
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0 || n > MONEY_MAX) throw serviceClientError(400, "Invalid amount");
  return moneyFromNumber(n);
}

export function parseHours(value: unknown): number {
  if (value == null || value === "") return 0;
  const n = typeof value === "number" ? value : Number(String(value).trim());
  if (!Number.isFinite(n) || n < 0 || n > HOURS_MAX) throw serviceClientError(400, "Invalid hours");
  return Math.round(n * 100) / 100;
}

export function parseYearOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  const s = String(value).trim();
  const n = Number(s);
  if (!Number.isFinite(n) || n < 1900 || n > 2100) throw serviceClientError(400, "Invalid year");
  return Math.trunc(n);
}

export function parseDateOrNull(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw serviceClientError(400, "Invalid date");
    return value.toISOString().slice(0, 10);
  }
  const s = String(value).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) throw serviceClientError(400, "Invalid date");
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    throw serviceClientError(400, "Invalid date");
  }
  return m[1] + "-" + m[2] + "-" + m[3];
}

export function parseQty(value: unknown): number {
  const n = typeof value === "number" ? value : Number(String(value == null ? "" : value).trim());
  if (!Number.isFinite(n) || n <= 0 || n > HOURS_MAX) throw serviceClientError(400, "Qty must be greater than 0");
  return Math.round(n * 100) / 100;
}

export function parseWarrantyMonths(value: unknown, fallback = 12): number {
  if (value == null || value === "") return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 1200) throw serviceClientError(400, "Invalid amount");
  return Math.trunc(n);
}

export function phoneDigits(value: unknown): string {
  return String(value == null ? "" : value).replace(/\D/g, "").slice(0, 20);
}
