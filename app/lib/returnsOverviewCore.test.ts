import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { RETURNS_CORE_QUERY_CONTRACT, RETURNS_QTY_SQL } from "./returnsOverviewCore";

function readRepo(rel: string) {
  return fs.readFileSync(path.join(process.cwd(), rel), "utf8");
}

test("returns core contract stays chrome-first and cheap", function () {
  assert.equal(RETURNS_CORE_QUERY_CONTRACT.usesRegexpReplace, false);
  assert.equal(RETURNS_CORE_QUERY_CONTRACT.usesCreateIndex, false);
  assert.equal(RETURNS_CORE_QUERY_CONTRACT.driveFromInvoiceHeader, true);
  assert.equal(RETURNS_CORE_QUERY_CONTRACT.scanKpiWindowOnly, true);
  assert.equal(RETURNS_CORE_QUERY_CONTRACT.deferChartsAndCatalogs, true);
  assert.equal(RETURNS_CORE_QUERY_CONTRACT.invDatePredicate, "h.inv_date::date");
  assert.equal(RETURNS_QTY_SQL.indexOf("REGEXP"), -1);
});

test("returns core module drives from invoice_h and skips REGEXP / CREATE INDEX", function () {
  const src = readRepo("app/lib/returnsOverviewCore.ts");
  assert.equal(src.indexOf("REGEXP_REPLACE("), -1);
  assert.equal(src.indexOf("CREATE INDEX"), -1);
  assert.equal(src.indexOf("COUNT(DISTINCT"), -1);
  assert.equal(src.indexOf("FROM public.nte_invoice_h h") >= 0, true);
  assert.equal(src.indexOf('ON d."INVOICE#" = h.invoice_num') >= 0, true);
  assert.equal(src.indexOf("UPPER(RIGHT(TRIM(h.invoice_num), 1)) <> 'V'") >= 0, true);
  assert.equal(src.indexOf("TRIM(d.tenant_id::text) = TRIM(h.tenant_id::text)") >= 0, true);
  assert.equal(src.indexOf("h.inv_date::date >=") >= 0, true);
  assert.equal(src.indexOf("trailingScoreMonths"), -1);
  assert.equal(src.indexOf("MONTHLY_MONTHS"), -1);
  assert.equal(src.indexOf("loadReturnLines"), -1);
});

test("returns core route stays a thin lambda on the slim loader", function () {
  const src = readRepo("app/api/returns/overview/core/route.ts");
  assert.equal(src.indexOf("loadReturnsOverviewCore") >= 0, true);
  assert.equal(src.indexOf('from "../../../../lib/returnsLib"'), -1);
  assert.equal(src.indexOf("maxDuration = 15") >= 0, true);
});
