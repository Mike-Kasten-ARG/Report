import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import "./openArOverdue.test.ts";
import "./predictive/cash.test.ts";
import { BRIEF_CORE_MONEY_SQL, BRIEF_CORE_QUERY_CONTRACT } from "./executiveOverviewCore";
import {
  executiveOverviewLoadMode,
  ledgerAmount,
  ledgerWorkingCapital,
  pickBriefSlicePayload,
  shouldJoinInvoiceHForAr,
  slicesShouldLoadCore,
} from "./executiveOverviewMode";
import { NTE_READ_INDEX_SQL, nteInvoiceHHasTenantDateIndexSql } from "./nteReadIndexes";

test("executiveOverviewLoadMode reads core and slices flags", function () {
  assert.equal(executiveOverviewLoadMode(new URLSearchParams("skipNarrative=1")), "full");
  assert.equal(executiveOverviewLoadMode(new URLSearchParams("core=1")), "core");
  assert.equal(executiveOverviewLoadMode(new URLSearchParams("slices=1")), "slices");
  assert.equal(executiveOverviewLoadMode(new URLSearchParams("core=1&slices=1")), "core");
});

test("missing ledger amounts stay null instead of becoming zero", function () {
  assert.equal(ledgerAmount(null), null);
  assert.equal(ledgerAmount(""), null);
  assert.equal(ledgerAmount(0), 0);
  assert.equal(ledgerWorkingCapital(null, 1, 1), null);
  assert.equal(ledgerWorkingCapital(5, null, 1), null);
  assert.equal(ledgerWorkingCapital(5, 2, null), null);
  assert.equal(ledgerWorkingCapital(5, 2, 1), 6);
});

test("AR skips invoice_h join unless a salesman filter is set", function () {
  assert.equal(shouldJoinInvoiceHForAr(null), false);
  assert.equal(shouldJoinInvoiceHForAr(""), false);
  assert.equal(shouldJoinInvoiceHForAr("Lee"), true);
});

test("read indexes cover nte_invoice_h tenant + inv_date without SELECT *", function () {
  assert.equal(nteInvoiceHHasTenantDateIndexSql(), true);
  const joined = NTE_READ_INDEX_SQL.join("\n");
  assert.equal(joined.indexOf("nte_invoice_h_tenant_invoice_num_idx") >= 0, true);
  assert.equal(joined.indexOf("SELECT *") >= 0, false);
  assert.equal(joined.indexOf("((inv_date)::date)") >= 0, true);
});

test("full ledger query also sums this week and last week on billed invoices", function () {
  const src = readFileSync(fileURLToPath(new URL("./executiveOverview.ts", import.meta.url)), "utf8");
  assert.equal(src.indexOf("as this_week") >= 0, true);
  assert.equal(src.indexOf("as last_week_to_date") >= 0, true);
  assert.equal(src.indexOf("as last_week") >= 0, true);
  assert.equal(src.indexOf("thisWeekVsLastWeekPct") >= 0, true);
  assert.equal(src.indexOf("briefPctChange(thisWeek, lastWeekToDate)") >= 0, true);
  assert.equal(src.indexOf("briefPctChange(thisWeek, lastWeek)") < 0, true);
  assert.equal(src.indexOf("canScoreYtd") >= 0, true);
  assert.equal(src.indexOf("needCore") >= 0, true);
});

test("Morning Brief invoice queries cast text inv_date to date before comparing", function () {
  const src = readFileSync(fileURLToPath(new URL("./executiveOverview.ts", import.meta.url)), "utf8");
  assert.equal(src.indexOf("h.inv_date::date >=") >= 0, true);
  assert.equal(src.indexOf("h.inv_date::date <") >= 0, true);
  assert.equal(/\bh\.inv_date\s*>=/.test(src), false);
  assert.equal(/\bh\.inv_date\s*</.test(src), false);
});

test("slices mode does not reload core ledgers", function () {
  assert.equal(slicesShouldLoadCore("core"), true);
  assert.equal(slicesShouldLoadCore("full"), true);
  assert.equal(slicesShouldLoadCore("slices"), false);
});

test("slice payload omits core KPIs so merge cannot zero them", function () {
  const sliced = pickBriefSlicePayload({
    thisWeek: 0,
    lastWeek: 0,
    ytd: 0,
    ar: 0,
    mikeBrief: { headline: "wipe me" },
    fillRate: 0.95,
    exceptions: [{ id: "ops-fill" }],
    hrefs: { opsOverview: "/operations-dash/overview" },
  });
  assert.equal(sliced.partial, "slices");
  assert.equal("ytd" in sliced, false);
  assert.equal("ar" in sliced, false);
  assert.equal("thisWeek" in sliced, false);
  assert.equal("lastWeek" in sliced, false);
  assert.equal("mikeBrief" in sliced, false);
  assert.equal(sliced.fillRate, 0.95);
  assert.equal("gradeLetter" in sliced, false);
  assert.equal("gradeScore" in sliced, false);
});

test("slice payload keeps MoM pts windows so Brief Why can wire", function () {
  const sliced = pickBriefSlicePayload({
    lytd: 90,
    momDelta: -1.1,
    monthScore: 62.1,
    priorMonthScore: 63.2,
    fillRate: 0.95,
    exceptions: [],
  });
  assert.equal(sliced.momDelta, -1.1);
  assert.equal(sliced.monthScore, 62.1);
  assert.equal(sliced.priorMonthScore, 63.2);
  const src = readFileSync(fileURLToPath(new URL("./executiveOverview.ts", import.meta.url)), "utf8");
  assert.equal(src.indexOf("loadBriefMonthScoreWindows") >= 0, true);
  assert.equal(src.indexOf("monthScoreP") >= 0, true);
});

test("slice payload keeps LYTD GP so merge can score YTD vs last year", function () {
  const sliced = pickBriefSlicePayload({
    lytd: 90,
    lytdGp: 18,
    fillRate: 0.95,
    exceptions: [],
  });
  assert.equal(sliced.lytd, 90);
  assert.equal(sliced.lytdGp, 18);
});

test("core SQL contract stays slim: REPLACE money, no COUNT DISTINCT, no DDL", function () {
  assert.equal(BRIEF_CORE_QUERY_CONTRACT.usesRegexpReplace, false);
  assert.equal(BRIEF_CORE_QUERY_CONTRACT.usesCountDistinct, false);
  assert.equal(BRIEF_CORE_QUERY_CONTRACT.usesCreateIndex, false);
  assert.equal(BRIEF_CORE_QUERY_CONTRACT.scanCurrentYearOnly, true);
  assert.equal(BRIEF_CORE_QUERY_CONTRACT.weekScanMayStraddleYear, true);
  assert.equal(BRIEF_CORE_QUERY_CONTRACT.invDatePredicate, "h.inv_date::date");
  assert.equal(BRIEF_CORE_MONEY_SQL.indexOf("REPLACE(REPLACE(TRIM") >= 0, true);
});

test("Morning Brief page gates exceptions, overdue, and forecasts on readiness", function () {
  const src = readFileSync(fileURLToPath(new URL("../executive-overview/page.tsx", import.meta.url)), "utf8");
  assert.equal(src.indexOf("subtitlePending") >= 0, true);
  assert.equal(src.indexOf("unavailableExceptions") >= 0, true);
  assert.equal(src.indexOf("briefSectionReady") >= 0, true);
  assert.equal(src.indexOf("slicesFailed") >= 0, true);
});
