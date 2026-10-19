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

const PERIOD_YEAR_OR_MONTH =
  /CASE WHEN LENGTH\(\$\{period\}\) = 4 THEN TO_CHAR\(([^,]+), 'YYYY'\) ELSE TO_CHAR\(\1, 'YYYY-MM'\) END/;

test("AR paid joins header by PK, keeps six parallel scans, and does not touch timeouts or NTE DDL", function () {
  const src = read("app/api/ar/paid/route.ts");
  const templates = sqlTemplatesFromSource(src);
  assert.equal(templates.length, 6);
  const paid = templates.filter(function (sql) {
    return sql.indexOf("nte_accounting_invoice_paid") >= 0;
  });
  const gl = templates.filter(function (sql) {
    return sql.indexOf("nte_accounting_payments_ar") >= 0;
  });
  const labels = templates.filter(function (sql) {
    return sql.indexOf("SELECT DISTINCT") >= 0;
  });
  assert.equal(paid.length, 5);
  assert.equal(gl.length, 1);
  assert.equal(labels.length, 1);
  for (let i = 0; i < paid.length; i++) {
    assert.match(paid[i], /h\.tenant_id = p\.tenant_id/);
    assert.match(paid[i], /h\.invoice_num = p\.invoice_num/);
    assert.match(paid[i], /unnest\(/);
    assert.match(paid[i], /TRIM\(p\.tenant_id::text\) = ANY\(\$\{tenantTags\}::text\[\]\)/);
  }
  assert.match(gl[0], /h\.tenant_id = pay\.tenant_id/);
  assert.match(gl[0], /h\.invoice_num = pay\.invoice_num/);
  assert.match(gl[0], /unnest\(/);
  assert.equal(src.indexOf("NULLIF(TRIM(h.invoice_num), '') = NULLIF(TRIM(p.invoice_num), '')"), -1);
  assert.equal(src.indexOf("NULLIF(TRIM(h.invoice_num), '') = NULLIF(TRIM(pay.invoice_num), '')"), -1);
  assert.equal(/CREATE\s+(UNIQUE\s+)?INDEX/i.test(src), false);
  assert.equal(/ALTER\s+TABLE\s+.*nte_/i.test(src), false);
  assert.equal(src.indexOf("SET LOCAL statement_timeout"), -1);
  assert.equal(src.indexOf("statement_timeout"), -1);
  assert.match(src, /to_date\(TRIM\(p\.paid_date\), 'MM\/DD\/YYYY'\)/);
});

test("AR paid KPI period/month filter is also applied to Adjustments by GL", function () {
  const src = read("app/api/ar/paid/route.ts");
  const templates = sqlTemplatesFromSource(src);
  const kpi = templates[0];
  const timeline = templates[1];
  const discounts = templates[2];
  const gl = templates[3];
  const ranked = templates[4];
  assert.match(kpi, /\$\{paidOnTime\}/);
  assert.match(kpi, PERIOD_YEAR_OR_MONTH);
  assert.match(gl, PERIOD_YEAR_OR_MONTH);
  assert.match(gl, /TO_CHAR\(dt\.pay_date, 'YYYY'\)/);
  assert.match(gl, /TO_CHAR\(dt\.pay_date, 'YYYY-MM'\)/);
  assert.equal(timeline.indexOf("${period}"), -1);
  assert.equal(timeline.indexOf("${paidOnTime}"), -1);
  assert.equal(discounts.indexOf("${period}"), -1);
  assert.equal(discounts.indexOf("${paidOnTime}"), -1);
  assert.equal(ranked.indexOf("${period}"), -1);
  assert.equal(ranked.indexOf("${paidOnTime}"), -1);
  assert.match(kpi, /TO_CHAR\(paid_date, 'YYYY'\)/);
  assert.match(kpi, /TO_CHAR\(paid_date, 'YYYY-MM'\)/);
});
