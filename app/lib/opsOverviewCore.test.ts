import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "node:test";
import { UiError } from "../components/UiStates";
import { OPS_CORE_QUERY_CONTRACT, OPS_QTY_SQL } from "./opsOverviewCore";
import { OPS_OVERVIEW_ERROR } from "./opsOverviewMode";

function readRepo(rel: string) {
  return fs.readFileSync(path.join(process.cwd(), rel), "utf8");
}

test("Fill & Rates core scans the KPI window from invoice headers, not a 3-year line seq-scan", function () {
  const src = readRepo("app/lib/opsOverviewCore.ts");
  assert.equal(src.indexOf("REGEXP_REPLACE("), -1);
  assert.equal(src.indexOf("COUNT(DISTINCT"), -1);
  assert.equal(src.indexOf("ensureNteReadIndexes"), -1);
  assert.equal(src.indexOf("CREATE INDEX"), -1);
  assert.equal(src.indexOf("FROM public.nte_so_h"), -1);
  assert.equal(src.indexOf("loadOpsCatalogs"), -1);
  assert.equal(src.indexOf("FROM public.nte_invoice_h h") >= 0, true);
  assert.equal(src.indexOf("INNER JOIN public.nte_invoice_d d") >= 0, true);
  assert.equal(src.indexOf("h.inv_date::date >=") >= 0, true);
  assert.equal(/\bh\.inv_date\s*>=/.test(src), false);
  assert.equal(src.indexOf("kpiStart") >= 0, true);
  assert.equal(src.indexOf("prevStart"), -1);
  assert.equal(src.indexOf("startDate"), -1);
  assert.equal(OPS_CORE_QUERY_CONTRACT.scanKpiWindowOnly, true);
  assert.equal(OPS_CORE_QUERY_CONTRACT.driveFromInvoiceHeader, true);
  assert.equal(OPS_CORE_QUERY_CONTRACT.usesRegexpReplace, false);
  assert.equal(OPS_CORE_QUERY_CONTRACT.invDatePredicate, "h.inv_date::date");
  assert.equal(OPS_QTY_SQL.indexOf("REPLACE(REPLACE(TRIM(") >= 0, true);
});

test("Fill & Rates core route stays a thin lambda on the slim loader", function () {
  const src = readRepo("app/api/ops/overview/core/route.ts");
  assert.equal(src.indexOf("loadOverviewCore") >= 0, true);
  assert.equal(src.indexOf("from \"../../../../lib/opsLib\""), -1);
  assert.equal(src.indexOf("loadOverviewSlices"), -1);
  assert.equal(src.indexOf("ensureNteReadIndexes"), -1);
  assert.equal(src.indexOf("maxDuration = 15") >= 0, true);
});

test("Fill & Rates core charts group the same KPI-window invoice book by month", function () {
  const src = readRepo("app/lib/opsOverviewCore.ts");
  assert.equal(src.indexOf("GROUP BY 1") >= 0, true);
  assert.equal(src.indexOf("TO_CHAR(h.inv_date::date, 'YYYY-MM')") >= 0, true);
  assert.equal(src.indexOf("rates: rates") >= 0, true);
  assert.equal(src.indexOf("invoices: invoiceSeries") >= 0, true);
  assert.equal(src.indexOf('dwh."LINE.ITEM.WHSE"') >= 0, true);
  assert.equal(src.indexOf("COUNT(DISTINCT"), -1);
});

test("Fill & Rates core and full 500s return a generic chart error, not e.message", function () {
  const overview = readRepo("app/api/ops/overview/route.ts");
  const core = readRepo("app/api/ops/overview/core/route.ts");
  const mode = readRepo("app/lib/opsOverviewMode.ts");
  assert.match(mode, /Couldn't load this chart\. Retry/);
  assert.match(mode, /export function opsOverviewErrorJson/);
  assert.match(overview, /opsOverviewErrorJson\(\)/);
  assert.match(core, /opsOverviewErrorJson\(\)/);
  assert.match(overview, /console\.error/);
  assert.match(core, /console\.error/);
  assert.equal(overview.indexOf("error: e.message"), -1);
  assert.equal(core.indexOf("error: e.message"), -1);
});

test("Fill & Rates slices drive from headers and do not REGEXP qty columns", function () {
  const src = readRepo("app/lib/opsOverviewSlices.ts");
  assert.equal(src.indexOf('NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP")'), -1);
  assert.equal(src.indexOf('NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP")') >= 0, true);
  assert.equal(src.indexOf("FROM public.nte_invoice_h h") >= 0, true);
  assert.equal(src.indexOf("h.inv_date::date >=") >= 0, true);
  assert.equal(src.indexOf("opsInvoiceScanStart") >= 0, true);
  assert.equal(src.indexOf('dwh."LINE.ITEM.WHSE"') >= 0, true);
  assert.equal(src.indexOf("soStartDate"), -1);
  assert.equal(/SELECT\s+\*\s+FROM/i.test(src), false);
});

test("Fill & Rates Fill % legend is remapped in light theme", function () {
  const charts = readRepo("app/components/OpsOverviewCharts.tsx");
  const css = readRepo("app/globals.css");
  assert.match(charts, /ops-fill-rates-chart/);
  assert.match(charts, /name="Fill %"/);
  assert.match(charts, /stroke="#60a5fa"/);
  assert.match(charts, /fill="none"/);
  assert.match(css, /html\[data-theme="light"\] \[stroke="#60a5fa"\]/);
  assert.match(css, /html\[data-theme="light"\] \[fill="#60a5fa"\]/);
  assert.match(css, /\.ops-fill-rates-chart \[stroke="#60a5fa"\]/);
  assert.match(css, /\.ops-fill-rates-chart \[stroke="#60a5fa"\][\s\S]*?fill:\s*none/);
  assert.match(css, /\.ops-fill-rates-chart \[stroke="#60a5fa"\][\s\S]*?--m-accent-2-hex/);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*#60a5fa/);
});

test("dark Fill & Rates Backorder is alert-critical, not accent blue", function () {
  const charts = readRepo("app/components/OpsOverviewCharts.tsx");
  const css = readRepo("app/globals.css");
  assert.match(charts, /stroke="#c2185b"/);
  assert.match(charts, /fillRatesLegendLabel/);
  assert.match(charts, /data-series=\{/);
  assert.match(css, /html\[data-theme="dark"\] \.ops-fill-rates-chart \[stroke="#c2185b"\]/);
  assert.match(css, /html\[data-theme="dark"\] \.ops-fill-rates-chart \[fill="#c2185b"\]/);
  assert.match(css, /html\[data-theme="dark"\] \.ops-fill-rates-chart \.recharts-legend-item-text \[data-series="bo"\]/);
  assert.match(charts, /dataKey="fillPct"/);
  assert.match(css, /html\[data-theme="dark"\] \.ops-fill-rates-chart \.recharts-legend-item-text \[data-series="fillPct"\]/);
  assert.doesNotMatch(css, /\[data-series="fill"\]/);
  const darkStroke = css.slice(css.indexOf('html[data-theme="dark"] .ops-fill-rates-chart [stroke="#c2185b"]'));
  const darkStrokeBlock = darkStroke.slice(0, darkStroke.indexOf("}") + 1);
  assert.match(darkStrokeBlock, /--alert-critical-hex/);
  assert.doesNotMatch(darkStrokeBlock, /--m-accent-hex/);
  assert.match(css, /html\[data-theme="light"\] \.ops-fill-rates-chart \.recharts-legend-item-text/);
  assert.doesNotMatch(css, /html\[data-theme="light"\] \.ops-fill-rates-chart \[stroke="#c2185b"\]/);
});

test("Fill & Rates page paints chrome via core then slices, not one blocking fetch", function () {
  const src = readRepo("app/operations-dash/overview/page.tsx");
  assert.equal(src.indexOf("useOpsOverviewLoad") >= 0, true);
  assert.equal(src.indexOf("next/dynamic") >= 0, true);
  assert.equal(src.indexOf('fetch("/api/ops/overview"'), -1);
});

test("Fill & Rates core error box has a Retry button that refetches core", function () {
  const page = readRepo("app/operations-dash/overview/page.tsx");
  const hook = readRepo("app/lib/useOpsOverviewLoad.ts");
  assert.match(page, /onRetry=\{retry\}/);
  assert.match(hook, /function retry\(/);
  assert.match(hook, /\[suffix, retryNonce\]/);
  assert.match(hook, /function retry\([\s\S]*skipCacheRef\.current = true/);
  const html = renderToStaticMarkup(
    createElement(UiError, {
      title: "Fill & Rates",
      error: OPS_OVERVIEW_ERROR,
      onRetry: function () {},
    })
  );
  assert.match(html, /<button type="button"/);
  assert.match(html, />Retry</);
  const noBtn = renderToStaticMarkup(
    createElement(UiError, { title: "Fill & Rates", error: OPS_OVERVIEW_ERROR })
  );
  assert.equal(noBtn.indexOf("<button"), -1);
});
