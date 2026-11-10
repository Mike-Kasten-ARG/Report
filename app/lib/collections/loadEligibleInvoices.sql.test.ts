import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { COLLECTIONS_CUSTOMER_DISPLAY_NAME_SQL } from "./loadEligibleInvoices";

const LOADER = join(process.cwd(), "app/lib/collections/loadEligibleInvoices.ts");

function liveEligibleSql() {
  const src = readFileSync(LOADER, "utf8");
  const match = src.match(/const rows = await sql`([\s\S]*?)`;/);
  assert.ok(match, "loadEligibleOpenArInvoices must keep a neon tagged-template query");
  const sql = match[1].replace(/\$\{tenantTags\}::text\[\]/g, "$1::text[]");
  assert.equal(/\$\{/.test(sql), false, "every bound parameter must be extracted with an explicit cast");
  assert.doesNotMatch(sql, /\$\d+(?!:)/);
  assert.match(sql, /\$1::text\[\]/);
  assert.equal(sql.indexOf(COLLECTIONS_CUSTOMER_DISPLAY_NAME_SQL) >= 0, true);
  return sql;
}

async function seedEligibleNames(db: { exec: (sql: string) => Promise<unknown> }) {
  const ar = "nte_accounting_open_ar";
  const header = "nte_invoice_h";
  const customer = "nte_customer";
  await db.exec(
    "CREATE SCHEMA IF NOT EXISTS public;" +
      "CREATE TABLE public." +
      ar +
      " (invoice_num text, cust_num text, shipto text, tenant_id text, branch text, slsmn text, terms text, cust_po text, total_amount text, balance text, invoice_date text, due_date text);" +
      "CREATE TABLE public." +
      header +
      " (invoice_num text, tenant_id text, cust_nm text, cust_num text);" +
      "CREATE TABLE public." +
      customer +
      " (id uuid, tenant_id uuid, inform_customer_id text, account_number text, name text);" +
      "CREATE TABLE public.tenants (id uuid, company_tag text);" +
      "INSERT INTO public.tenants (id, company_tag) VALUES ('57baba9b-11f3-4fb2-af43-a0354a48421b'::uuid, 'yb');" +
      "INSERT INTO public." +
      customer +
      " (id, tenant_id, inform_customer_id, account_number, name) VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, '57baba9b-11f3-4fb2-af43-a0354a48421b'::uuid, '0000189', '0000189', 'M.R. ELECTRIC');" +
      "INSERT INTO public." +
      ar +
      " (invoice_num, cust_num, shipto, tenant_id, branch, slsmn, terms, cust_po, total_amount, balance, invoice_date, due_date) VALUES" +
      " ('INV-189', '0000189', '00000190', 'yb', 'NY', '18', 'N30', '', '100', '100', '2026-06-01', '2026-07-01')," +
      " ('INV-4764', '0004764', '00000006', 'yb', 'NY', '18', 'N30', '', '40', '40', '2026-06-01', '2026-07-01')," +
      " ('INV-3865', '0003865', '00000007', 'yb', 'NY', '18', 'N30', '', '55', '55', '2026-06-01', '2026-07-01')," +
      " ('INV-OTHER', '0000189', '00000001', 'cpg', 'DAL', '18', 'N30', '', '9', '9', '2026-06-01', '2026-07-01');" +
      "INSERT INTO public." +
      header +
      " (invoice_num, tenant_id, cust_nm, cust_num) VALUES" +
      " ('INV-189', 'yb', 'M.R. ELECTRIC', '0000189')," +
      " ('INV-4764', 'yb', 'Ininsu LLC', '0004764')," +
      " ('INV-3865', 'yb', 'A ELECTRICAL SUPPLY CORP', '0003865')," +
      " ('INV-OTHER', 'cpg', 'Other Tenant Co', '0000189');"
  );
}

function money(row: { balance?: unknown }) {
  return Number(row.balance);
}

test("eligible invoice SQL prefers h.cust_nm and name-search matches M.R. Electric", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    await seedEligibleNames(db);
    const sql = liveEligibleSql();

    let untypedCode = "";
    let untypedMessage = "";
    try {
      await db.query("SELECT 1 WHERE $1 IS NOT NULL", [null]);
    } catch (err) {
      untypedCode = String((err as { code?: unknown }).code || "");
      untypedMessage = String((err as { message?: unknown }).message || err);
      if (!untypedCode && /42P08|42P18/.test(untypedMessage)) {
        untypedCode = untypedMessage.indexOf("42P08") >= 0 ? "42P08" : "42P18";
      }
    }
    assert.equal(
      untypedCode === "42P08" || untypedCode === "42P18",
      true,
      untypedMessage || "uncasted $1 IS NOT NULL must raise 42P08 (or PG18 42P18)"
    );

    const yb = await db.query(sql, [["yb"]]);
    const names: Record<string, string> = {};
    for (let i = 0; i < yb.rows.length; i++) {
      const row = yb.rows[i] as { customer_key?: unknown; customer_name?: unknown };
      names[String(row.customer_key || "")] = String(row.customer_name || "");
    }
    assert.equal(yb.rows.length, 3);
    assert.equal(names["0000189"], "M.R. ELECTRIC");
    assert.equal(names["0004764"], "Ininsu LLC");
    assert.equal(names["0003865"], "A ELECTRICAL SUPPLY CORP");
    assert.equal(names["0000189"] === "00000190", false);
    assert.equal(names["0004764"] === "00000006", false);
    assert.equal(names["0003865"] === "00000007", false);

    const search = await db.query(
      "SELECT customer_key, customer_name FROM (" + sql + ") book WHERE LOWER(book.customer_name) LIKE LOWER($2::text)",
      [["yb"], "%M.R. Electric%"]
    );
    assert.equal(search.rows.length, 1);
    assert.equal((search.rows[0] as { customer_key: string }).customer_key, "0000189");
    assert.equal((search.rows[0] as { customer_name: string }).customer_name, "M.R. ELECTRIC");

    const closed = await db.query(sql, [["nope"]]);
    assert.equal(closed.rows.length, 0);

    const wrongJoin = await db.query(
      "SELECT COUNT(*)::int AS n FROM public.nte_customer c WHERE TRIM(c.tenant_id::text) = ANY($1::text[])",
      [["yb"]]
    );
    assert.equal(Number((wrongJoin.rows[0] as { n: number }).n), 0);

    const rightJoin = await db.query(
      `SELECT c.name
       FROM public.nte_customer c
       JOIN public.tenants t ON c.tenant_id = t.id
       WHERE TRIM(t.company_tag::text) = ANY($1::text[])
         AND (NULLIF(TRIM(c.inform_customer_id), '') = $2::text OR NULLIF(TRIM(c.account_number), '') = $2::text)`,
      [["yb"], "0000189"]
    );
    assert.equal(rightJoin.rows.length, 1);
    assert.equal((rightJoin.rows[0] as { name: string }).name, "M.R. ELECTRIC");
  } finally {
    await db.close();
  }
});

test("two invoice_h rows for one invoice do not duplicate AR or change open AR total", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    await seedEligibleNames(db);
    const sql = liveEligibleSql();
    assert.match(sql, /LEFT JOIN LATERAL/);
    assert.match(sql, /LIMIT 1/);

    const before = await db.query(sql, [["yb"]]);
    assert.equal(before.rows.length, 3);
    let beforeSum = 0;
    for (let i = 0; i < before.rows.length; i++) beforeSum += money(before.rows[i] as { balance?: unknown });
    assert.equal(beforeSum, 195);

    const header = "nte_invoice_h";
    await db.exec(
      "INSERT INTO public." +
        header +
        " (invoice_num, tenant_id, cust_nm, cust_num) VALUES" +
        " ('INV-189', 'yb', '', '0000189')," +
        " ('INV-189', 'yb', 'ZZZ OTHER NAME', '0000189')"
    );

    const naive = await db.query(
      "SELECT COUNT(*)::int AS n, COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) AS total" +
        " FROM public.nte_accounting_open_ar ar" +
        " LEFT JOIN public." +
        header +
        " h ON NULLIF(TRIM(h.invoice_num), '') = NULLIF(TRIM(ar.invoice_num), '')" +
        " AND TRIM(h.tenant_id::text) = TRIM(ar.tenant_id::text)" +
        " AND TRIM(h.tenant_id::text) = ANY($1::text[])" +
        " WHERE TRIM(ar.tenant_id::text) = ANY($1::text[])" +
        " AND COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0) > 0",
      [["yb"]]
    );
    assert.equal(Number((naive.rows[0] as { n: number }).n) > 3, true);

    const after = await db.query(sql, [["yb"]]);
    assert.equal(after.rows.length, 3);
    let afterSum = 0;
    const names: Record<string, string> = {};
    for (let i = 0; i < after.rows.length; i++) {
      const row = after.rows[i] as { customer_key?: unknown; customer_name?: unknown; balance?: unknown };
      afterSum += money(row);
      names[String(row.customer_key || "")] = String(row.customer_name || "");
    }
    assert.equal(afterSum, beforeSum);
    assert.equal(afterSum, 195);
    assert.equal(names["0000189"], "M.R. ELECTRIC");
  } finally {
    await db.close();
  }
});
