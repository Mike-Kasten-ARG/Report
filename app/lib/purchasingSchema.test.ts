import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sqlWhse } from "./purchasingSchema";

test("warehouse SQL does not use a $ end-anchor", function () {
  const sql = sqlWhse('h."whse"');
  assert.equal(sql.indexOf("$"), -1);
  assert.equal(sql.indexOf("!~ '[^0-9]'") > 0, true);
  assert.equal(sql.indexOf("Unknown") > 0, true);
});

test("global nte_po_d aliases stay the main mapping, not Late Inbound actbal_due", function () {
  const schema = readFileSync(join(process.cwd(), "app/lib/purchasingSchema.ts"), "utf8");
  const detail = schema.slice(schema.indexOf("const DETAIL_ALIASES"), schema.indexOf("const RECEIPT_ALIASES"));
  assert.match(detail, /prod: \["PROD", "prod", "prod_num", "item", "sku"\]/);
  assert.match(detail, /qtyOpen: \["QTY\.OPEN", "qty_open", "open_qty", "OPEN\.QTY", "QTY\.BO"\]/);
  assert.match(detail, /lineNum: \["LINE#", "line_num", "seq", "line"\]/);
  assert.doesNotMatch(detail, /actbal_due/);
  assert.doesNotMatch(detail, /"product"/);
  assert.doesNotMatch(detail, /line_cnt/);
  assert.match(schema, /const dMap = mapFields\(dCols, DETAIL_ALIASES\)/);
  assert.match(schema, /fillFuzzy\(dCols, d, dMap\.used,/);
  assert.doesNotMatch(schema, /pickPoDetailFields/);
  assert.doesNotMatch(schema, /pickLateInboundLineColumns/);
  const lib = readFileSync(join(process.cwd(), "app/lib/purchasingLib.ts"), "utf8");
  const overview = lib.slice(lib.indexOf("export async function loadPurchasingOverview"), lib.indexOf("export async function loadLateInbound"));
  assert.match(overview, /dIdent\(schema, "qtyOpen"\)/);
  assert.doesNotMatch(overview, /actbal_due/);
  assert.doesNotMatch(overview, /pickLateInboundLineColumns/);
});
