import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

function read(rel: string) {
  return readFileSync(rel, "utf8");
}

function sqlTemplatesFromSource(source: string) {
  const out: string[] = [];
  const re = /sql`([\s\S]*?)`/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source))) {
    out.push(match[1]);
  }
  return out;
}

function aliasRefsWithoutFrom(sql: string, alias: string, table: string) {
  const usesAlias = new RegExp("\\b" + alias + "\\.").test(sql);
  if (!usesAlias) return false;
  return !new RegExp("nte_" + table + "\\s+" + alias + "\\b", "i").test(sql);
}

function danglingIn(rel: string) {
  const templates = sqlTemplatesFromSource(read(rel));
  const dangling: string[] = [];
  for (let i = 0; i < templates.length; i++) {
    const sql = templates[i];
    if (aliasRefsWithoutFrom(sql, "d", "invoice_d") && !/\bdisc_cust d\b/.test(sql) && !/\bFROM computed c\b/.test(sql)) {
      dangling.push(rel + " query " + (i + 1) + " references d. without nte_invoice_d d");
    }
    if (aliasRefsWithoutFrom(sql, "h", "invoice_h")) {
      dangling.push(rel + " query " + (i + 1) + " references h. without nte_invoice_h h");
    }
  }
  return dangling;
}

test("Invoice / Returns / GL / AR-AP SQL templates do not dangle alias d or h", function () {
  const files = [
    "app/api/kpis/route.ts",
    "app/api/sales/route.ts",
    "app/api/invoice/margin/route.ts",
    "app/api/invoice/freight/route.ts",
    "app/api/invoice/margin-leak/route.ts",
    "app/api/invoice/variance/route.ts",
    "app/api/invoice/variance/breakdown/route.ts",
    "app/lib/returnsLib.ts",
    "app/lib/returnsOverviewCore.ts",
    "app/lib/glLib.ts",
    "app/api/ar/open/route.ts",
    "app/api/ap/open/route.ts",
    "app/api/ar/paid/route.ts",
    "app/lib/arPaidSlice.ts",
    "app/api/ap/paid/route.ts",
  ];
  const dangling: string[] = [];
  for (let i = 0; i < files.length; i++) {
    dangling.push.apply(dangling, danglingIn(files[i]));
  }
  assert.deepEqual(dangling, []);
});

test("Invoice Dash KPIs scan once in parallel and skip REGEXP_REPLACE", function () {
  const src = read("app/api/kpis/route.ts");
  assert.equal(src.indexOf("Promise.all") >= 0, true);
  assert.equal(src.indexOf("REGEXP_REPLACE"), -1);
  assert.equal(src.indexOf("maxDuration") >= 0, true);
  assert.equal(src.indexOf("REPLACE(REPLACE(TRIM(h.mdse_amt)") >= 0, true);
  const templates = sqlTemplatesFromSource(src);
  assert.equal(templates.length, 3);
  assert.equal(templates[2].indexOf("MIN(h.inv_date::date)") >= 0, true);
});

test("AR Open groups overdue on AR cust_num, looks up names, and catalogs every open-AR customer", function () {
  const src = read("app/api/ar/open/route.ts");
  assert.equal(src.indexOf("shouldJoinInvoiceHForAr") >= 0, true);
  assert.equal(src.indexOf("ON (${joinHeader}::boolean)") >= 0, true);
  assert.equal(src.indexOf("h.invoice_num = NULLIF(TRIM(ar.invoice_num), '')") >= 0, true);
  assert.equal(src.indexOf("NULLIF(TRIM(h.invoice_num), '') = NULLIF(TRIM(ar.invoice_num), '')"), -1);
  assert.equal(src.indexOf("NULLIF(TRIM(ar.cust_num)") >= 0, true);
  assert.equal(src.indexOf("LEFT JOIN LATERAL") >= 0, true);
  assert.equal(src.indexOf("h.cust_num = o.cust_num") >= 0, true);
  assert.equal(src.indexOf("h.tenant_id = c.tenant_tag") >= 0, true);
  assert.equal(src.indexOf("ORDER BY h.inv_date DESC, h.invoice_num DESC") >= 0, true);
  assert.equal(src.indexOf("WITH ar_cust AS") >= 0, true);
  assert.equal(src.indexOf("LIMIT 5000"), -1);
  assert.equal(src.indexOf("LIMIT 400"), -1);
  assert.equal(/ORDER BY label\s+LIMIT/.test(src), false);
  assert.equal(src.indexOf('SELECT DISTINCT COALESCE(NULLIF(TRIM(ar.shipto)'), -1);
  assert.equal(src.indexOf("REGEXP_REPLACE(TRIM(ar.balance)"), -1);
});

test("GL period load dedupes nte_gl_group so multi-tenant group rows cannot cartesian", function () {
  const src = read("app/lib/glLib.ts");
  assert.equal(src.indexOf("SELECT DISTINCT ON (TRIM(tenant_id::text), LOWER(TRIM(group_code)))") >= 0, true);
  assert.equal(src.indexOf("TRIM(g.tenant_id) = TRIM(b.tenant_id::text)") >= 0, true);
  assert.equal(src.indexOf("25000 * Math.max(1, tags.length)") >= 0, true);
  assert.equal(src.indexOf("LIMIT ${rowLimit}") >= 0, true);
  assert.equal(src.indexOf("REGEXP_REPLACE"), -1);
  assert.equal(src.indexOf("SELECT *"), -1);
});

test("Invoice / Returns / AR-AP owned load SQL skip REGEXP_REPLACE", function () {
  const files = [
    "app/api/kpis/route.ts",
    "app/api/sales/route.ts",
    "app/api/invoice/margin/route.ts",
    "app/api/invoice/freight/route.ts",
    "app/api/invoice/margin-leak/route.ts",
    "app/api/invoice/variance/route.ts",
    "app/api/invoice/variance/breakdown/route.ts",
    "app/api/trends/route.ts",
    "app/api/top-products/route.ts",
    "app/api/top-customers/route.ts",
    "app/api/shipvia/route.ts",
    "app/api/geography/route.ts",
    "app/lib/returnsLib.ts",
    "app/lib/returnsOverviewCore.ts",
    "app/api/ar/open/route.ts",
    "app/api/ap/open/route.ts",
    "app/api/ar/paid/route.ts",
    "app/lib/arPaidSlice.ts",
    "app/api/ap/paid/route.ts",
    "app/lib/glLib.ts",
  ];
  const leftover: string[] = [];
  for (let i = 0; i < files.length; i++) {
    if (read(files[i]).indexOf("REGEXP_REPLACE(") >= 0) leftover.push(files[i]);
  }
  assert.deepEqual(leftover, []);
});

test("owned load SQL does not SELECT * from NTE extracts", function () {
  const files = [
    "app/api/kpis/route.ts",
    "app/api/sales/route.ts",
    "app/api/invoice/margin/route.ts",
    "app/api/invoice/freight/route.ts",
    "app/api/invoice/margin-leak/route.ts",
    "app/api/invoice/variance/route.ts",
    "app/api/invoice/variance/breakdown/route.ts",
    "app/lib/returnsLib.ts",
    "app/lib/returnsOverviewCore.ts",
    "app/lib/glLib.ts",
    "app/api/ar/open/route.ts",
    "app/api/ap/open/route.ts",
    "app/api/ar/paid/route.ts",
    "app/lib/arPaidSlice.ts",
    "app/api/ap/paid/route.ts",
  ];
  const bad: string[] = [];
  for (let i = 0; i < files.length; i++) {
    const templates = sqlTemplatesFromSource(read(files[i]));
    for (let t = 0; t < templates.length; t++) {
      if (/SELECT\s+\*\s+FROM\s+public\.nte_/i.test(templates[t])) {
        bad.push(files[i] + " query " + (t + 1));
      }
    }
  }
  assert.deepEqual(bad, []);
});
