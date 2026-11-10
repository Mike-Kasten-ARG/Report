import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const CONTEXT = join(process.cwd(), "app/lib/collections/contextCustomers.ts");
const LETTERS = join(process.cwd(), "app/lib/collections/loadLetterInvoices.ts");
const OVER_PROMISE = join(process.cwd(), "app/lib/collections/loadOverPromise.ts");

function extractRowsSql(filePath: string) {
  const src = readFileSync(filePath, "utf8");
  const match = src.match(/const rows = await sql`([\s\S]*?)`;/);
  assert.ok(match, filePath + " must keep a neon tagged-template query");
  let n = 0;
  const sql = match[1].replace(/\$\{[^}]+\}(::[a-zA-Z\[\]0-9]+)/g, function (_whole, cast: string) {
    n += 1;
    return "$" + n + cast;
  });
  assert.equal(/\$\{/.test(sql), false, filePath + ": every bound parameter must be extracted with an explicit cast");
  assert.doesNotMatch(sql, /\$\d+(?!:)/);
  assert.match(sql, /LEFT JOIN LATERAL/);
  assert.match(sql, /LIMIT 1/);
  assert.match(sql, /FROM public\.nte_invoice_h hdr/);
  assert.match(sql, /TRIM\(hdr\.tenant_id::text\) = TRIM\(ar\.tenant_id::text\)/);
  assert.match(sql, /TRIM\(hdr\.tenant_id::text\) = ANY\(\$\d+::text\[\]\)/);
  assert.match(sql, /TRIM\(ar\.tenant_id::text\) = ANY\(\$\d+::text\[\]\)/);
  assert.match(
    sql,
    /CASE WHEN NULLIF\(TRIM\(hdr\.cust_nm\), ''\) IS NULL THEN 1 ELSE 0 END/
  );
  assert.equal(sql.indexOf("LEFT JOIN public.nte_invoice_h h") < 0, true);
  return sql;
}

function naiveHeaderJoinSql() {
  return (
    "SELECT COUNT(*)::int AS n, COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) AS total" +
    " FROM public.nte_accounting_open_ar ar" +
    " LEFT JOIN public.nte_invoice_h h ON NULLIF(TRIM(h.invoice_num), '') = NULLIF(TRIM(ar.invoice_num), '')" +
    " AND TRIM(h.tenant_id::text) = TRIM(ar.tenant_id::text)" +
    " AND TRIM(h.tenant_id::text) = ANY($1::text[])" +
    " WHERE TRIM(ar.tenant_id::text) = ANY($1::text[])" +
    " AND COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0) > 0"
  );
}

async function seedOpenAr(db: { exec: (sql: string) => Promise<unknown> }) {
  const ar = "nte_accounting_open_ar";
  const header = "nte_invoice_h";
  await db.exec(
    "CREATE SCHEMA IF NOT EXISTS public;" +
      "CREATE TABLE public." +
      ar +
      " (invoice_num text, cust_num text, shipto text, tenant_id text, branch text, slsmn text, terms text," +
      "total_amount text, balance text, invoice_date text, due_date text);" +
      "CREATE TABLE public." +
      header +
      " (invoice_num text, tenant_id text, cust_nm text, cust_num text, branch text, slmn_name_full text, slsman text);" +
      "INSERT INTO public." +
      ar +
      " (invoice_num, cust_num, shipto, tenant_id, branch, slsmn, terms, total_amount, balance, invoice_date, due_date) VALUES" +
      " ('INV-189', '0000189', '00000190', 'yb', 'NY', '18', 'N30', '100', '100', '2026-06-01', '2026-07-01')," +
      " ('INV-4764', '0004764', '00000006', 'yb', 'NY', '18', 'N30', '40', '40', '2026-06-01', '2026-07-01')," +
      " ('INV-3865', '0003865', '00000007', 'yb', 'NY', '18', 'N30', '55', '55', '2026-06-01', '2026-07-01')," +
      " ('INV-OTHER', '0000189', '00000001', 'cpg', 'DAL', '18', 'N30', '9', '9', '2026-06-01', '2026-07-01');" +
      "INSERT INTO public." +
      header +
      " (invoice_num, tenant_id, cust_nm, cust_num, branch, slmn_name_full, slsman) VALUES" +
      " ('INV-189', 'yb', 'M.R. ELECTRIC', '0000189', 'NY', 'Pat', '18')," +
      " ('INV-4764', 'yb', 'Ininsu LLC', '0004764', 'NY', 'Pat', '18')," +
      " ('INV-3865', 'yb', 'A ELECTRICAL SUPPLY CORP', '0003865', 'NY', 'Pat', '18')," +
      " ('INV-OTHER', 'cpg', 'Other Tenant Co', '0000189', 'DAL', 'Pat', '18');"
  );
}

async function insertDuplicateHeaders(db: { exec: (sql: string) => Promise<unknown> }) {
  await db.exec(
    "INSERT INTO public.nte_invoice_h (invoice_num, tenant_id, cust_nm, cust_num, branch, slmn_name_full, slsman) VALUES" +
      " ('INV-189', 'yb', '', '0000189', 'NY', 'Pat', '18')," +
      " ('INV-189', 'yb', 'ZZZ OTHER NAME', '0000189', 'NY', 'Pat', '18')"
  );
}

function money(row: { balance?: unknown }) {
  return Number(row.balance);
}

function sumBalance(rows: Array<{ balance?: unknown }>) {
  let total = 0;
  for (let i = 0; i < rows.length; i++) total += money(rows[i]);
  return total;
}

async function assertDuplicateHeaderDoesNotInflate(opts: {
  label: string;
  sql: string;
  params: unknown[];
  expectedCount: number;
  expectedTotal: number;
}) {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    await seedOpenAr(db);
    const before = await db.query(opts.sql, opts.params);
    assert.equal(before.rows.length, opts.expectedCount, opts.label + " single-header row count");
    assert.equal(sumBalance(before.rows as Array<{ balance?: unknown }>), opts.expectedTotal, opts.label + " single-header total");

    await insertDuplicateHeaders(db);

    const naive = await db.query(naiveHeaderJoinSql(), [["yb"]]);
    assert.equal(Number((naive.rows[0] as { n: number }).n) > opts.expectedCount, true, opts.label + " plain join must inflate");

    const after = await db.query(opts.sql, opts.params);
    assert.equal(after.rows.length, before.rows.length, opts.label + " duplicate headers must not add rows");
    assert.equal(
      sumBalance(after.rows as Array<{ balance?: unknown }>),
      sumBalance(before.rows as Array<{ balance?: unknown }>),
      opts.label + " duplicate headers must not change dollar total"
    );
    assert.equal(after.rows.length, opts.expectedCount);
    assert.equal(sumBalance(after.rows as Array<{ balance?: unknown }>), opts.expectedTotal);

    const closedParams = opts.params.slice();
    closedParams[0] = ["nope"];
    if (typeof closedParams[1] !== "undefined" && Array.isArray(closedParams[1])) closedParams[1] = ["nope"];
    const closed = await db.query(opts.sql, closedParams);
    assert.equal(closed.rows.length, 0, opts.label + " tenant scope must fail closed");
  } finally {
    await db.close();
  }
}

test("contextCustomers: two invoice_h rows for one invoice do not duplicate AR or change open AR total", async function () {
  const sql = extractRowsSql(CONTEXT);
  await assertDuplicateHeaderDoesNotInflate({
    label: "contextCustomers",
    sql: sql,
    params: [["yb"], ["yb"], null, null, null, null, null, null],
    expectedCount: 3,
    expectedTotal: 195,
  });
});

test("loadLetterInvoices: two invoice_h rows for one invoice do not duplicate AR or change open AR total", async function () {
  const sql = extractRowsSql(LETTERS);
  await assertDuplicateHeaderDoesNotInflate({
    label: "loadLetterInvoices",
    sql: sql,
    params: [["yb"], ["yb"], 0, "[]", 0, JSON.stringify(["INV-189", "INV-4764", "INV-3865"])],
    expectedCount: 3,
    expectedTotal: 195,
  });
});

test("loadOverPromise: two invoice_h rows for one invoice do not duplicate AR or change open AR total", async function () {
  const sql = extractRowsSql(OVER_PROMISE);
  await assertDuplicateHeaderDoesNotInflate({
    label: "loadOverPromise",
    sql: sql,
    params: [
      ["yb"],
      ["yb"],
      JSON.stringify([
        { tag: "yb", cust: "0000189" },
        { tag: "yb", cust: "0004764" },
        { tag: "yb", cust: "0003865" },
      ]),
      20000,
    ],
    expectedCount: 3,
    expectedTotal: 195,
  });
});
