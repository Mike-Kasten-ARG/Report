import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

function read(rel: string) {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

test("DataTable footers use footerCell instead of summing every numeric column", function () {
  const src = read("app/components/DataTable.tsx");
  assert.equal(src.indexOf("footerCell") >= 0, true);
  assert.equal(src.indexOf("sumColumn("), -1);
  assert.equal(src.indexOf("looksTotalable("), -1);
});

test("BI-06 State Breakdown wires a weighted avg invoice (total $ / invoice count)", function () {
  const src = read("app/invoice-dash/state-breakdown/page.tsx");
  assert.equal(src.indexOf('key: "avg"') >= 0, true);
  assert.equal(src.indexOf('kind: "weighted"') >= 0, true);
  assert.equal(src.indexOf('numeratorKey: "total"') >= 0, true);
  assert.equal(src.indexOf('denominatorKey: "count"') >= 0, true);
});

test("BI-09 GMROI SKU tables leave Turns / DIO / GMROI / GM% footers blank", function () {
  const src = read("app/inventory-dash/gmroi/page.tsx");
  assert.match(src, /key:\s*"turns"[\s\S]*total:\s*false/);
  assert.match(src, /key:\s*"dio"[\s\S]*total:\s*false/);
  assert.match(src, /key:\s*"gmroi"[\s\S]*total:\s*false/);
  assert.match(src, /key:\s*"gmPct"[\s\S]*total:\s*false/);
});

test("other DataTable ratio/average footers stay blank and dashboard widgets do not force-sum numbers", function () {
  const shorts = read("app/inventory-dash/shorts/page.tsx");
  assert.equal(shorts.indexOf('key: "avgWeekly"') >= 0, true);
  assert.equal(shorts.indexOf("total: false") >= 0, true);

  const leak = read("app/invoice-dash/margin-leak/page.tsx");
  assert.equal(leak.indexOf('key: "gpPct"') >= 0, true);
  assert.equal(leak.indexOf("total: false") >= 0, true);

  const widget = read("app/components/dashboards/DashboardWidgetCard.tsx");
  assert.equal(widget.indexOf('col.format === "pct" ? false : undefined') >= 0, true);
  assert.equal(widget.indexOf('col.format === "money" || col.format === "number"'), -1);
});
