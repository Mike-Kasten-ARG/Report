import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildExecutiveExceptions,
  buildMorningBrief,
  salesGradeToFlag,
  scoredSalesGrade,
  yoySalesPct,
} from "./executiveExceptions";

test("Number(null) is not a scored 0 — first-paint dash grade is unscored", function () {
  assert.equal(scoredSalesGrade({ gradeLetter: "—", gradeScore: null }), null);
  assert.equal(scoredSalesGrade({ gradeLetter: "—", gradeScore: 0 }), null);
  assert.equal(scoredSalesGrade({ gradeLetter: "", gradeScore: 0 }), null);
  assert.equal(Number(null), 0);
  const graded = scoredSalesGrade({ gradeLetter: "F", gradeScore: 0 });
  assert.ok(graded);
  assert.equal(graded.score, 0);
  assert.equal(graded.letter, "F");
});

test("core first-paint does not raise a critical — · 0.0/100 sales-grade exception", function () {
  const rows = buildExecutiveExceptions({
    gradeLetter: "—",
    gradeScore: null,
    ytd: 2_400_000,
    lytd: 0,
    ytdVsLytdPct: null,
  });
  assert.equal(
    rows.some(function (row) {
      return row.id === "sales-grade";
    }),
    false
  );
  assert.equal(
    rows.some(function (row) {
      return String(row.metric || "").indexOf("0.0/100 vs last year") >= 0;
    }),
    false
  );
});

test("a real F / 0 vs last year still flags when the scorecard actually scored", function () {
  const rows = buildExecutiveExceptions({
    gradeLetter: "F",
    gradeScore: 0,
    ytd: 10,
    lytd: 2_000_000,
    ytdVsLytdPct: -0.99,
  });
  const grade = rows.find(function (row) {
    return row.id === "sales-grade";
  });
  assert.ok(grade);
  assert.equal(grade.metric, "F · 0.0/100 vs last year");
  assert.equal(grade.severityLabel, "critical");
});

test("YTD scorecard behind last year uses the real mix score, not a placeholder dash", function () {
  const rows = buildExecutiveExceptions({
    gradeLetter: "D",
    gradeScore: 42.5,
    ytd: 900_000,
    lytd: 1_000_000,
    ytdVsLytdPct: -0.1,
  });
  const grade = rows.find(function (row) {
    return row.id === "sales-grade";
  });
  assert.ok(grade);
  assert.equal(grade.metric, "D · 42.5/100 vs last year");
  assert.equal(grade.title, "Sales grade D");
});

test("unscored first-paint brief does not claim 0.0/100 or Strained from a missing grade", function () {
  const brief = buildMorningBrief({ gradeLetter: "—", gradeScore: null, ytd: 2_400_000 }, []);
  assert.equal(brief.health, "Unscored");
  assert.equal(brief.headline.indexOf("0.0/100"), -1);
  assert.equal(brief.headline.indexOf("unscored vs last year") >= 0, true);
  assert.equal(/are 0\.0%/.test(brief.text), false);
});

test("Number(null) YoY pct is not 0.0% ahead of last year", function () {
  assert.equal(yoySalesPct({ ytd: 23_060_000, ytdVsLytdPct: null }), null);
  assert.equal(Number(null), 0);
  const brief = buildMorningBrief(
    { gradeLetter: "—", gradeScore: null, ytd: 23_060_000, ytdVsLytdPct: null },
    []
  );
  assert.equal(brief.headline.indexOf("are 0.0%") >= 0, false);
  assert.equal(
    brief.drivers.some(function (row) {
      return /are 0\.0%/.test(row);
    }),
    false
  );
});

test("missing AR overdue does not raise a collections warning or claim $0", function () {
  const missing = buildExecutiveExceptions({
    ytd: 23_060_000,
    ar: 7_900_000,
    arOverdue: null,
    arOverduePct: null,
  });
  assert.equal(
    missing.some(function (row) {
      return row.id === "ar-overdue";
    }),
    false
  );
  const zeroDefault = buildExecutiveExceptions({
    ytd: 23_060_000,
    ar: 7_900_000,
  });
  assert.equal(
    zeroDefault.some(function (row) {
      return row.id === "ar-overdue";
    }),
    false
  );
});

test("shared overdue source at 70.95% raises Overdue AR", function () {
  const rows = buildExecutiveExceptions({
    ar: 7_900_000,
    arOverdue: 5_610_000,
    arOverduePct: 0.7095,
    hrefs: { arOverdue: "/ar-ap-dash/open?overdue=1" },
  });
  const ar = rows.find(function (row) {
    return row.id === "ar-overdue";
  });
  assert.ok(ar);
  assert.equal(ar.title, "Overdue AR");
  assert.match(ar.metric, /71%/);
});

test("LIVE Y&B: C+ ~64 with YTD ahead of LYTD must not flag sales-grade", function () {
  // Scorecard on LIVE: C+ 63.9 · YTD $23.06M +10.1% vs LYTD $20.95M
  assert.equal(salesGradeToFlag({ gradeLetter: "C+", gradeScore: 63.9, ytd: 23_060_000, lytd: 20_950_000, ytdVsLytdPct: 0.101 }), null);
  assert.equal(salesGradeToFlag({ gradeLetter: "—", gradeScore: null, ytd: 23_060_000, lytd: 20_950_000, ytdVsLytdPct: 0.101 }), null);
  assert.equal(salesGradeToFlag({ gradeLetter: "—", gradeScore: 0, ytd: 23_060_000, lytd: 20_950_000, ytdVsLytdPct: 0 }), null);
  assert.equal(salesGradeToFlag({ gradeLetter: "F", gradeScore: 0, ytd: 23_060_000, lytd: 20_950_000, ytdVsLytdPct: 0.101 }), null);
  const rows = buildExecutiveExceptions({
    gradeLetter: "—",
    gradeScore: 0,
    ytd: 23_060_000,
    lytd: 20_950_000,
    ytdVsLytdPct: 0,
  });
  assert.equal(
    rows.some(function (row) {
      return row.id === "sales-grade";
    }),
    false
  );
  const brief = buildMorningBrief(
    { gradeLetter: "C+", gradeScore: 63.9, ytd: 23_060_000, lytd: 20_950_000, ytdVsLytdPct: 0.101 },
    rows
  );
  assert.equal(brief.health === "Healthy" || brief.health === "Mixed", true);
  assert.equal(
    brief.drivers.some(function (row) {
      return row.indexOf("10.1%") >= 0;
    }),
    true
  );
  assert.equal(brief.headline.indexOf("0.0/100"), -1);
});
