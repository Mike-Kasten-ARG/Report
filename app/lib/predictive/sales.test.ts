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

function lastAnyHeaderSql(sql: string) {
  const marker = "as last_any";
  const markerAt = sql.indexOf(marker);
  if (markerAt < 0) return null;
  const fromAt = sql.indexOf("FROM public.nte_invoice_h h", markerAt);
  if (fromAt < 0) return null;
  const endAt = sql.indexOf(") r ON r.cust = l.cust", fromAt);
  if (endAt < 0) return sql.slice(fromAt);
  return sql.slice(fromAt, endAt);
}

test("predictive sales SQL templates that use alias d also FROM/JOIN nte_invoice_d d", function () {
  const source = readFileSync("app/lib/predictive/sales.ts", "utf8");
  const templates = sqlTemplatesFromSource(source);
  assert.ok(templates.length > 0, "expected neon sql templates in predictive/sales.ts");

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

test("predictChurn SQL keeps salesman scope and ranks candidates by baseline", function () {
  const source = readFileSync("app/lib/predictive/sales.ts", "utf8");
  const templates = sqlTemplatesFromSource(source);
  const churn = templates.find((sql) => sql.indexOf("as tenant_lytd") >= 0);
  if (!churn) throw new Error("expected churn query with tenant_lytd");
  assert.match(
    churn,
    /\$\{salesman\}::text IS NULL OR LOWER\(NULLIF\(TRIM\(h\.slsman\), ''\)\) IN \(SELECT LOWER\(TRIM\(x\)\) FROM unnest\(string_to_array\(\$\{salesman\}::text, ','\)\) AS x\)/
  );
  assert.match(churn, /SUM\(x\.lytd\) OVER \(\) as tenant_lytd/);
  assert.match(churn, /ORDER BY GREATEST\(x\.prior90, x\.lytd\) DESC/);
  assert.equal(/ALTER\s+TABLE/i.test(churn), false);
});

test("predictBuyGaps last-any subquery is header-only with ddim EXISTS, not alias d", function () {
  const source = readFileSync("app/lib/predictive/sales.ts", "utf8");
  const buyGaps = sqlTemplatesFromSource(source).find((sql) => sql.indexOf("as last_any") >= 0);
  if (!buyGaps) throw new Error("expected last_any query");
  const headerOnly = lastAnyHeaderSql(buyGaps);
  if (!headerOnly) throw new Error("expected header-only last_any FROM nte_invoice_h h");
  assert.equal(/\bd\./.test(headerOnly), false);
  assert.equal(/FROM public\.nte_invoice_h h/.test(headerOnly), true);
  assert.equal(/FROM public\.nte_invoice_d ddim/.test(headerOnly), true);
  assert.equal(/ddim\."PROD\.LINE"/.test(headerOnly), true);
  assert.equal(/ddim\."PRICE\.GROUP"/.test(headerOnly), true);
});
