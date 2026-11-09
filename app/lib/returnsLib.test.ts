import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isoDay } from "./returnsQuery";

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

test("Returns Overview slices are one materialized header-driven invoice scan, not 14 regexp queries", function () {
  const source = readFileSync("app/lib/returnsLib.ts", "utf8");
  const overview = source.slice(
    source.indexOf("export async function loadReturnsOverview"),
    source.indexOf("export async function loadReturnLines")
  );
  const templates = sqlTemplatesFromSource(overview);
  assert.equal(templates.length, 1, "overview should issue a single SQL template");
  assert.equal(overview.indexOf("AS MATERIALIZED") >= 0, true);
  assert.equal(overview.indexOf("REGEXP_REPLACE"), -1);
  assert.equal(/FROM public\.nte_invoice_h h/.test(templates[0]), true);
  assert.equal(/JOIN public\.nte_invoice_d d/.test(templates[0]), true);
  assert.equal(templates[0].indexOf('ON d."INVOICE#" = h.invoice_num') >= 0, true);
  assert.equal(templates[0].indexOf("TRIM(d.tenant_id::text) = TRIM(h.tenant_id::text)") >= 0, true);
  assert.equal(templates[0].indexOf("MAX(inv_date)") >= 0, true);
  assert.equal(/\bddim\b/.test(templates[0]), false);
  assert.equal(overview.indexOf('partial: "slices"') >= 0, true);
});

test("Returns lines / customers / products skip REGEXP_REPLACE and drive from invoice_h", function () {
  const source = readFileSync("app/lib/returnsLib.ts", "utf8");
  assert.equal(source.indexOf("REGEXP_REPLACE"), -1);
  assert.equal(source.indexOf("FROM public.nte_invoice_d d"), -1);
  assert.equal(source.indexOf("FROM public.nte_invoice_h h") >= 0, true);
  assert.equal(source.indexOf('ON d."INVOICE#" = h.invoice_num') >= 0, true);
  assert.equal(source.indexOf("TRIM(d.tenant_id::text) = TRIM(h.tenant_id::text)") >= 0, true);
});

test("return queries drop voided invoices whose number ends in V", function () {
  const source = readFileSync("app/lib/returnsLib.ts", "utf8");
  const templates = sqlTemplatesFromSource(source);
  const joined = templates.filter((sql) => sql.indexOf('d."INVOICE#"') >= 0);
  assert.ok(joined.length > 1, "expected overview and lines queries");
  for (let i = 0; i < joined.length; i++) {
    assert.equal(joined[i].indexOf("UPPER(RIGHT(TRIM(h.invoice_num), 1)) <> 'V'") >= 0, true);
  }
});

test("return lines take the 400 cap after a calendar-date sort", function () {
  const source = readFileSync("app/lib/returnsLib.ts", "utf8");
  const orderAt = source.indexOf("ORDER BY h.inv_date::date DESC NULLS LAST");
  const limitAt = source.indexOf("LIMIT ${limit}");
  assert.equal(orderAt >= 0, true);
  assert.equal(limitAt > orderAt, true);
  assert.equal(isoDay("12/19/2025"), "2025-12-19");
  assert.equal(isoDay("2026-10-31"), "2026-10-31");
  const newest = ["2025-12-19", "2024-12-19", "2026-10-31"].sort().reverse();
  assert.equal(newest[0], "2026-10-31");
});
