import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ServiceSql } from "./db";

export const T1 = "11111111-1111-4111-8111-111111111111";
export const T2 = "22222222-2222-4222-8222-222222222222";
export const USER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
export const USER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const SQL = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "owner-setup.sql"), "utf8");
const FIELD_SQL = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "../auth/fieldPermissions.sql"),
  "utf8"
);

export function fieldPermissionsSql() {
  return FIELD_SQL;
}

export async function applyFieldPermissionsSchema(db: {
  exec: (sql: string) => Promise<unknown>;
  query?: (sql: string, params?: unknown[]) => Promise<unknown>;
}) {
  await db.exec("CREATE TABLE IF NOT EXISTS public.users (id uuid PRIMARY KEY)");
  await db.exec(FIELD_SQL);
}

export function pgErr(code: string, message = "raw driver text") {
  return Object.assign(new Error(message), { code: code });
}

export type SqlHandler = {
  test: (q: string, p?: unknown[]) => boolean;
  rows?: Record<string, unknown>[] | ((q: string, p?: unknown[]) => Record<string, unknown>[]);
  error?: unknown;
};

export function fakeSql(handlers: SqlHandler[]): ServiceSql & { queries: { q: string; p?: unknown[] }[] } {
  const queries: { q: string; p?: unknown[] }[] = [];
  const sql = async function (q: string, p?: unknown[]) {
    queries.push({ q: q, p: p });
    for (let i = 0; i < handlers.length; i++) {
      if (!handlers[i].test(q, p)) continue;
      if (handlers[i].error) throw handlers[i].error;
      const rows = handlers[i].rows;
      return typeof rows === "function" ? rows(q, p) : rows || [];
    }
    throw new Error("unexpected sql: " + q);
  } as ServiceSql & { queries: { q: string; p?: unknown[] }[] };
  sql.queries = queries;
  return sql;
}

export async function pgliteServiceDb() {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  await db.exec("CREATE ROLE authenticator; CREATE TABLE public.tenants (id uuid PRIMARY KEY, name text);");
  await db.exec("CREATE TABLE IF NOT EXISTS public.users (id uuid PRIMARY KEY)");
  await db.exec(
    "CREATE TABLE public.memberships (user_id uuid NOT NULL, tenant_id uuid NOT NULL REFERENCES public.tenants(id), PRIMARY KEY (user_id, tenant_id));"
  );
  await db.query("INSERT INTO public.tenants (id, name) VALUES ($1, 'One'), ($2, 'Two')", [T1, T2]);
  await db.query("INSERT INTO public.users (id) VALUES ($1), ($2) ON CONFLICT (id) DO NOTHING", [USER_A, USER_B]);
  await db.query(
    "INSERT INTO public.memberships (user_id, tenant_id) VALUES ($1, $2), ($3, $4), ($5, $6) ON CONFLICT DO NOTHING",
    [USER_A, T1, USER_A, T2, USER_B, T1]
  );
  await db.exec(SQL);
  await applyFieldPermissionsSchema(db);
  const sql: ServiceSql = async function (q, p) {
    const res = await db.query(q, p || []);
    return res.rows as Record<string, unknown>[];
  };
  return { db, sql };
}

export function hasTenantParam(p: unknown[] | undefined, tenantId: string) {
  return !!(p && p[0] === tenantId);
}
