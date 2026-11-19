import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

function readRepo(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

test("vendor Received YTD is receipt-date KPI-window SUM with bound tenant tags", function () {
  const lib = readRepo("app/lib/purchasingLib.ts");
  const loadVendors = lib.slice(lib.indexOf("export async function loadVendors"), lib.indexOf("export async function loadLateInbound"));
  const receivedStart = loadVendors.indexOf("const recAmt = receiptAmountSql(schema)");
  const receivedEnd = loadVendors.indexOf("const hPo = hIdent(schema, \"poNum\")");
  assert.ok(receivedStart >= 0 && receivedEnd > receivedStart, "vendor received SQL stays in loadVendors");
  const received = loadVendors.slice(receivedStart, receivedEnd);
  assert.match(received, /const recDate = rIdent\(schema, "recDate"\)/);
  assert.match(received, /sqlDate\(recDate\)/);
  assert.match(received, /BETWEEN \$1::date AND \$2::date/);
  assert.match(received, /const recParams = \[q\.kpiStart, q\.kpiEnd\]/);
  assert.match(received, /receiptAmountSql\(schema\)/);
  assert.match(received, /COALESCE\(SUM\(" \+\s*recAmt\s*\+\s*"\), 0\)/);
  assert.match(received, /receiptScopeAnd\("r", recParams, receiptScope\)/);
  assert.match(received, /GROUP BY 1, 2/);
  assert.doesNotMatch(received, /poDate|inv_date|invoice/);
  assert.doesNotMatch(received, /line_type|COMPLETE/);
  assert.match(lib, /function receiptScopeAnd[\s\S]*ANY\(\$" \+ params\.length \+ "::text\[\]\)/);
  assert.doesNotMatch(received, /tenant_id::text\) = '/);
});

test("Vendors page labels Received YTD as receipt-date, not a naive SUM", function () {
  const page = readRepo("app/purchasing-dash/vendors/page.tsx");
  assert.match(page, /title="Received YTD, by receipt date"/);
  assert.match(page, />\s*Received YTD\s*</);
  const route = readRepo("app/api/purchasing/vendors/route.ts");
  assert.match(route, /label:\s*"Received YTD, by receipt date"/);
  const overview = readRepo("app/purchasing-dash/overview/page.tsx");
  assert.match(overview, /subtitle=\{receiptFeedLoaded \? "By receipt date"/);
});
