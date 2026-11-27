/**
 * Stream D test SQL injection + row helpers. A's db.ts has no test override;
 * stores read through getSql() here so PGlite tests do not edit A's file.
 */

import {
  dateOrNull,
  getSql as getServiceSql,
  isoOrNull,
  type ServiceSql,
} from "./db";

export type { ServiceSql };
export { nextNumber, serviceClientError, serviceHttpResponse, serviceTenantSql } from "./db";

let sqlOverride: ServiceSql | null = null;

export function setServiceSqlForTests(sql: ServiceSql | null): void {
  sqlOverride = sql;
}

export function getSql(): ServiceSql {
  return sqlOverride || getServiceSql();
}

export function num(value: unknown, fallback = 0): number {
  if (value == null || value === "") return fallback;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function text(value: unknown, fallback = ""): string {
  const out = String(value == null ? "" : value).trim();
  return out || fallback;
}

export function iso(value: unknown): string | null {
  return isoOrNull(value);
}

export function ymd(value: unknown): string | null {
  return dateOrNull(value);
}

export function newServiceId(): string {
  const cryptoObj = typeof globalThis !== "undefined" ? (globalThis as { crypto?: Crypto }).crypto : undefined;
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") return cryptoObj.randomUUID();
  return "00000000-0000-4000-8000-000000000000";
}

export function jsonParse<T>(value: unknown, fallback: T): T {
  if (value == null) return fallback;
  if (typeof value === "object") return value as T;
  try {
    return JSON.parse(String(value)) as T;
  } catch {
    return fallback;
  }
}

export function requestClientIp(request: Request | null | undefined): string | null {
  if (!request) return null;
  const forwarded = request.headers.get("x-forwarded-for") || "";
  const first = forwarded.split(",")[0] ? forwarded.split(",")[0].trim() : "";
  return first || request.headers.get("x-real-ip") || request.headers.get("cf-connecting-ip") || null;
}
