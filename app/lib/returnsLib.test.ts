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

test("Returns Overview SQL templates that use alias d also FROM/JOIN nte_invoice_d d", function () {
  const source = readFileSync("app/lib/returnsLib.ts", "utf8");
  const templates = sqlTemplatesFromSource(source);
  assert.ok(templates.length > 0, "expected neon sql templates in returnsLib.ts");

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

test("Returns Overview as-of query is header-only with ddim EXISTS, not alias d", function () {
  const source = readFileSync("app/lib/returnsLib.ts", "utf8");
  const asOf = sqlTemplatesFromSource(source).find((sql) => sql.indexOf("MAX(h.inv_date)") >= 0);
  if (!asOf) throw new Error("expected as-of MAX(h.inv_date) query");
  assert.equal(/\bd\./.test(asOf), false);
  assert.equal(/FROM public\.nte_invoice_h h/.test(asOf), true);
  assert.equal(/FROM public\.nte_invoice_d ddim/.test(asOf), true);
  assert.equal(/ddim\."PROD\.LINE"/.test(asOf), true);
  assert.equal(/ddim\."PRICE\.GROUP"/.test(asOf), true);
});
