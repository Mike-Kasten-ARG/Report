import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Bar, BarChart } from "recharts";
import { test } from "node:test";
import { warehouseChartLabel, warehouseHeatChartRows } from "./opsDisplay";

function collectTs(dir: string, out: string[]) {
  const entries = readdirSync(dir, { withFileTypes: true });
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (entry.name === "node_modules" || entry.name === ".next") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      collectTs(full, out);
      continue;
    }
    if (entry.isFile() && (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) && !entry.name.endsWith(".test.ts") && !entry.name.endsWith(".test.tsx")) {
      out.push(full);
    }
  }
  return out;
}

test("warehouseChartLabel prefers a name on the row", function () {
  assert.equal(warehouseChartLabel("1", { warehouse: "1", warehouseName: "Atlanta" }), "Atlanta");
  assert.equal(warehouseChartLabel("2", { warehouse: "2", name: "Main DC" }), "Main DC");
  assert.equal(warehouseChartLabel("4", { warehouse: "4", label: "West" }), "West");
});

test("ops charts keep the raw warehouse field and label the axis separately", function () {
  const backorders = readFileSync("app/operations-dash/backorders/page.tsx", "utf8");
  const warehouse = readFileSync("app/operations-dash/warehouse/page.tsx", "utf8");
  assert.match(backorders, /warehouseLabel:\s*warehouseChartLabel/);
  assert.match(backorders, /dataKey=["']warehouseLabel["']/);
  assert.doesNotMatch(backorders, /warehouse:\s*warehouseChartLabel/);
  assert.match(warehouse, /warehouseHeatChartRows/);
  assert.match(warehouse, /dataKey=["']warehouseLabel["']/);
  assert.doesNotMatch(warehouse, /warehouse:\s*warehouseChartLabel/);
});

test("warehouseChartLabel falls back to Warehouse N for bare codes", function () {
  assert.equal(warehouseChartLabel("1"), "Warehouse 1");
  assert.equal(warehouseChartLabel("2", { warehouse: "2" }), "Warehouse 2");
  assert.equal(warehouseChartLabel("04"), "Warehouse 04");
  assert.equal(warehouseChartLabel("ATL"), "ATL");
  assert.equal(warehouseChartLabel("Main"), "Main");
  assert.equal(warehouseChartLabel(""), "Unknown warehouse");
  assert.equal(warehouseChartLabel("Unknown"), "Unknown warehouse");
});

function svgFills(html: string) {
  const out: string[] = [];
  const re = /<path\b[^>]*class="recharts-rectangle"[^>]*>/g;
  let tag: RegExpExecArray | null;
  while ((tag = re.exec(html))) {
    const fill = /fill="([^"]+)"/.exec(tag[0]);
    if (fill) out.push(fill[1]);
  }
  return out;
}

function isCssColor(value: string) {
  return /^#|^rgb|^hsl|^var\(/i.test(value);
}

function renderWarehouseBars(rows: object[]) {
  return renderToStaticMarkup(
    createElement(
      BarChart,
      { width: 400, height: 200, data: rows },
      createElement(Bar, { dataKey: "oh", fill: "#60a5fa", isAnimationActive: false }),
      createElement(Bar, { dataKey: "fillPct", fill: "#22c55e", isAnimationActive: false })
    )
  );
}

test("warehouse heat chart rows keep Fill % off Recharts paint keys", function () {
  const poisoned = { warehouse: "1", fill: 55.558, boQty: 2, oh: 10, committed: 1, onPo: 0, avail: 9 };
  const poisonedFills = svgFills(renderWarehouseBars([poisoned]));
  assert.ok(poisonedFills.length >= 1);
  assert.equal(
    poisonedFills.some(function (fill) {
      return !isCssColor(fill);
    }),
    true
  );

  const fromApi = warehouseHeatChartRows([
    { warehouse: "1", fillPct: 55.558, boQty: 2, oh: 10, committed: 1, onPo: 0, avail: 9 },
  ]);
  const fromLegacy = warehouseHeatChartRows([poisoned]);
  assert.equal(fromApi.length, 1);
  assert.equal("fill" in fromApi[0], false);
  assert.equal("stroke" in fromApi[0], false);
  assert.equal("color" in fromApi[0], false);
  assert.equal(fromApi[0].fillPct, 55.558);
  assert.equal(fromLegacy[0].fillPct, 55.558);
  assert.equal("fill" in fromLegacy[0], false);
  const apiFills = svgFills(renderWarehouseBars(fromApi));
  const legacyFills = svgFills(renderWarehouseBars(fromLegacy));
  assert.deepEqual(apiFills, ["#60a5fa", "#22c55e"]);
  assert.deepEqual(legacyFills, ["#60a5fa", "#22c55e"]);
  assert.equal(apiFills.every(isCssColor), true);

  const page = readFileSync("app/operations-dash/warehouse/page.tsx", "utf8");
  assert.match(page, /dataKey="fillPct"/);
  assert.match(page, /dataKey="oh"/);
  assert.match(page, /fill="#60a5fa"/);
  assert.match(page, /fill="#22c55e"/);
  assert.doesNotMatch(page, /dataKey="fill"/);

  const core = readFileSync("app/lib/opsWarehouseCore.ts", "utf8");
  assert.match(core, /fillPct:/);
  assert.doesNotMatch(core, /fill: fill == null \? 0 : fill \* 100/);
});

test("ops charts do not feed Recharts reserved fill/stroke/color dataKeys", function () {
  const files = collectTs("app", []);
  let scanned = 0;
  for (let i = 0; i < files.length; i++) {
    const src = readFileSync(files[i], "utf8");
    if (src.indexOf('from "recharts"') < 0 && src.indexOf("from 'recharts'") < 0) continue;
    scanned += 1;
    assert.doesNotMatch(src, /dataKey=["']fill["']/, files[i]);
    assert.doesNotMatch(src, /dataKey=["']stroke["']/, files[i]);
    assert.doesNotMatch(src, /dataKey=["']color["']/, files[i]);
  }
  assert.ok(scanned > 10, "expected to scan Recharts consumers");
  const overview = readFileSync("app/components/OpsOverviewCharts.tsx", "utf8");
  assert.match(overview, /dataKey="fillPct"/);
  assert.match(overview, /stroke="#60a5fa"/);
  const slices = readFileSync("app/lib/opsOverviewSlices.ts", "utf8");
  assert.match(slices, /fillPct:/);
  assert.doesNotMatch(slices, /fill: fill == null \? 0 : fill \* 100/);
});
