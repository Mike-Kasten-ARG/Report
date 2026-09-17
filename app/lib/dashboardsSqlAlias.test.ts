import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const OWNED_SQL_FILES = [
  "app/api/open-orders/route.ts",
  "app/api/quotes/route.ts",
  "app/api/quotes/customers/route.ts",
  "app/api/customer-scorecard/route.ts",
  "app/api/vendor-scorecard/route.ts",
  "app/api/sales-scorecard/route.ts",
  "app/api/salesperson-scorecard/route.ts",
  "app/lib/mikes360/lists.ts",
  "app/lib/mikes360/product360.ts",
  "app/lib/mikes360/productLine360.ts",
];

function sqlTemplatesFromSource(source: string) {
  const out: string[] = [];
  const re = /sql`([\s\S]*?)`/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source))) {
    out.push(match[1]);
  }
  return out;
}

function aliasHasFrom(sql: string, alias: string, tables: string[]) {
  if (!new RegExp("\\b" + alias + "\\.").test(sql)) return true;
  for (let i = 0; i < tables.length; i++) {
    if (new RegExp("nte_" + tables[i] + "\\s+" + alias + "\\b", "i").test(sql)) return true;
  }
  return false;
}

function isInvoiceHeaderOnly(sql: string) {
  return /FROM public\.nte_invoice_h h/.test(sql) && !/nte_invoice_d\s+d\b/.test(sql);
}

test("owned dashboard SQL templates that use alias d/h also FROM the matching NTE table", function () {
  const dangling: string[] = [];
  for (let f = 0; f < OWNED_SQL_FILES.length; f++) {
    const path = OWNED_SQL_FILES[f];
    const templates = sqlTemplatesFromSource(readFileSync(path, "utf8"));
    assert.ok(templates.length > 0, "expected neon sql templates in " + path);
    for (let i = 0; i < templates.length; i++) {
      const sql = templates[i];
      if (!aliasHasFrom(sql, "d", ["invoice_d", "so_d"])) {
        dangling.push(path + " query " + (i + 1) + " references d. without nte_invoice_d/so_d d");
      }
      if (!aliasHasFrom(sql, "h", ["invoice_h", "so_h", "quotes_h"])) {
        dangling.push(path + " query " + (i + 1) + " references h. without nte_*_h h");
      }
    }
  }
  assert.deepEqual(dangling, []);
});

test("owned header-only invoice queries do not use alias d (parse-time missing FROM d)", function () {
  const bad: string[] = [];
  for (let f = 0; f < OWNED_SQL_FILES.length; f++) {
    const path = OWNED_SQL_FILES[f];
    const headerOnly = sqlTemplatesFromSource(readFileSync(path, "utf8")).filter(isInvoiceHeaderOnly);
    for (let i = 0; i < headerOnly.length; i++) {
      if (/\bd\./.test(headerOnly[i])) {
        bad.push(path + " header-only query " + (i + 1) + " uses alias d");
      }
    }
  }
  assert.deepEqual(bad, []);
});

test("owned scorecards cast inv_date to date instead of comparing text >= date", function () {
  const files = [
    "app/api/customer-scorecard/route.ts",
    "app/api/vendor-scorecard/route.ts",
    "app/api/sales-scorecard/route.ts",
    "app/api/salesperson-scorecard/route.ts",
    "app/lib/mikes360/lists.ts",
    "app/lib/mikes360/product360.ts",
    "app/lib/mikes360/productLine360.ts",
  ];
  for (let i = 0; i < files.length; i++) {
    const src = readFileSync(files[i], "utf8");
    assert.equal(/\bh\.inv_date\s*[><=]/.test(src), false, files[i] + " must not compare raw inv_date to a date");
    assert.equal(src.indexOf("h.inv_date::date") >= 0, true, files[i] + " must cast inv_date::date");
  }
});

test("Product 360 coreCall is caught like Product Line 360 (uncaught core was a 500)", function () {
  const src = readFileSync("app/lib/mikes360/product360.ts", "utf8");
  assert.equal(src.indexOf("Product core failed") >= 0, true);
  assert.equal(src.indexOf("core = await coreCall()") >= 0, true);
  assert.equal(src.indexOf("coreCall().catch") >= 0, true);
});

test("owned scorecard/open-order/360 SQL skip REGEXP_REPLACE like Invoice KPIs (#172 timeouts)", function () {
  const files = [
    "app/api/open-orders/route.ts",
    "app/api/quotes/route.ts",
    "app/api/quotes/customers/route.ts",
    "app/api/customer-scorecard/route.ts",
    "app/api/vendor-scorecard/route.ts",
    "app/api/sales-scorecard/route.ts",
    "app/api/salesperson-scorecard/route.ts",
    "app/lib/mikes360/product360.ts",
    "app/lib/mikes360/productLine360.ts",
  ];
  for (let i = 0; i < files.length; i++) {
    const src = readFileSync(files[i], "utf8");
    assert.equal(src.indexOf("REGEXP_REPLACE"), -1, files[i] + " still uses REGEXP_REPLACE");
    assert.equal(src.indexOf("REPLACE(REPLACE(TRIM(") >= 0, true, files[i] + " should use REPLACE(REPLACE(TRIM(");
  }
});
