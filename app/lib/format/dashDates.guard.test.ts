import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { formatDateTimeET } from "./datetime";

test("Backorders Order date uses the shared ET datetime formatter", function () {
  const page = readFileSync("app/operations-dash/backorders/page.tsx", "utf8");
  assert.match(page, /from ["']\.\.\/\.\.\/lib\/format\/datetime["']/);
  assert.match(page, /formatDateTimeET/);
  assert.match(page, /key:\s*["']date["'][\s\S]*format:\s*\(v\)\s*=>\s*formatDateTimeET\(v\)/);
  assert.doesNotMatch(page, /function\s+fmtDate\s*\(/);
  assert.doesNotMatch(page, /t\.slice\(5,\s*7\)/);
});

test("Invoice freight and margin-leak Date cells use formatDateTimeET", function () {
  const freight = readFileSync("app/invoice-dash/freight/page.tsx", "utf8");
  const leak = readFileSync("app/invoice-dash/margin-leak/page.tsx", "utf8");
  assert.match(freight, /from ["']\.\.\/\.\.\/lib\/format\/datetime["']/);
  assert.match(leak, /from ["']\.\.\/\.\.\/lib\/format\/datetime["']/);
  assert.match(freight, /key:\s*["']invDate["'][\s\S]*format:\s*\(v\)\s*=>\s*formatDateTimeET\(v\)/);
  assert.match(leak, /key:\s*["']invDate["'][\s\S]*format:\s*\(v\)\s*=>\s*formatDateTimeET\(v\)/);
});

test("shared formatter is what the Backorders Order date column would print", function () {
  assert.equal(formatDateTimeET("2026-10-23"), "Oct 23, 2026");
  assert.equal(formatDateTimeET("10/23/2026"), "Oct 23, 2026");
  assert.equal(formatDateTimeET("2026-10-23T19:42:00Z"), "Oct 23, 2026 3:42 PM ET");
});
