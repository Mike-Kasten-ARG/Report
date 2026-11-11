import assert from "node:assert/strict";
import { test } from "node:test";
import "./briefReadiness.test.ts";
import {
  BRIEF_CORE_KPI_KEYS,
  BRIEF_SLICES_START_DELAY_MS,
  mergeBrief,
  progressiveBriefUrls,
  withSkipNarrative,
} from "./useBriefLoad";
import { BRIEF_FILTERS_DEFER_MS, briefFiltersDeferMs } from "./executiveOverviewMode";
import { isBriefCacheable, sanitizePartialBrief } from "./briefReadiness";

test("withSkipNarrative adds the flag to an empty query", function () {
  assert.equal(withSkipNarrative(""), "?skipNarrative=1");
});

test("withSkipNarrative appends to an existing query", function () {
  assert.equal(withSkipNarrative("?salesman=Lee"), "?salesman=Lee&skipNarrative=1");
});

test("withSkipNarrative does not duplicate the flag", function () {
  assert.equal(withSkipNarrative("?skipNarrative=1"), "?skipNarrative=1");
});

test("progressiveBriefUrls hits the isolated core lambda then slices", function () {
  assert.deepEqual(progressiveBriefUrls(""), {
    core: "/api/executive-overview/core?skipNarrative=1",
    slices: "/api/executive-overview?skipNarrative=1&slices=1",
  });
  assert.deepEqual(progressiveBriefUrls("?year=2026"), {
    core: "/api/executive-overview/core?year=2026&skipNarrative=1",
    slices: "/api/executive-overview?year=2026&skipNarrative=1&slices=1",
  });
});

test("mergeBrief overlays slices onto core without dropping KPIs", function () {
  const merged = mergeBrief(
    { ytd: 100, partial: "core", exceptions: [{ id: "ytd" }] },
    { partial: "slices", ytd: 0, fillRate: 0.95, exceptions: [{ id: "ytd" }, { id: "ops-fill" }], predictionGroups: [{ type: "stockout" }] }
  );
  assert.equal(merged.ytd, 100);
  assert.equal(merged.fillRate, 0.95);
  assert.equal(merged.partial, "full");
  assert.equal(merged.exceptions.length, 2);
  assert.equal(merged.predictionGroups.length, 1);
});

test("mergeBrief keeps core KPIs when slices arrives first", function () {
  const slicesFirst = mergeBrief(null, { partial: "slices", ytd: 0, fillRate: 0.9, mikeSays: "C+ book" });
  const merged = mergeBrief(slicesFirst, { partial: "core", ytd: 250000, mikeSays: "ok" });
  assert.equal(merged.ytd, 250000);
  assert.equal(merged.fillRate, 0.9);
  assert.equal(merged.mikeSays, "C+ book");
  assert.equal(merged.partial, "full");
});

test("core KPI keys include the first-paint money fields", function () {
  assert.equal(BRIEF_CORE_KPI_KEYS.indexOf("ytd") >= 0, true);
  assert.equal(BRIEF_CORE_KPI_KEYS.indexOf("ar") >= 0, true);
  assert.equal(BRIEF_CORE_KPI_KEYS.indexOf("mikeBrief") >= 0, true);
  assert.equal(BRIEF_CORE_KPI_KEYS.indexOf("thisWeek") >= 0, true);
  assert.equal(BRIEF_CORE_KPI_KEYS.indexOf("lastWeek") >= 0, true);
  assert.equal(BRIEF_CORE_KPI_KEYS.indexOf("lastWeekToDate") >= 0, true);
  assert.equal(BRIEF_CORE_KPI_KEYS.indexOf("lmtd") >= 0, false);
  assert.equal(BRIEF_CORE_KPI_KEYS.indexOf("lytd") >= 0, false);
});

test("mergeBrief prefers slices exceptions when ids collide so a core placeholder cannot stick", function () {
  const merged = mergeBrief(
    {
      partial: "core",
      ytd: 100,
      exceptions: [{ id: "sales-grade", metric: "— · 0.0/100 vs last year" }],
    },
    { partial: "slices", exceptions: [{ id: "sales-grade", metric: "B · 77.0/100 vs last year" }, { id: "ops-fill" }] }
  );
  // lytd is absent so the YoY rewrite is skipped; slices still replace core leftovers.
  const grade = (merged.exceptions || []).find(function (row: { id?: string }) {
    return row.id === "sales-grade";
  });
  assert.ok(grade);
  assert.equal(grade.metric, "B · 77.0/100 vs last year");
});

test("mergeBrief drops a core leftover sales-grade when slices has no sales-grade card", function () {
  const merged = mergeBrief(
    {
      partial: "core",
      ytd: 23_060_000,
      gradeLetter: "—",
      gradeScore: null,
      exceptions: [{ id: "sales-grade", metric: "— · 0.0/100 vs last year" }],
      mikeSays: "Strained. Sales grade — (0.0/100)",
      health: "Strained",
    },
    {
      partial: "slices",
      exceptions: [{ id: "ops-fill", title: "Fill rate" }],
      mikeSays: "Healthy. Sales grade C+ (63.9/100)",
      health: "Healthy",
      gradeLetter: "C+",
      gradeScore: 63.9,
    }
  );
  assert.equal(
    (merged.exceptions || []).some(function (row: { id?: string }) {
      return row.id === "sales-grade";
    }),
    false
  );
  assert.equal(merged.exceptions.length, 1);
  assert.equal(merged.exceptions[0].id, "ops-fill");
  assert.equal(merged.health, "Healthy");
  assert.equal(String(merged.mikeSays).indexOf("0.0/100"), -1);
  assert.equal(String(merged.mikeSays).indexOf("C+") >= 0, true);
});

test("mergeBrief lets slices fill MoM pts onto core n/a", function () {
  const merged = mergeBrief(
    { ytd: 100, momDelta: null, partial: "core" },
    { partial: "slices", lytd: 90, momDelta: -1.1, monthScore: 62.1, priorMonthScore: 63.2 }
  );
  assert.equal(merged.momDelta, -1.1);
  assert.equal(merged.monthScore, 62.1);
  assert.equal(merged.priorMonthScore, 63.2);
  assert.equal(merged.ytd, 100);
});

test("mergeBrief lets slices fill LMTD/LYTD onto core without wiping week sales", function () {
  const merged = mergeBrief(
    { ytd: 100, mtd: 20, thisWeek: 8, lastWeek: 7, partial: "core" },
    { partial: "slices", lmtd: 18, lytd: 90, thisWeek: 0, lastWeek: 0, fillRate: 0.94 }
  );
  assert.equal(merged.ytd, 100);
  assert.equal(merged.thisWeek, 8);
  assert.equal(merged.lastWeek, 7);
  assert.equal(merged.lmtd, 18);
  assert.equal(merged.lytd, 90);
  assert.equal(merged.fillRate, 0.94);
});

test("cached full brief + incoming core keeps exceptions and does not flash empty", function () {
  const cachedFull = {
    partial: "full",
    ytd: 23_060_000,
    lytd: 19_560_000,
    ytdVsLytdPct: 0.179,
    ar: 7_900_000,
    arOverdue: 5_610_000,
    arOverduePct: 0.7095,
    arOverdueReady: true,
    exceptions: [{ id: "ar-overdue", title: "Overdue AR", metric: "$5.61M overdue" }],
    exceptionsReady: true,
    health: "Strained",
    predictionGroups: [{ type: "collections", items: [{ forecast: "aging" }] }],
    sections: {
      arOverdue: "ready",
      exceptions: "ready",
      health: "ready",
      growth: "ready",
      forecasts: "ready",
      collections: "ready",
    },
  };
  const incomingCore = sanitizePartialBrief({
    partial: "core",
    ytd: 23_100_000,
    ar: 7_900_000,
    arOverdue: 5_610_000,
    arOverduePct: 0.7095,
    arOverdueReady: true,
    exceptions: [],
    health: "",
  });
  const merged = mergeBrief(cachedFull, incomingCore);
  assert.equal(merged.ytd, 23_100_000);
  assert.equal(merged.lytd, 19_560_000);
  assert.equal(Array.isArray(merged.exceptions) && merged.exceptions.length >= 1, true);
  assert.equal(merged.exceptions[0].id, "ar-overdue");
  assert.equal(String(merged.health).indexOf("Healthy") === -1, true);
  assert.notEqual(merged.exceptions.length, 0);
});

test("cached core-only brief is not written as a finished cache and stays pending", function () {
  const cached = sanitizePartialBrief({
    partial: "core",
    ytd: 23_060_000,
    ar: 7_900_000,
    arOverdue: 0,
    exceptions: [],
    health: "Healthy",
  });
  assert.equal(isBriefCacheable(cached), false);
  assert.equal(cached.exceptionsReady, false);
  assert.equal(cached.arOverdue, null);
});

test("sidebar filters defer on Morning Brief so they do not contend with core SQL", function () {
  assert.equal(briefFiltersDeferMs("/executive-overview"), BRIEF_FILTERS_DEFER_MS);
  assert.equal(briefFiltersDeferMs("/executive-overview/custom"), 0);
  assert.equal(briefFiltersDeferMs("/invoice-dash/overview"), 0);
  assert.equal(BRIEF_SLICES_START_DELAY_MS > 0, true);
});
