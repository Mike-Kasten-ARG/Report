import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BRIEF_CORE_KPI_KEYS,
  BRIEF_SLICES_START_DELAY_MS,
  mergeBrief,
  progressiveBriefUrls,
  withSkipNarrative,
} from "./useBriefLoad";
import { BRIEF_FILTERS_DEFER_MS, briefFiltersDeferMs } from "./executiveOverviewMode";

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
  const slicesFirst = mergeBrief(null, { partial: "slices", ytd: 0, fillRate: 0.9 });
  const merged = mergeBrief(slicesFirst, { partial: "core", ytd: 250000, mikeSays: "ok" });
  assert.equal(merged.ytd, 250000);
  assert.equal(merged.fillRate, 0.9);
  assert.equal(merged.mikeSays, "ok");
  assert.equal(merged.partial, "full");
});

test("core KPI keys include the first-paint money fields", function () {
  assert.equal(BRIEF_CORE_KPI_KEYS.indexOf("ytd") >= 0, true);
  assert.equal(BRIEF_CORE_KPI_KEYS.indexOf("ar") >= 0, true);
  assert.equal(BRIEF_CORE_KPI_KEYS.indexOf("mikeBrief") >= 0, true);
  assert.equal(BRIEF_CORE_KPI_KEYS.indexOf("thisWeek") >= 0, true);
  assert.equal(BRIEF_CORE_KPI_KEYS.indexOf("lastWeek") >= 0, true);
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
  // lytd is absent so the YoY rewrite is skipped; slices row must still win the union.
  const grade = (merged.exceptions || []).find(function (row: { id?: string }) {
    return row.id === "sales-grade";
  });
  assert.ok(grade);
  assert.equal(grade.metric, "B · 77.0/100 vs last year");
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

test("sidebar filters defer on Morning Brief so they do not contend with core SQL", function () {
  assert.equal(briefFiltersDeferMs("/executive-overview"), BRIEF_FILTERS_DEFER_MS);
  assert.equal(briefFiltersDeferMs("/executive-overview/custom"), 0);
  assert.equal(briefFiltersDeferMs("/invoice-dash/overview"), 0);
  assert.equal(BRIEF_SLICES_START_DELAY_MS > 0, true);
});
