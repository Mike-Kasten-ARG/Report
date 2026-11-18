import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "node:test";
import OpsOverviewSliceRetry from "../components/OpsOverviewSliceRetry";
import { DASH_SLICES_ERROR } from "./dashSliceLoad";
import {
  mergeOpsOverview,
  OPS_CORE_KPI_KEYS,
  OPS_FILTERS_DEFER_MS,
  OPS_OVERVIEW_ERROR,
  OPS_SLICES_ERROR,
  OPS_SLICES_START_DELAY_MS,
  opsOverviewChartState,
  opsOverviewErrorJson,
  opsOverviewLoadMode,
  opsOverviewSliceErrorMessage,
  opsOverviewSlicesErrorJson,
  progressiveOpsOverviewUrls,
} from "./opsOverviewMode";
import { briefFiltersDeferMs } from "./executiveOverviewMode";

function readRepo(rel: string) {
  return fs.readFileSync(path.join(process.cwd(), rel), "utf8");
}

test("opsOverviewLoadMode reads core and slices flags", function () {
  assert.equal(opsOverviewLoadMode(new URLSearchParams("")), "full");
  assert.equal(opsOverviewLoadMode(new URLSearchParams("core=1")), "core");
  assert.equal(opsOverviewLoadMode(new URLSearchParams("slices=1")), "slices");
});

test("progressiveOpsOverviewUrls hits the isolated core lambda then slices", function () {
  assert.deepEqual(progressiveOpsOverviewUrls(""), {
    core: "/api/ops/overview/core",
    slices: "/api/ops/overview?slices=1",
  });
  assert.deepEqual(progressiveOpsOverviewUrls("?year=2026"), {
    core: "/api/ops/overview/core?year=2026",
    slices: "/api/ops/overview?year=2026&slices=1",
  });
});

test("mergeOpsOverview keeps core MTD fill/BO when slices overlay charts", function () {
  const merged = mergeOpsOverview(
    { partial: "core", kpiLabel: "MTD", kpis: { fillRate: 0.92, backorderRate: 0.08, ordered: 100, shipped: 92, boQty: 8 } },
    {
      partial: "slices",
      kpis: { avgOrderAge: 11.4, prevFill: 0.9, prevBo: 0.1, fillRate: 0.5 },
      rates: [{ yearmonth: "2026-01", fillPct: 92, bo: 8 }],
      catalogs: { warehouses: ["1"], writers: ["Ann"], yearMonths: ["2026-01"] },
    }
  );
  assert.equal(merged.partial, "full");
  assert.equal(merged.kpis.fillRate, 0.92);
  assert.equal(merged.kpis.backorderRate, 0.08);
  assert.equal(merged.kpis.ordered, 100);
  assert.equal(merged.kpis.avgOrderAge, 11.4);
  assert.equal(merged.rates.length, 1);
  assert.equal(merged.catalogs.warehouses[0], "1");
  assert.equal(typeof merged.kpis.fillTrend, "string");
});

test("mergeOpsOverview still combines when slices arrive first", function () {
  const slicesFirst = mergeOpsOverview(null, { partial: "slices", kpis: { avgOrderAge: 9, prevFill: 0.88 }, rates: [] });
  const merged = mergeOpsOverview(slicesFirst, {
    partial: "core",
    kpis: { fillRate: 0.94, backorderRate: 0.06, ordered: 50, shipped: 47, boQty: 3 },
  });
  assert.equal(merged.kpis.fillRate, 0.94);
  assert.equal(merged.kpis.avgOrderAge, 9);
  assert.equal(merged.partial, "full");
});

test("core KPI keys are the MTD qty fields, not charts or age", function () {
  assert.equal(OPS_CORE_KPI_KEYS.indexOf("fillRate") >= 0, true);
  assert.equal(OPS_CORE_KPI_KEYS.indexOf("avgOrderAge"), -1);
  assert.equal(OPS_SLICES_START_DELAY_MS > 0, true);
});

test("sidebar filters defer on Fill & Rates so they do not contend with core SQL", function () {
  assert.equal(briefFiltersDeferMs("/operations-dash/overview"), OPS_FILTERS_DEFER_MS);
  assert.equal(briefFiltersDeferMs("/operations-dash/backorders"), 0);
});

test("overview 500 JSON is the generic chart copy, never a raw exception", function () {
  assert.equal(OPS_OVERVIEW_ERROR, "Couldn't load this chart. Retry");
  assert.deepEqual(opsOverviewErrorJson(), { error: OPS_OVERVIEW_ERROR });
  assert.equal(OPS_OVERVIEW_ERROR.indexOf("does not exist"), -1);
});

test("client fail() and leaked server bodies use the generic overview copy", function () {
  const hook = readRepo("app/lib/useOpsOverviewLoad.ts");
  assert.match(hook, /setError\(OPS_OVERVIEW_ERROR\)/);
  assert.doesNotMatch(hook, /setError\(err && err\.message/);
  assert.doesNotMatch(hook, /setError\(d\.error\)/);
  assert.equal(hook.indexOf("err.message"), -1);
});

test("mergeOpsOverview keeps core chart series when slices return empty arrays", function () {
  const merged = mergeOpsOverview(
    {
      partial: "core",
      kpis: { fillRate: 0.632, backorderRate: 0.026, ordered: 100, shipped: 63, boQty: 3 },
      rates: [{ yearmonth: "2026-10", fillPct: 63.2, bo: 2.6 }],
      invoices: [{ yearmonth: "2026-10", invoices: 40 }],
    },
    { partial: "slices", kpis: { avgOrderAge: null }, rates: [], invoices: [], orderAge: [] }
  );
  assert.equal(merged.partial, "full");
  assert.equal(merged.kpis.fillRate, 0.632);
  assert.equal(merged.rates.length, 1);
  assert.equal(merged.rates[0].fillPct, 63.2);
  assert.equal("fill" in merged.rates[0], false);
  assert.equal(merged.invoices.length, 1);
  assert.equal(merged.invoices[0].invoices, 40);
});

test("a failed or timed-out slice is an error, not a No-invoice-lines empty state", function () {
  assert.equal(opsOverviewChartState({ filling: true, rows: [] }), "loading");
  assert.equal(opsOverviewChartState({ filling: false, failed: true, rows: [] }), "error");
  assert.equal(opsOverviewChartState({ filling: false, failed: false, rows: [] }), "empty");
  assert.equal(
    opsOverviewChartState({
      filling: false,
      failed: true,
      rows: [{ yearmonth: "2026-10", fillPct: 63.2, bo: 2.6 }],
    }),
    "ready"
  );
  assert.equal(opsOverviewSliceErrorMessage({ error: "statement timeout" }), OPS_SLICES_ERROR);
  assert.equal(opsOverviewSliceErrorMessage(null, { name: "AbortError", message: "aborted" }), null);
  assert.equal(opsOverviewSliceErrorMessage(null, { message: "Unexpected token <" }), OPS_SLICES_ERROR);
  assert.equal(opsOverviewSliceErrorMessage({}, null, 504), OPS_SLICES_ERROR);
  assert.equal(opsOverviewSliceErrorMessage({ rates: [] }, null, 200), null);
});

test("Fill & Rates loader surfaces slice failure and offers retry", function () {
  const src = readRepo("app/lib/useOpsOverviewLoad.ts");
  assert.equal(src.indexOf("failSlices") >= 0, true);
  assert.equal(src.indexOf("slicesFailed") >= 0, true);
  assert.equal(src.indexOf("retryNonce") >= 0, true);
  assert.equal(src.indexOf("opsOverviewSliceErrorMessage") >= 0, true);
  assert.equal(src.indexOf("opsOverviewSliceErrorMessage(null, err)") >= 0, true);
  const page = readRepo("app/operations-dash/overview/page.tsx");
  assert.equal(page.indexOf("slicesFailed") >= 0, true);
  assert.equal(page.indexOf("onRetry={retry}") >= 0, true);
  const charts = readRepo("app/components/OpsOverviewCharts.tsx");
  assert.equal(charts.indexOf("opsOverviewChartState") >= 0, true);
  assert.equal(charts.indexOf("ratesState === \"error\"") >= 0, true);
});

test("slice retry chrome shows Retry and never a false empty label", function () {
  const src = readRepo("app/components/OpsOverviewSliceRetry.tsx");
  assert.match(src, /Retry/);
  assert.match(src, /DashSliceRetry/);
  assert.match(src, /onRetry/);
  assert.equal(src.indexOf("No invoice lines"), -1);
  assert.equal(src.indexOf("No open orders"), -1);
  assert.equal(src.indexOf("No invoices"), -1);
  const charts = readRepo("app/components/OpsOverviewCharts.tsx");
  assert.match(charts, /ratesState === "error"/);
  assert.match(charts, /ageState === "error"/);
  assert.match(charts, /invoicesState === "error"/);
  assert.equal(charts.indexOf("No invoice lines for this filter.") >= 0, true);
  assert.match(charts, /ratesState === "empty"/);
});

test("ops overview slices 500 JSON is generic and never the raw exception", function () {
  const raw = 'relation "public.nte_invoice_d" does not exist';
  assert.deepEqual(opsOverviewSlicesErrorJson(), { error: OPS_SLICES_ERROR });
  assert.equal(OPS_SLICES_ERROR, DASH_SLICES_ERROR);
  assert.equal(DASH_SLICES_ERROR, "Couldn't load this section.");
  assert.equal(JSON.stringify(opsOverviewSlicesErrorJson()).indexOf(raw), -1);
  assert.equal(opsOverviewSliceErrorMessage({ error: raw }), OPS_SLICES_ERROR);
  assert.equal(opsOverviewSliceErrorMessage({ error: raw }).indexOf("nte_invoice_d"), -1);
  const src = readRepo("app/api/ops/overview/route.ts");
  const slicesStart = src.indexOf('if (mode === "slices")');
  const afterSlices = src.indexOf("return demoJson(await loadOverview(q))", slicesStart);
  assert.equal(slicesStart >= 0, true);
  assert.equal(afterSlices > slicesStart, true);
  const slicesBlock = src.slice(slicesStart, afterSlices);
  assert.equal(slicesBlock.indexOf("e.message"), -1);
  assert.equal(slicesBlock.indexOf("err.message"), -1);
  assert.equal(slicesBlock.indexOf("opsOverviewSlicesErrorJson") >= 0, true);
  assert.equal(slicesBlock.indexOf("console.error") >= 0, true);
});

test("raw database error text is never rendered on the slice retry chrome", function () {
  (globalThis as any).React = React;
  const raw = 'relation "public.nte_invoice_d" does not exist';
  const origError = console.error;
  console.error = function () {};
  let html = "";
  try {
    html = renderToStaticMarkup(
      createElement(OpsOverviewSliceRetry, {
        error: raw,
        onRetry: function () {},
        kicker: "Fill and backorder rates",
      })
    );
  } finally {
    console.error = origError;
  }
  assert.equal(html.indexOf(raw), -1);
  assert.equal(html.indexOf("nte_invoice_d"), -1);
  assert.equal(html.indexOf("does not exist"), -1);
  assert.match(html, /Couldn(?:'|&#x27;|&apos;)t load this section/);
  assert.doesNotMatch(html, /This card could not load/);
  assert.doesNotMatch(html, /Couldn(?:'|&#x27;|&apos;)t load this chart/);
  assert.match(html, />Retry</);
});
