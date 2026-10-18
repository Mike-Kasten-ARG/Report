import { getSql } from "../db";

export type ArQueryResult = Record<string, unknown>[];

export type ArSql = ((strings: TemplateStringsArray, ...values: unknown[]) => Promise<ArQueryResult>) & {
  transaction?: (queries: unknown[] | ((txn: ArSql) => unknown[])) => Promise<unknown>;
};

export async function arTransaction(queries: unknown[]): Promise<ArQueryResult[]> {
  const sql = getArSql();
  if (typeof sql.transaction !== "function") {
    throw new Error("sql.transaction is required");
  }
  const raw = await sql.transaction(queries);
  return (Array.isArray(raw) ? raw : []) as ArQueryResult[];
}

let sqlForTests: ArSql | null = null;

export function setMcubedArSqlForTests(sql: ArSql | null) {
  sqlForTests = sql;
}

export function getArSql(): ArSql {
  if (sqlForTests) return sqlForTests;
  return getSql() as unknown as ArSql;
}

export function asInt(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === "bigint") return Number(value);
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

export function asText(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export function asIsoDay(value: unknown): string {
  if (value instanceof Date && !isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  const text = String(value == null ? "" : value).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  return text;
}

export function asIsoStamp(value: unknown): string {
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const text = String(value == null ? "" : value).trim();
  if (!text) return new Date().toISOString();
  const d = new Date(text);
  return isNaN(d.getTime()) ? text : d.toISOString();
}

export function asNullableText(value: unknown): string | null {
  if (value == null) return null;
  const text = String(value).trim();
  return text ? text : null;
}
