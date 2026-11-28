/**
 * Stream B SQL helpers on top of A's db.ts.
 * Test injection, bind checks, UUID guards, unique/FK remap, and non-interactive txns.
 */

import { getSql as getBiSql } from "../../db";
import {
  ServiceClientError,
  ServiceSetupError,
  getSql,
  isServiceSetupSqlError,
  serviceClientError,
  serviceSqlState,
  setServiceSqlForTests as setASql,
  type ServiceSql,
} from "../db";

export type { ServiceSql };
export { ServiceClientError, serviceClientError };

let usingTestSql = false;

export function setServiceSqlForTests(sql: ServiceSql | null) {
  usingTestSql = !!sql;
  setASql(sql);
}

export function setServiceQueryForTests(
  fn: ((text: string, values: unknown[]) => Promise<unknown>) | null
) {
  if (!fn) {
    usingTestSql = false;
    setASql(null);
    return;
  }
  usingTestSql = true;
  setASql(async function (query, params) {
    const values = params || [];
    assertServiceSqlBinds(query, values);
    const raw = await fn(query, values);
    if (Array.isArray(raw)) return raw as Record<string, unknown>[];
    if (raw && typeof raw === "object" && Array.isArray((raw as { rows?: unknown }).rows)) {
      return (raw as { rows: Record<string, unknown>[] }).rows;
    }
    return [];
  });
}

export function serviceSql(): ServiceSql {
  return getSql();
}

export async function runServiceSql(text: string, values: unknown[]): Promise<Record<string, unknown>[]> {
  if (usingTestSql) assertServiceSqlBinds(text, values);
  return getSql()(text, values);
}

function asRows(raw: unknown): Record<string, unknown>[] {
  if (Array.isArray(raw)) return raw as Record<string, unknown>[];
  if (raw && typeof raw === "object" && Array.isArray((raw as { rows?: unknown }).rows)) {
    return (raw as { rows: Record<string, unknown>[] }).rows;
  }
  return [];
}

export async function runServiceTxn(stmts: { text: string; values: unknown[] }[]): Promise<Record<string, unknown>[][]> {
  for (let i = 0; i < stmts.length; i++) {
    if (usingTestSql) assertServiceSqlBinds(stmts[i].text, stmts[i].values);
  }
  if (!usingTestSql) {
    const raw = getBiSql() as {
      (q: string, p?: unknown[]): Promise<unknown>;
      transaction?: (queries: unknown[]) => Promise<unknown[]>;
    };
    if (typeof raw.transaction === "function") {
      const qs = stmts.map(function (s) {
        return raw(s.text, s.values);
      });
      const results = await raw.transaction(qs);
      return results.map(asRows);
    }
  }
  const sql = getSql();
  await sql("BEGIN");
  try {
    const out: Record<string, unknown>[][] = [];
    for (let i = 0; i < stmts.length; i++) {
      out.push(await sql(stmts[i].text, stmts[i].values));
    }
    await sql("COMMIT");
    return out;
  } catch (e) {
    try {
      await sql("ROLLBACK");
    } catch {
      /* ignore */
    }
    throw e;
  }
}

export function isServiceUniqueViolation(e: unknown): boolean {
  return serviceSqlState(e) === "23505";
}

export function uniqueConstraintName(e: unknown): string {
  let cur: unknown = e;
  for (let depth = 0; depth < 5 && cur && typeof cur === "object"; depth++) {
    const row = cur as { constraint?: unknown; message?: unknown; cause?: unknown };
    const name = String(row.constraint || "").trim();
    if (name) return name;
    const msg = String(row.message || "");
    const m = msg.match(/unique constraint "([^"]+)"/i) || msg.match(/constraint "([^"]+)"/);
    if (m) return m[1];
    cur = row.cause;
  }
  return "";
}

export function isServiceForeignKeyViolation(e: unknown): boolean {
  return serviceSqlState(e) === "23503";
}

export function isServiceMissingRelation(e: unknown): boolean {
  return isServiceSetupSqlError(e);
}

export function wrapServiceDb<T>(fn: () => Promise<T>): Promise<T> {
  return fn().catch(function (e: unknown) {
    if (e instanceof ServiceClientError || e instanceof ServiceSetupError) throw e;
    if (isServiceUniqueViolation(e)) throw serviceClientError(409, "That record already exists");
    if (isServiceForeignKeyViolation(e)) throw serviceClientError(400, "Related record was not found");
    if (isServiceSetupSqlError(e)) throw new ServiceSetupError();
    throw e;
  });
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isServiceUuid(value: unknown): boolean {
  return UUID_RE.test(String(value || "").trim());
}

export function requireUuid(value: unknown, message: string): string {
  const id = String(value == null ? "" : value).trim();
  if (!UUID_RE.test(id)) {
    if (message === "Customer is required") throw serviceClientError(400, "Customer is required");
    if (message === "Location is required") throw serviceClientError(400, "Location is required");
    if (message === "Part is required") throw serviceClientError(400, "Part is required");
    if (message === "Model not found") throw serviceClientError(400, "Model not found");
    if (message === "Equipment not found") throw serviceClientError(400, "Equipment not found");
    if (message === "Customer not found") throw serviceClientError(400, "Customer not found");
    if (message === "Location not found") throw serviceClientError(400, "Location not found");
    if (message === "Part not found") throw serviceClientError(400, "Part not found");
    if (message === "Service not found") throw serviceClientError(400, "Service not found");
    if (message === "Model is required") throw serviceClientError(400, "Model is required");
    throw serviceClientError(400, "Customer is required");
  }
  return id;
}

export function sqlPlaceholders(sql: string): number[] {
  const found = new Set<number>();
  const re = /\$(\d+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(sql))) found.add(Number(m[1]));
  return Array.from(found).sort(function (a, b) {
    return a - b;
  });
}

export function assertServiceSqlBinds(text: string, values: unknown[]): void {
  const used = sqlPlaceholders(text);
  const n = values.length;
  const expected: number[] = [];
  for (let i = 1; i <= n; i++) expected.push(i);
  const max = Math.max(used.length, expected.length);
  for (let i = 0; i < max; i++) {
    const want = expected[i];
    const got = used[i];
    if (got !== want) {
      const err = new Error("could not determine data type of parameter $" + (want || got));
      (err as { code?: string }).code = "42P18";
      throw err;
    }
    if (!new RegExp("\\$" + want + "::").test(text)) {
      const err = new Error("could not determine data type of parameter $" + want);
      (err as { code?: string }).code = "42P18";
      throw err;
    }
  }
}

export function fakeServiceSql(
  handler: (text: string, values: unknown[]) => Record<string, unknown>[] | Promise<Record<string, unknown>[]>
) {
  return async function (text: string, values: unknown[]) {
    assertServiceSqlBinds(text, values);
    return handler(text, values);
  };
}
