/**
 * Combined = sum of singles harness tests.
 * Pure merge math always runs in `npm test`.
 * Live preview calls skip unless E2E_LIVE=1 and the live guard is satisfied.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { hasLiveE2eEnv, liveE2eSkipReason } from "../e2e/env";
import { SUM_ENDPOINTS } from "../e2e/api/endpoints";
import { runLiveSumPasses } from "../e2e/api/live";
import { assertCombinedEqualsSum, expectedForRule, type EndpointContract } from "../e2e/api/sum";
import { screenSlug, uniqueSlugs } from "../e2e/combined/screens";
import { B14_SCREENS } from "../e2e/combined/screens/b14";
import { screenshotBasename } from "../e2e/combined/screenshot";

test("default npm test roots do not include e2e/", function () {
  const src = readFileSync(join(process.cwd(), "scripts/run-tests.mjs"), "utf8");
  assert.match(src, /ROOTS = \["app", "lib", "scripts"\]/);
  assert.doesNotMatch(src, /["']e2e["']/);
});

test("ratios are recomputed from summed parts, never averaged", function () {
  const cpg = { totalRevenue: 100, invoiceCount: 4, avgInvoiceValue: 25 };
  const bf = { totalRevenue: 50, invoiceCount: 1, avgInvoiceValue: 50 };
  const combined = { totalRevenue: 150, invoiceCount: 5, avgInvoiceValue: 30 };
  const contract: EndpointContract = {
    path: "/api/kpis",
    fields: [
      { path: "totalRevenue", op: "sum" },
      { path: "invoiceCount", op: "sum" },
      { path: "avgInvoiceValue", op: "ratio", num: "totalRevenue", den: "invoiceCount" },
    ],
  };
  const ok = assertCombinedEqualsSum(combined, [cpg, bf], contract);
  assert.equal(ok.ok, true);

  const averaged = { totalRevenue: 150, invoiceCount: 5, avgInvoiceValue: 37.5 };
  const bad = assertCombinedEqualsSum(averaged, [cpg, bf], contract);
  assert.equal(bad.ok, false);
  assert.equal(bad.mismatches[0].path, "avgInvoiceValue");
  assert.equal(expectedForRule(averaged, [cpg, bf], contract.fields[2]), 30);
});

test("abs is applied after summing signed parts", function () {
  const cpg = { value: 10 };
  const bf = { value: -3 };
  const combinedCorrect = { value: 7 };
  const combinedWrongAbsFirst = { value: 13 };
  const contract: EndpointContract = {
    path: "/api/example",
    fields: [{ path: "value", op: "abs-sum" }],
  };
  assert.equal(assertCombinedEqualsSum(combinedCorrect, [cpg, bf], contract).ok, true);
  const wrong = assertCombinedEqualsSum(combinedWrongAbsFirst, [cpg, bf], contract);
  assert.equal(wrong.ok, false);
  assert.equal(wrong.mismatches[0].expected, 7);
});

test("percent ratios use summed numerator and denominator", function () {
  const cpg = { kpis: { overdueAmt: 20, balance: 100, overduePct: 20 } };
  const bf = { kpis: { overdueAmt: 10, balance: 50, overduePct: 20 } };
  const combined = { kpis: { overdueAmt: 30, balance: 150, overduePct: 20 } };
  const averagedWrong = { kpis: { overdueAmt: 30, balance: 150, overduePct: 25 } };
  const contract: EndpointContract = {
    path: "/api/ar/open",
    fields: [
      { path: "kpis.overdueAmt", op: "sum" },
      { path: "kpis.balance", op: "sum" },
      { path: "kpis.overduePct", op: "ratio", num: "kpis.overdueAmt", den: "kpis.balance", scale: 100 },
    ],
  };
  assert.equal(assertCombinedEqualsSum(combined, [cpg, bf], contract).ok, true);
  assert.equal(assertCombinedEqualsSum(averagedWrong, [cpg, bf], contract).ok, false);
});

test("array series sum by group key", function () {
  const cpg = {
    monthlyRevenue: [
      { month: "2026-01", revenue: 10, invoices: 2 },
      { month: "2026-02", revenue: 4, invoices: 1 },
    ],
  };
  const bf = {
    monthlyRevenue: [{ month: "2026-01", revenue: 5, invoices: 1 }],
  };
  const combined = {
    monthlyRevenue: [
      { month: "2026-01", revenue: 15, invoices: 3 },
      { month: "2026-02", revenue: 4, invoices: 1 },
    ],
  };
  const contract: EndpointContract = {
    path: "/api/kpis",
    fields: [],
    arrays: [{ path: "monthlyRevenue", groupBy: "month", additive: ["revenue", "invoices"] }],
  };
  assert.equal(assertCombinedEqualsSum(combined, [cpg, bf], contract).ok, true);
});

test("B14 screen catalog has unique slugs and includes combined + pick-one seeds", function () {
  const slugs = uniqueSlugs(B14_SCREENS);
  assert.equal(slugs.length, B14_SCREENS.length);
  const paths = B14_SCREENS.map(function (s) {
    return s.path;
  });
  assert.ok(paths.indexOf("/invoice-dash/overview") >= 0);
  assert.ok(paths.indexOf("/ar-ap-dash/open") >= 0);
  assert.ok(paths.indexOf("/inventory-dash/value") >= 0);
  assert.equal(screenSlug("/invoice-dash/overview"), "invoice-dash-overview");
  assert.equal(screenSlug("/"), "home");
});

test("screenshot names match cc-<batch>-<env>-<user>-<view>-<slug>-<viewport>", function () {
  const name = screenshotBasename({
    batch: "B14",
    env: "prev",
    user: "mt_cpg_bf",
    view: "combined",
    slug: "inventory-dash-value",
    viewport: 1440,
  });
  assert.equal(name, "cc-B14-prev-mt_cpg_bf-combined-inventory-dash-value-1440");
});

test("sum endpoint seed covers converted KPI/AR/AP reads", function () {
  const paths = SUM_ENDPOINTS.map(function (e) {
    return e.path;
  });
  assert.ok(paths.indexOf("/api/kpis") >= 0);
  assert.ok(paths.indexOf("/api/ar/open") >= 0);
  assert.ok(paths.indexOf("/api/ar/paid") >= 0);
});

test("live combined=sum-of-singles", { skip: !hasLiveE2eEnv() }, async function () {
  const ran = await runLiveSumPasses();
  if (ran.skipped) return;
  const failed = [];
  for (let p = 0; p < ran.passes.length; p++) {
    const pass = ran.passes[p];
    if (pass.skipped) continue;
    for (let i = 0; i < pass.results.length; i++) {
      if (!pass.results[i].ok) failed.push(pass.user + " " + pass.results[i].detail);
    }
  }
  assert.equal(failed.length, 0, failed.join("\n"));
});

test("live skip reason is non-empty when env is absent", function () {
  if (hasLiveE2eEnv()) return;
  assert.ok(liveE2eSkipReason());
});

test("run-e2e wrapper skips without launching Playwright when env is absent", function () {
  const src = readFileSync(join(process.cwd(), "scripts/run-e2e.mjs"), "utf8");
  assert.match(src, /E2E_BASE_URL/);
  assert.match(src, /E2E_LIVE/);
  assert.match(src, /process\.exit\(0\)/);
  const pkg = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8"));
  assert.equal(pkg.scripts["test:e2e"], "node scripts/run-e2e.mjs");
  assert.equal(pkg.scripts["test:combined-sum"], "node scripts/run-combined-sum.mjs");
  assert.equal(pkg.scripts.test, "node scripts/run-tests.mjs");
  const pin = readFileSync(join(process.cwd(), "scripts/run-tests.mjs"), "utf8");
  assert.match(pin, /export const TSX_PIN = "tsx@4.19.2"/);
  assert.match(pin, /process\.execPath/);
  assert.match(pin, /tsxCli\(\)/);
  assert.doesNotMatch(pin, /spawnSync\(\s*["']npx["']/);
  assert.match(pin, /America\/New_York/);
  const sum = readFileSync(join(process.cwd(), "scripts/run-combined-sum.mjs"), "utf8");
  assert.match(sum, /TSX_PIN/);
  assert.doesNotMatch(sum, /tsx@/);
});

test("plain npm test live case is gated on E2E_LIVE=1", function () {
  const src = readFileSync(join(process.cwd(), "scripts/combined-sum-contract.test.ts"), "utf8");
  assert.match(src, /skip: !hasLiveE2eEnv\(\)/);
  if (hasLiveE2eEnv()) return;
  assert.match(liveE2eSkipReason(), /E2E_LIVE|E2E_BASE_URL|E2E_SKIP|not set/);
});
