import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Bar, BarChart, Line, LineChart } from "recharts";
import { test } from "node:test";
import { formatLevelPct } from "./formatSigned";
import { mergeOpsOverview, opsOverviewChartState } from "./opsOverviewMode";
import { fillRatesChartRow, fillRatesChartRows, formatWarehouseHeatTooltip, warehouseChartLabel, warehouseHeatChartRows } from "./opsDisplay";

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
  assert.match(page, /formatWarehouseHeatTooltip/);
  assert.equal(formatWarehouseHeatTooltip(55.558, "Fill %"), "55.6%");
  assert.equal(formatWarehouseHeatTooltip(55.558, "OH"), "56");
  assert.notEqual(String(55.558), formatWarehouseHeatTooltip(55.558, "Fill %"));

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
  const overviewCore = readFileSync("app/lib/opsOverviewCore.ts", "utf8");
  const display = readFileSync("app/lib/opsDisplay.ts", "utf8");
  assert.match(slices, /fillRatesChartRow/);
  assert.match(overviewCore, /fillRatesChartRow/);
  assert.match(display, /fillPct: fillRate == null \? 0 : fillRate \* 100/);
  assert.doesNotMatch(slices, /fill: fill == null \? 0 : fill \* 100/);
  assert.doesNotMatch(overviewCore, /fill: fillMonth == null \? 0 : fillMonth \* 100/);
});

function lineCurveDs(html: string) {
  const out: string[] = [];
  const re = /<path\b[^>]*class="[^"]*recharts-line-curve[^"]*"[^>]*>/g;
  let tag: RegExpExecArray | null;
  while ((tag = re.exec(html))) {
    const d = / d="([^"]*)"/.exec(tag[0]);
    out.push(d ? d[1] : "");
  }
  return out;
}

test("Fill & Rates plots non-zero fillPct from core-only rows when slices fail", function () {
  const coreSrc = readFileSync("app/lib/opsOverviewCore.ts", "utf8");
  assert.match(coreSrc, /fillRatesChartRow\(/);
  assert.match(coreSrc, /fillPct/);
  assert.doesNotMatch(coreSrc, /fill: fillMonth == null \? 0 : fillMonth \* 100/);

  const FILL_RATE = 0.561;
  const BO_RATE = 0.021;
  const FILL_PCT = FILL_RATE * 100;
  const BO_PCT = BO_RATE * 100;
  assert.equal(formatLevelPct(FILL_RATE), "56.1%");
  assert.equal(formatLevelPct(BO_RATE), "2.1%");
  assert.equal(Number(FILL_PCT.toFixed(1)), 56.1);
  assert.equal(Number(BO_PCT.toFixed(1)), 2.1);

  const built = fillRatesChartRow("2026-10", FILL_RATE, BO_RATE, 40);
  assert.equal(built.fillPct, FILL_PCT);
  assert.ok(built.fillPct > 0);
  assert.equal(built.fillPct, FILL_RATE * 100);
  assert.equal(Number(built.fillPct.toFixed(1)), 56.1);
  assert.equal(built.bo, BO_PCT);
  assert.equal("fill" in built, false);

  const coreRates = [
    fillRatesChartRow("2026-09", FILL_RATE, BO_RATE, 38),
    fillRatesChartRow("2026-10", FILL_RATE, BO_RATE, 40),
  ];
  const merged = mergeOpsOverview(
    {
      partial: "core",
      kpis: { fillRate: FILL_RATE, backorderRate: BO_RATE, ordered: 1000, shipped: 561, boQty: 21 },
      rates: coreRates,
      invoices: [{ yearmonth: "2026-10", invoices: 40 }],
    },
    { partial: "slices", kpis: { avgOrderAge: null }, rates: [], invoices: [], orderAge: [] }
  );
  assert.equal(opsOverviewChartState({ filling: false, failed: true, rows: merged.rates }), "ready");
  assert.equal(merged.rates.length, 2);
  assert.equal(merged.rates[0].fillPct, FILL_PCT);
  assert.equal(merged.rates[1].fillPct, FILL_RATE * 100);
  assert.equal(Number(merged.rates[0].fillPct.toFixed(1)), 56.1);
  assert.equal("fill" in merged.rates[0], false);
  assert.equal("fill" in merged.rates[1], false);

  const chartRows = fillRatesChartRows(merged.rates);
  assert.equal(chartRows.length, 2);
  assert.equal(chartRows[0].fillPct, FILL_PCT);
  assert.equal(chartRows[1].fillPct, FILL_RATE * 100);
  assert.equal(Number(chartRows[0].fillPct.toFixed(1)), 56.1);
  assert.ok(chartRows.every(function (row) { return row.fillPct > 0; }));
  assert.equal("fill" in chartRows[0], false);

  const html = renderToStaticMarkup(
    createElement(
      LineChart,
      { width: 400, height: 200, data: chartRows },
      createElement(Line, { type: "monotone", dataKey: "fillPct", name: "Fill %", isAnimationActive: false, dot: false }),
      createElement(Line, { type: "monotone", dataKey: "bo", name: "Backorder %", isAnimationActive: false, dot: false })
    )
  );
  const curves = lineCurveDs(html);
  assert.ok(curves.length >= 1, "Fill % series path missing");
  assert.ok(curves[0].length > 1, "Fill % series path is empty");
  assert.equal(/NaN/.test(curves[0]), false);
});
