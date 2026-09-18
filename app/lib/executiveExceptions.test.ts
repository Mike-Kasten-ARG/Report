import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildExecutiveExceptions,
  buildMorningBrief,
  scoredSalesGrade,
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
});
