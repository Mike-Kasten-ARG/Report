import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { scopedSql } from "./scope-sql";
import { buildTenantScope } from "./tenant-scope";
import { careFor, entryStatus, loadWriterSales, sameInitials, shapeWriterReport } from "./writerSales";

test("writer sales queries stay inside the tenant scope", function () {
  const source = readFileSync(new URL("./writerSales.ts", import.meta.url), "utf8");
  assert.equal(source.indexOf("nteScopeFrag") >= 0, true);
  assert.equal(source.indexOf("nteTenantFrag") >= 0, true);
  assert.equal(source.indexOf("getSql()") >= 0, false);
  assert.match(source, /TRIM\(ddim\.tenant_id::text\) = ANY\(\$3::text\[\]\)/);
});

test("writer and salesman are the same person only when initials match exactly", function () {
  assert.equal(sameInitials("JC", "jc"), true);
  assert.equal(sameInitials(" JC ", "JC"), true);
  assert.equal(sameInitials("CW", "BF"), false);
  assert.equal(sameInitials("SK", "RSK"), false);
  assert.equal(sameInitials("", "JC"), false);
  assert.equal(sameInitials("JC", ""), false);
  assert.equal(sameInitials(null, null), false);
});

test("entry status separates salesmen who write every order from salesmen who write none", function () {
  assert.equal(entryStatus(4, 4), "enters-all");
  assert.equal(entryStatus(0, 9), "enters-none");
  assert.equal(entryStatus(2, 5), "partial");
  assert.equal(entryStatus(0, 0), "none");
});

test("customer care follows dollar amount, then order count", function () {
  assert.equal(careFor(80, 20, 1, 9), "salesman");
  assert.equal(careFor(10, 90, 8, 1), "writer");
  assert.equal(careFor(40, 40, 3, 1), "salesman");
  assert.equal(careFor(40, 40, 1, 6), "writer");
  assert.equal(careFor(15, 15, 2, 2), "split");
  assert.equal(careFor(0, 0, 0, 0), "none");
  assert.equal(careFor(-5, 40, 1, 2), "writer");
});

test("writer report splits self-entered sales and scales merchandise", function () {
  const raw = {
    window: { startDate: "2026-01-01", endDate: "2026-11-17" },
    writers: [
      { initials: "JC", writer: "John Cooper", writer_label: "John Cooper (JC)", orders: 4, self_orders: 4, sales: 100, self_sales: 100 },
      { initials: "CW", writer: "Colter Weaver", writer_label: "Colter Weaver (CW)", orders: 6, self_orders: 0, sales: 50, self_sales: 0 },
    ],
    salesmen: [
      { initials: "JC", salesman: "John Cooper", orders: 4, self_orders: 4, sales: 100, self_sales: 100 },
      { initials: "BF", salesman: "Barret Fisher", orders: 6, self_orders: 0, sales: 50, self_sales: 0 },
      { initials: "JR", salesman: "John Roberts", orders: 3, self_orders: 1, sales: 30, self_sales: 10 },
      { initials: "H", salesman: "HOUSE", orders: 8, self_orders: 0, sales: 80, self_sales: 0 },
    ],
    customers: [
      { customer: "Acme", cust_num: "100", orders: 4, self_orders: 4, sales: 100, self_sales: 100 },
      { customer: "Bright", cust_num: "200", orders: 6, self_orders: 0, sales: 50, self_sales: 0 },
    ],
    care: [
      { care: "salesman", customers: 1, orders: 4, sales: 100 },
      { care: "writer", customers: 2, orders: 6, sales: 50 },
    ],
    writerOptions: ["Barret Fisher (BF)", "Colter Weaver (CW)", "John Cooper (JC)", "John Roberts (JR)"],
    salesmanOptions: ["Barret Fisher", "John Cooper"],
  };

  const plain = shapeWriterReport(raw, null);
  assert.equal(plain.kpis.sales, 150);
  assert.equal(plain.kpis.selfSales, 100);
  assert.equal(plain.kpis.otherSales, 50);
  assert.equal(plain.kpis.orders, 10);
  assert.equal(plain.kpis.selfOrders, 4);
  assert.equal(plain.kpis.entersAllCount, 1);
  assert.equal(plain.kpis.entersNoneCount, 1);
  assert.equal(plain.kpis.partialCount, 1);
  assert.equal(plain.kpis.genericCount, 1);
  assert.equal(plain.entersAll[0].name, "John Cooper");
  assert.equal(plain.entersNone[0].name, "Barret Fisher");
  assert.equal(plain.entersNone[0].person, true);
  assert.equal(plain.salesmen[0].name, "Barret Fisher");
  assert.equal(plain.salesmen[plain.salesmen.length - 1].name, "HOUSE");
  assert.equal(plain.salesmen[plain.salesmen.length - 1].person, false);
  assert.equal(plain.entersNone[0].otherSales, 50);
  assert.equal(plain.writers[1].writerLabel, "Colter Weaver (CW)");
  assert.equal(plain.customers[1].care, "writer");
  assert.equal(plain.customers[1].careLabel, "Generic writer");
  assert.equal(plain.customers[0].careLabel, "Salesman");
  assert.equal(plain.care.writer.customers, 2);
  assert.equal(plain.care.salesman.sales, 100);
  assert.deepEqual(plain.catalogs.writers, ["Barret Fisher (BF)", "Colter Weaver (CW)", "John Cooper (JC)", "John Roberts (JR)"]);
  assert.equal(plain.window.endDate, "2026-11-17");

  const scaled = shapeWriterReport(raw, { window: { salesFactor: 2 } });
  assert.equal(scaled.kpis.sales, 300);
  assert.equal(scaled.kpis.selfSales, 200);
  assert.equal(scaled.kpis.otherSales, 100);
  assert.equal(scaled.kpis.orders, 10);
  assert.equal(scaled.writers[0].selfSales, 200);
  assert.equal(scaled.care.writer.sales, 100);
  assert.equal(scaled.kpis.selfPct, plain.kpis.selfPct);
});

const CPG_SCOPE = buildTenantScope({
  tenants: [{ id: "11111111-1111-1111-1111-111111111111", tag: "cpg", name: "CPG" }],
  salesmanByTenant: { cpg: null },
});

function pgliteSql(db: { query: (text: string, params?: unknown[]) => Promise<{ rows: unknown[] }> }) {
  const sql: any = async function (strings: TemplateStringsArray | string, ...values: unknown[]) {
    if (typeof strings === "string") {
      const result = await db.query(strings, values);
      return result.rows;
    }
    let text = String(strings[0] || "");
    const params: unknown[] = [];
    for (let i = 0; i < values.length; i++) {
      params.push(values[i]);
      text += "$" + params.length + String(strings[i + 1] || "");
    }
    const result = await db.query(text, params);
    return result.rows;
  };
  return sql;
}

async function seedWriterSales(db: { exec: (sql: string) => Promise<unknown> }, includeOtherTenant: boolean) {
  const header = "nte_invoice_h";
  const detail = "nte_invoice_d";
  await db.exec(
    "CREATE SCHEMA IF NOT EXISTS public;" +
      "DROP TABLE IF EXISTS public." +
      detail +
      ";" +
      "DROP TABLE IF EXISTS public." +
      header +
      ";" +
      "CREATE TABLE public." +
      header +
      " (" +
      " tenant_id text, invoice_num text, inv_date text, ord_entby text, writer_name text," +
      " slsman text, slmn_name_full text, mdse_amt text, cust_num text, cust_nm text, branch text);" +
      "CREATE TABLE public." +
      detail +
      " (" +
      " tenant_id text, \"INVOICE#\" text, \"PROD\" text, \"PROD.LINE\" text, \"PRICE.GROUP\" text);" +
      "INSERT INTO public." +
      header +
      " VALUES" +
      " ('cpg', 'INV-1', '2026-06-01', 'JC', 'John Cooper', 'JC', 'John Cooper', '100', '100', 'Acme', 'DAL')," +
      " ('cpg', 'INV-2', '2026-06-02', 'JC', 'John Cooper', 'JC', 'John Cooper', '40', '100', 'Acme', 'DAL');" +
      "INSERT INTO public." +
      detail +
      " VALUES" +
      " ('cpg', 'INV-1', 'PIPE', 'WIDGET', 'A')," +
      " ('cpg', 'INV-2', 'PIPE', 'PIPE', 'A');"
  );
  if (!includeOtherTenant) return;
  await db.exec(
    "INSERT INTO public." +
      header +
      " VALUES" +
      " ('bf', 'INV-1', '2026-06-01', 'ZZ', 'Other Tenant Writer', 'ZZ', 'Other Tenant Writer', '999', '900', 'Other Co', 'NY');" +
      "INSERT INTO public." +
      detail +
      " VALUES" +
      " ('bf', 'INV-1', 'PIPE', 'PIPE', 'A');"
  );
}

function writerQ(db: { query: (text: string, params?: unknown[]) => Promise<{ rows: unknown[] }> }, productLine: string | null) {
  return {
    sql: scopedSql(pgliteSql(db)),
    scope: CPG_SCOPE,
    startDate: "2026-01-01",
    endDate: "2026-12-31",
    salesman: null,
    branch: null,
    productLine: productLine,
    priceGroup: null,
    writer: null,
  };
}

test("writer sales PGlite load excludes another tenant and keeps in-scope totals", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const mixed = new PGlite();
  const own = new PGlite();
  try {
    await seedWriterSales(mixed, true);
    await seedWriterSales(own, false);

    const mixedAll = shapeWriterReport(await loadWriterSales(writerQ(mixed, null)), null);
    const ownAll = shapeWriterReport(await loadWriterSales(writerQ(own, null)), null);
    assert.equal(mixedAll.kpis.sales, 140);
    assert.equal(ownAll.kpis.sales, 140);
    assert.equal(mixedAll.kpis.sales, ownAll.kpis.sales);
    assert.equal(mixedAll.kpis.orders, ownAll.kpis.orders);
    assert.equal(mixedAll.writers.length, 1);
    assert.equal(mixedAll.writers[0].initials, "JC");
    assert.equal(
      mixedAll.writers.some(function (row: { name: string }) {
        return row.name.indexOf("Other Tenant") >= 0;
      }),
      false
    );
    assert.equal(
      mixedAll.salesmen.some(function (row: { initials: string }) {
        return row.initials === "ZZ";
      }),
      false
    );

    const mixedPipe = shapeWriterReport(await loadWriterSales(writerQ(mixed, "PIPE")), null);
    const ownPipe = shapeWriterReport(await loadWriterSales(writerQ(own, "PIPE")), null);
    assert.equal(mixedPipe.kpis.sales, 40);
    assert.equal(ownPipe.kpis.sales, 40);
    assert.equal(mixedPipe.kpis.sales, ownPipe.kpis.sales);
    assert.equal(mixedPipe.kpis.orders, 1);
    assert.equal(mixedPipe.writers[0].initials, "JC");
    assert.equal(mixedPipe.writers[0].sales, 40);

    const otherLines = await mixed.query(
      "SELECT tenant_id FROM public.nte_invoice_d WHERE TRIM(tenant_id::text) = ANY($1::text[])",
      [["cpg"]]
    );
    assert.equal(otherLines.rows.length, 2);
    assert.equal(
      otherLines.rows.some(function (row: { tenant_id: string }) {
        return String(row.tenant_id) === "bf";
      }),
      false
    );
  } finally {
    await mixed.close();
    await own.close();
  }
});
