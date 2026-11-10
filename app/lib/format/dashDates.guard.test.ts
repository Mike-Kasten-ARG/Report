import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DATETIME_ET_MIN_WIDTH, ORDER_NUM_MIN_WIDTH, formatDateColumn, formatDateTimeET } from "./datetime";

test("Backorders Order date uses the DATE column formatter", function () {
  const page = readFileSync("app/operations-dash/backorders/page.tsx", "utf8");
  assert.match(page, /from ["']\.\.\/\.\.\/lib\/format\/datetime["']/);
  assert.match(page, /formatDateColumn/);
  assert.match(page, /key:\s*["']date["'][\s\S]*format:\s*\(v\)\s*=>\s*formatDateColumn\(v\)/);
  assert.doesNotMatch(page, /function\s+fmtDate\s*\(/);
  assert.doesNotMatch(page, /t\.slice\(5,\s*7\)/);
});

test("Invoice freight and margin-leak Date cells use formatDateColumn", function () {
  const freight = readFileSync("app/invoice-dash/freight/page.tsx", "utf8");
  const leak = readFileSync("app/invoice-dash/margin-leak/page.tsx", "utf8");
  assert.match(freight, /from ["']\.\.\/\.\.\/lib\/format\/datetime["']/);
  assert.match(leak, /from ["']\.\.\/\.\.\/lib\/format\/datetime["']/);
  assert.match(freight, /key:\s*["']invDate["'][\s\S]*format:\s*\(v\)\s*=>\s*formatDateColumn\(v\)/);
  assert.match(leak, /key:\s*["']invDate["'][\s\S]*format:\s*\(v\)\s*=>\s*formatDateColumn\(v\)/);
});

test("shared formatter is what the Backorders Order date column would print", function () {
  assert.equal(formatDateColumn("2026-10-23"), "Oct 23, 2026");
  assert.equal(formatDateColumn("10/23/2026"), "Oct 23, 2026");
  assert.equal(formatDateTimeET("2026-10-23T19:42:00Z"), "Oct 23, 2026 3:42 PM ET");
});

test("open-order drilldown date and Order # cells get a no-wrap min width", function () {
  const raw = readFileSync("app/components/RawDataPage.tsx", "utf8");
  const table = readFileSync("app/components/DataTable.tsx", "utf8");
  const backorders = readFileSync("app/operations-dash/backorders/page.tsx", "utf8");
  assert.match(raw, /formatDateColumn/);
  assert.match(raw, /datetimeEtColumnProps/);
  assert.match(raw, /orderNumColumnProps/);
  assert.match(raw, /format === ["']date["'][\s\S]*formatDateColumn/);
  assert.match(table, /minWidth/);
  assert.match(table, /colStyle/);
  assert.match(table, /if \(role === ["']date["']\) return ["']10%["']/);
  assert.match(backorders, /datetimeEtColumnProps\(\)/);
  assert.match(backorders, /orderNumColumnProps\(\)/);
  assert.equal(formatDateColumn("2026-10-16"), "Oct 16, 2026");
  assert.equal(formatDateColumn("2026-10-16T04:00:00.000Z"), "Oct 16, 2026");
  assert.equal(formatDateTimeET("2026-10-23T00:00:00.000Z"), "Oct 22, 2026 8:00 PM ET");
  assert.ok(Number(String(DATETIME_ET_MIN_WIDTH).replace(/rem$/, "")) >= 12);
  assert.ok(Number(String(ORDER_NUM_MIN_WIDTH).replace(/rem$/, "")) >= 7);
});
