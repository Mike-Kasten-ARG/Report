import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  mergeOpsOverview,
  OPS_CORE_KPI_KEYS,
  OPS_FILTERS_DEFER_MS,
  OPS_OVERVIEW_ERROR,
  OPS_SLICES_START_DELAY_MS,
  opsOverviewErrorJson,
  opsOverviewLoadMode,
  progressiveOpsOverviewUrls,
} from "./opsOverviewMode";
import { briefFiltersDeferMs } from "./executiveOverviewMode";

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
      rates: [{ yearmonth: "2026-01", fill: 92, bo: 8 }],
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
  const hook = readFileSync(join(process.cwd(), "app/lib/useOpsOverviewLoad.ts"), "utf8");
  assert.match(hook, /setError\(OPS_OVERVIEW_ERROR\)/);
  assert.doesNotMatch(hook, /setError\(err && err\.message/);
  assert.doesNotMatch(hook, /setError\(d\.error\)/);
  assert.equal(hook.indexOf("err.message"), -1);
});
