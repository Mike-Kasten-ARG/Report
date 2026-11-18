import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { BRIEF_CORE_MONEY_SQL, BRIEF_CORE_QUERY_CONTRACT } from "./executiveOverviewCore";

function readRepo(rel: string) {
  return fs.readFileSync(path.join(process.cwd(), rel), "utf8");
}

test("isolated core module does not import heavy Brief slices", function () {
  const src = readRepo("app/lib/executiveOverviewCore.ts");
  assert.equal(src.indexOf("inventoryLib"), -1);
  assert.equal(src.indexOf("purchasingLib"), -1);
  assert.equal(src.indexOf("predictive"), -1);
  assert.equal(src.indexOf("polish360Headline"), -1);
  assert.equal(src.indexOf("COUNT(DISTINCT CASE WHEN") >= 0, true);
  assert.equal(src.indexOf("COUNT(DISTINCT h."), -1);
  assert.equal(src.indexOf("REGEXP_REPLACE("), -1);
  assert.equal(src.indexOf("ensureNteReadIndexes"), -1);
  assert.equal(src.indexOf("CREATE INDEX"), -1);
  assert.equal(src.indexOf("h.inv_date::date >=") >= 0, true);
  assert.equal(/\bh\.inv_date\s*>=/.test(src), false);
  assert.equal(src.indexOf("lytdStart") >= 0, true);
  assert.equal(src.indexOf("as lytd_gp") >= 0, true);
  assert.equal(src.indexOf("thisWeekStart") >= 0, true);
  assert.equal(src.indexOf("lastWeekStart") >= 0, true);
  assert.equal(src.indexOf("as this_week") >= 0, true);
  assert.equal(src.indexOf("as last_week_to_date") >= 0, true);
  assert.equal(src.indexOf("as last_week") >= 0, true);
  assert.equal(src.indexOf("lastWeekToDateStart") >= 0, true);
  assert.equal(src.indexOf("briefPctChange(thisWeek, lastWeekToDate)") >= 0, true);
  assert.equal(src.indexOf("briefSalesScanStart") >= 0, true);
  assert.equal(src.indexOf("briefCardDrill"), -1);
  assert.equal(src.indexOf("mikes360/href"), -1);
  assert.equal(BRIEF_CORE_QUERY_CONTRACT.scanCurrentYearOnly, true);
  assert.equal(BRIEF_CORE_QUERY_CONTRACT.weekScanMayStraddleYear, true);
  assert.equal(BRIEF_CORE_QUERY_CONTRACT.invDatePredicate, "h.inv_date::date");
});

test("core route stays a thin lambda on the slim loader", function () {
  const src = readRepo("app/api/executive-overview/core/route.ts");
  assert.equal(src.indexOf("loadExecutiveOverviewCore") >= 0, true);
  assert.equal(src.indexOf("ensureNteReadIndexes"), -1);
  assert.equal(/\bloadExecutiveOverview\b/.test(src), false);
  assert.equal(src.indexOf("inventoryLib"), -1);
  assert.equal(src.indexOf("purchasingLib"), -1);
});

test("heavy Brief GET no longer runs CREATE INDEX on the request path", function () {
  const src = readRepo("app/api/executive-overview/route.ts");
  assert.equal(src.indexOf("ensureNteReadIndexes"), -1);
  assert.equal(src.indexOf("CREATE INDEX"), -1);
});

test("core first paint no longer hardcodes arOverdue 0", function () {
  const src = readRepo("app/lib/executiveOverviewCore.ts");
  assert.equal(src.indexOf("loadOpenArPosition") >= 0, true);
  assert.equal(src.indexOf("arOverdue: 0"), -1);
  assert.equal(src.indexOf("lytd: 0"), -1);
  assert.equal(src.indexOf("exceptionsReady: false") >= 0, true);
});

test("Morning Brief sales row includes this week and last week cards", function () {
  const src = readRepo("app/executive-overview/page.tsx");
  assert.equal(src.indexOf("This Week's Sales") >= 0, true);
  assert.equal(src.indexOf("Last Full Week") >= 0, true);
  assert.equal(src.indexOf("Last Week's Sales") >= 0, false);
  assert.equal(src.indexOf('trendText(thisWeekVsLastWeekPct, "LWTD")') >= 0, true);
  assert.equal(src.indexOf("data?.thisWeek") >= 0, true);
  assert.equal(src.indexOf("data?.lastWeek") >= 0, true);
  assert.equal(src.indexOf("data?.lastWeekToDate") >= 0, true);
  assert.equal(src.indexOf("briefCardDrill") >= 0, true);
  assert.equal(src.indexOf("BriefKpiDrill") >= 0, true);
  assert.equal(src.indexOf("filterBriefExceptions") >= 0, true);
  assert.equal(src.indexOf("briefYtdVsLytdPct") >= 0, true);
  assert.equal(src.indexOf("/api/mikes-360") >= 0, false);
});
