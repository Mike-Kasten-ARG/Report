import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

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

function isHeaderOnly(sql: string) {
  return /FROM public\.nte_invoice_h h/.test(sql) && !/nte_invoice_d\s+d\b/.test(sql);
}

test("Margin Report SQL templates that use alias d also FROM/JOIN nte_invoice_d d", function () {
  const source = readFileSync("app/api/invoice/margin/route.ts", "utf8");
  const templates = sqlTemplatesFromSource(source);
  assert.ok(templates.length > 0, "expected neon sql templates in margin/route.ts");

  const dangling = [];
  for (let i = 0; i < templates.length; i++) {
    const sql = templates[i];
    if (aliasRefsWithoutFrom(sql, "d", "invoice_d")) {
      dangling.push("query " + (i + 1) + " references d. without nte_invoice_d d");
    }
    if (aliasRefsWithoutFrom(sql, "h", "invoice_h")) {
      dangling.push("query " + (i + 1) + " references h. without nte_invoice_h h");
    }
  }
  assert.deepEqual(dangling, []);
});

test("Margin Report header-only queries use ddim EXISTS, not alias d", function () {
  const source = readFileSync("app/api/invoice/margin/route.ts", "utf8");
  const headerOnly = sqlTemplatesFromSource(source).filter(isHeaderOnly);
  assert.ok(headerOnly.length >= 5, "expected header-only totals/monthly/customer queries");

  for (let i = 0; i < headerOnly.length; i++) {
    const sql = headerOnly[i];
    assert.equal(/\bd\./.test(sql), false, "header-only query " + (i + 1) + " must not use alias d");
    assert.equal(/FROM public\.nte_invoice_d ddim/.test(sql), true, "header-only query " + (i + 1) + " must EXISTS ddim");
    assert.equal(/ddim\."PROD\.LINE"/.test(sql), true);
    assert.equal(/ddim\."PRICE\.GROUP"/.test(sql), true);
    assert.equal(/ddim\."PROD"/.test(sql), true);
  }
});

test("Margin Report binds a product SKU filter and uses line dollars when set", function () {
  const source = readFileSync("app/api/invoice/margin/route.ts", "utf8");
  assert.equal(source.indexOf("${product}") >= 0, true);
  assert.equal(source.indexOf("product360") >= 0, false);
  assert.equal(source.indexOf('d."LINE.EXT"') >= 0, true);
  assert.equal(/product\s*\?/.test(source), true);
  assert.ok((source.match(/product\s*\?/g) || []).length >= 5, "totals, monthly, and customer tables switch on SKU");
  assert.match(source, /x\.cust[\s\S]+?d\."LINE\.EXT"/);
  const skuCustomerDrops = sqlTemplatesFromSource(source).filter(function (sql) {
    return /x\.cust/.test(sql) && /LINE\.NET\.GP\$/.test(sql) && /LIMIT 8/.test(sql);
  });
  assert.equal(skuCustomerDrops.length, 1, "Biggest GP$ drops customers use line GP under a SKU");
});
