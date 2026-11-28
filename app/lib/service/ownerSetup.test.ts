import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  SERVICE_TABLES,
  loadServiceTenantAccess,
  nextNumber,
  probeServiceSchema,
  resetServiceProbeCacheForTests,
  type ServiceSql,
} from "./db";

const here = dirname(fileURLToPath(import.meta.url));
const SQL = readFileSync(join(here, "owner-setup.sql"), "utf8");
const T1 = "11111111-1111-4111-8111-111111111111";
const T2 = "22222222-2222-4222-8222-222222222222";

function code(sqlText: string): string {
  return sqlText
    .split("\n")
    .map(function (l) {
      const i = l.indexOf("--");
      return i >= 0 ? l.slice(0, i) : l;
    })
    .join("\n");
}

test("owner-setup.sql creates exactly SERVICE_TABLES, all service_-prefixed, in order", function () {
  const created: string[] = [];
  const re = /CREATE TABLE IF NOT EXISTS public\.([a-z_]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code(SQL)))) created.push(m[1]);
  assert.deepEqual(created, SERVICE_TABLES.slice());
  for (let i = 0; i < created.length; i++) assert.match(created[i], /^service_/);
});

test("owner-setup.sql: no ALTER, no DROP, no nte_, no Hermes/CRM URL, no RLS; idempotent DDL only", function () {
  const body = code(SQL);
  assert.doesNotMatch(body, /\bALTER\b/i);
  assert.doesNotMatch(body, /\bDROP\b/i);
  assert.doesNotMatch(body, /\bTRUNCATE\b|\bDELETE FROM\b|\bUPDATE public\.|\bINSERT INTO\b/i);
  assert.doesNotMatch(body, /nte_/i);
  assert.doesNotMatch(body, /hermes|CRM_DATABASE_URL/i);
  assert.doesNotMatch(body, /ROW LEVEL SECURITY/i);
  const creates = body.match(/CREATE (UNIQUE )?(TABLE|INDEX)\b[^;]*/g) || [];
  for (let i = 0; i < creates.length; i++) assert.match(creates[i], /IF NOT EXISTS/);
});

test("every service table has tenant_id → tenants(id) and is granted to authenticator", function () {
  const body = code(SQL);
  for (let i = 0; i < SERVICE_TABLES.length; i++) {
    const t = SERVICE_TABLES[i];
    const start = body.indexOf("CREATE TABLE IF NOT EXISTS public." + t + " (");
    assert.ok(start >= 0, t);
    const end = body.indexOf(");", start);
    assert.match(body.slice(start, end), /tenant_id uuid[^,]*REFERENCES public\.tenants\(id\)/, t);
  }
  const grant = body.slice(body.indexOf("GRANT SELECT, INSERT, UPDATE, DELETE ON"));
  for (let i = 0; i < SERVICE_TABLES.length; i++) assert.match(grant, new RegExp("public\\." + SERVICE_TABLES[i] + "\\b"));
  assert.match(grant, /TO authenticator;/);
});

test("estimate price-lock columns exist (CPO: lock prices at present/sign)", function () {
  for (const col of ["snap_subtotal", "snap_discount", "snap_tax", "snap_total", "snap_cost", "snap_hours", "snapped_at"]) {
    assert.match(SQL, new RegExp(col));
  }
  for (const col of ["snap_title", "snap_detail", "snap_price", "snap_materials"]) assert.match(SQL, new RegExp(col));
  assert.match(SQL, /signed_by text, signed_at timestamptz, signature_ip text/);
});

async function pgliteDb() {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  await db.exec("CREATE ROLE authenticator; CREATE TABLE public.tenants (id uuid PRIMARY KEY, name text);");
  await db.query("INSERT INTO public.tenants (id, name) VALUES ($1, 'One'), ($2, 'Two')", [T1, T2]);
  const sql: ServiceSql = async function (q, p) {
    const res = await db.query(q, p || []);
    return res.rows as Record<string, unknown>[];
  };
  return { db, sql };
}

test("PGlite: owner-setup.sql applies twice cleanly; probe flips from setup-needed to ready", async function () {
  const { db, sql } = await pgliteDb();
  resetServiceProbeCacheForTests();
  const before = await probeServiceSchema(sql, { fresh: true });
  assert.equal(before.ready, false);
  assert.equal(before.missing.length, SERVICE_TABLES.length);
  await db.exec(SQL);
  await db.exec(SQL);
  const after = await probeServiceSchema(sql, { fresh: true });
  assert.deepEqual(after, { ready: true, missing: [] });
  resetServiceProbeCacheForTests();
  await db.close();
});

test("PGlite: nextNumber starts per tenant and kind, then increments; tenants are isolated", async function () {
  const { db, sql } = await pgliteDb();
  await db.exec(SQL);
  assert.equal(await nextNumber(sql, T1, "job"), 1001);
  assert.equal(await nextNumber(sql, T1, "job"), 1002);
  assert.equal(await nextNumber(sql, T1, "estimate"), 3001);
  assert.equal(await nextNumber(sql, T1, "invoice"), 5001);
  assert.equal(await nextNumber(sql, T1, "customer"), 1);
  assert.equal(await nextNumber(sql, T2, "job"), 1001);
  const parallel = await Promise.all([nextNumber(sql, T1, "job"), nextNumber(sql, T1, "job"), nextNumber(sql, T1, "job")]);
  assert.deepEqual(parallel.slice().sort(), [1003, 1004, 1005]);
  await db.close();
});

test("PGlite: service_tenant_access defaults off; missing table reads as off", async function () {
  const { db, sql } = await pgliteDb();
  assert.equal(await loadServiceTenantAccess(T1, sql), false);
  await db.exec(SQL);
  assert.equal(await loadServiceTenantAccess(T1, sql), false);
  await db.query("INSERT INTO public.service_tenant_access (tenant_id, enabled) VALUES ($1, true)", [T1]);
  assert.equal(await loadServiceTenantAccess(T1, sql), true);
  assert.equal(await loadServiceTenantAccess(T2, sql), false);
  await db.close();
});

test("owner-setup.sql names service_jobs_duration_hours_range_chk", function () {
  assert.match(
    SQL,
    /duration_hours numeric\(5,2\) NOT NULL DEFAULT 2 CONSTRAINT service_jobs_duration_hours_range_chk CHECK \(duration_hours > 0 AND duration_hours <= 24\)/
  );
});

test("PGlite: CHECK constraints reject bad statuses and a 0 payment", async function () {
  const { db, sql } = await pgliteDb();
  await db.exec(SQL);
  const cust = await sql("INSERT INTO public.service_customers (tenant_id, name) VALUES ($1, 'C') RETURNING id", [T1]);
  const loc = await sql("INSERT INTO public.service_locations (tenant_id, customer_id, address) VALUES ($1, $2, '1 Main') RETURNING id", [T1, cust[0].id]);
  await assert.rejects(
    sql("INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id, status) VALUES ($1, 1, $2, $3, 'bogus')", [T1, cust[0].id, loc[0].id])
  );
  const job = await sql("INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id) VALUES ($1, 1001, $2, $3) RETURNING status", [T1, cust[0].id, loc[0].id]);
  assert.equal(job[0].status, "unassigned");
  const inv = await sql(
    "INSERT INTO public.service_invoices (tenant_id, number, customer_id, tax_rate) VALUES ($1, 5001, $2, 0.07) RETURNING id",
    [T1, cust[0].id]
  );
  await assert.rejects(sql("INSERT INTO public.service_payments (tenant_id, invoice_id, amount, method) VALUES ($1, $2, 0, 'cash')", [T1, inv[0].id]));
  await assert.rejects(sql("INSERT INTO public.service_payments (tenant_id, invoice_id, amount, method) VALUES ($1, $2, 10, 'bitcoin')", [T1, inv[0].id]));
  await db.close();
});
