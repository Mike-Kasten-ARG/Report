import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  DASH_SLICES_ERROR,
  dashRetryScope,
  dashSliceErrorMessage,
  dashSliceSectionState,
} from "./dashSliceLoad";
import { inventoryOverviewRatioKpiCards } from "./inventoryOverviewRatioCards";

function readRepo(rel: string) {
  return fs.readFileSync(path.join(process.cwd(), rel), "utf8");
}

test("dashSliceSectionState treats a failed empty slice as error, not empty", function () {
  assert.equal(dashSliceSectionState({ filling: true, rows: [] }), "loading");
  assert.equal(dashSliceSectionState({ filling: false, failed: true, rows: [] }), "error");
  assert.equal(dashSliceSectionState({ filling: false, failed: false, rows: [] }), "empty");
  assert.equal(dashSliceSectionState({ filling: false, failed: true, rows: [{ n: 1 }] }), "ready");
});

test("slice retry stays on slices when core data is already painted", function () {
  assert.equal(dashRetryScope({ hasData: true, slicesFailed: true }), "slices");
  assert.equal(dashRetryScope({ hasData: false, slicesFailed: true }), "all");
  assert.equal(dashRetryScope({ hasData: true, slicesFailed: false }), "all");
  assert.equal(dashRetryScope({ hasData: false, slicesFailed: false }), "all");
});

test("dashSliceErrorMessage is generic and ignores AbortError", function () {
  assert.equal(DASH_SLICES_ERROR, "Couldn't load this section.");
  assert.equal(dashSliceErrorMessage({ error: "statement timeout" }), DASH_SLICES_ERROR);
  assert.equal(dashSliceErrorMessage(null, { name: "AbortError", message: "aborted" }), null);
  assert.equal(dashSliceErrorMessage(null, { message: "Unexpected token <" }), DASH_SLICES_ERROR);
  assert.equal(dashSliceErrorMessage({}, null, 504), DASH_SLICES_ERROR);
  assert.equal(dashSliceErrorMessage({ cover: [] }, null, 200), null);
  assert.equal(dashSliceErrorMessage({ error: "timeout" }, null, 500), DASH_SLICES_ERROR);
});

test("DashSliceRetry and every slice caller share DASH_SLICES_ERROR", function () {
  const retry = readRepo("app/components/DashSliceRetry.tsx");
  const kpi = readRepo("app/components/KPICard.tsx");
  const opsRetry = readRepo("app/components/OpsOverviewSliceRetry.tsx");
  const core = readRepo("app/lib/useCoreThenSlices.ts");
  const opsMode = readRepo("app/lib/opsOverviewMode.ts");
  const opsLoad = readRepo("app/lib/useOpsOverviewLoad.ts");
  assert.match(retry, /DASH_SLICES_ERROR/);
  assert.match(kpi, /DASH_SLICES_ERROR/);
  assert.match(opsRetry, /DashSliceRetry/);
  assert.doesNotMatch(opsRetry, /CardError/);
  assert.match(opsMode, /OPS_SLICES_ERROR = DASH_SLICES_ERROR/);
  assert.match(core, /DASH_SLICES_ERROR/);
  assert.doesNotMatch(core, /customerError \|\| DASH_SLICES_ERROR/);
  assert.match(opsLoad, /OPS_SLICES_ERROR/);
});

test("mutation check: reintroducing the swallow fails the slice-error assertion", function () {
  const src = readRepo("app/lib/useCoreThenSlices.ts");
  const catchIdx = src.lastIndexOf(".catch(function (err)");
  assert.ok(catchIdx >= 0, "slice catch exists");
  const catchBlock = src.slice(catchIdx, catchIdx + 280);
  assert.match(catchBlock, /failSlices/);
  assert.doesNotMatch(
    catchBlock,
    /if \(err && err\.name === "AbortError"\) return;\s*setFilling\(false\);\s*\}\);/
  );

  const core = { partial: "core", kpis: { totalValue: 4120000, gmroi: null, turns: null } };
  const swallowed = inventoryOverviewRatioKpiCards(core, { slicesFailed: false });
  let swallowWouldPass = true;
  try {
    assert.equal(swallowed[0].valuePending, false);
    assert.equal(swallowed[0].failed, true);
  } catch {
    swallowWouldPass = false;
  }
  assert.equal(swallowWouldPass, false, "the old swallow must fail: GMROI stays pending");

  const live = inventoryOverviewRatioKpiCards(core, { slicesFailed: true });
  assert.equal(live[0].valuePending, false);
  assert.equal(live[0].failed, true);
});

test("overview loaders report slice failures instead of swallowing them", function () {
  const core = readRepo("app/lib/useCoreThenSlices.ts");
  const ops = readRepo("app/lib/useOpsOverviewLoad.ts");
  assert.match(core, /function failSlices/);
  assert.match(core, /setSlicesFailed\(true\)/);
  assert.match(core, /dashSliceErrorMessage/);
  assert.match(ops, /function failSlices/);
  assert.match(ops, /dashRetryScope/);
  const retryStart = core.indexOf("function retry(");
  const retry = core.slice(retryStart, core.indexOf("return {", retryStart));
  assert.match(retry, /scope === "slices"/);
  assert.match(retry, /slicesOnlyRef\.current = true/);
  const slicesRetry = retry.slice(retry.indexOf('scope === "slices"'), retry.indexOf("} else {"));
  assert.equal(slicesRetry.indexOf("setData(null)"), -1);
  const opsRetryStart = ops.indexOf("function retry(");
  const opsRetry = ops.slice(opsRetryStart, ops.indexOf("return {", opsRetryStart));
  const opsSlicesRetry = opsRetry.slice(opsRetry.indexOf('scope === "slices"'), opsRetry.indexOf("} else {"));
  assert.equal(opsSlicesRetry.indexOf("setData(null)"), -1);
});
