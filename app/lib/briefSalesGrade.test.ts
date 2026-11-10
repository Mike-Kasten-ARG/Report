import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyMergedBriefSalesGrade,
  briefYtdVsLytdPct,
  filterBriefExceptions,
  salesGradeFromBriefWindows,
} from "./briefSalesGrade";
import { mergeBrief } from "./useBriefLoad";
import { DEFAULT_SALES_SCORE_WEIGHTS, salesLetterGrade, salesScoreFromTotals } from "./salesScorecard";

test("salesLetterGrade treats a missing score as unscored, not F", function () {
  assert.deepEqual(salesLetterGrade(null), { letter: "—", label: "Unscored vs last year" });
  assert.equal(salesLetterGrade(0).letter, "F");
  assert.equal(salesLetterGrade(77.8).letter, "B");
});

test("brief windows score YTD vs LYTD sales without inventing last-year GP", function () {
  const flat = salesGradeFromBriefWindows({ ytd: 1_000_000, lytd: 1_000_000 });
  assert.equal(flat.letter, "C");
  assert.equal(flat.score, 50);

  const ahead = salesGradeFromBriefWindows({ ytd: 1_200_000, lytd: 1_000_000 });
  assert.equal(ahead.letter, "A");
  assert.equal(ahead.score, 100);

  const behind = salesGradeFromBriefWindows({ ytd: 800_000, lytd: 1_000_000 });
  assert.ok(behind.score != null && behind.score < 50);
  assert.equal(behind.letter === "D" || behind.letter === "F", true);
});

test("missing LYTD stays unscored instead of 0.0/100", function () {
  const missing = salesGradeFromBriefWindows({ ytd: 2_400_000 });
  assert.equal(missing.score, null);
  assert.equal(missing.letter, "—");
});

test("mergeBrief replaces core placeholder sales-grade with the real YoY score", function () {
  const merged = mergeBrief(
    {
      partial: "core",
      ytd: 2_000_000,
      ytdGp: 400_000,
      gradeLetter: "—",
      gradeScore: null,
      exceptions: [
        {
          id: "sales-grade",
          severity: 95,
          severityLabel: "critical",
          title: "Sales grade —",
          metric: "— · 0.0/100 vs last year",
          why: "The YTD scorecard is behind last year — mix, not a single invoice, is the issue.",
        },
      ],
      mikeBrief: { health: "Strained", headline: "Strained. Sales grade — (0.0/100)." },
      health: "Strained",
    },
    {
      partial: "slices",
      lytd: 1_800_000,
      lytdGp: 360_000,
      fillRate: 0.95,
      exceptions: [{ id: "ops-fill", severity: 50, title: "Fill rate" }],
    }
  );
  assert.equal(merged.partial, "full");
  assert.notEqual(merged.gradeLetter, "—");
  assert.ok(merged.gradeScore != null && merged.gradeScore >= 50);
  assert.equal(
    (merged.exceptions || []).some(function (row: { id?: string; metric?: string }) {
      return row.id === "sales-grade" || String(row.metric || "").indexOf("0.0/100 vs last year") >= 0;
    }),
    false
  );
  assert.equal(
    (merged.exceptions || []).some(function (row: { id?: string }) {
      return row.id === "ops-fill";
    }),
    true
  );
  assert.notEqual(merged.health, "Strained");
});

test("LIVE Y&B merge: $23.06M YTD vs $20.95M LYTD is not 0.0/100 critical", function () {
  const merged = mergeBrief(
    {
      partial: "core",
      ytd: 23_060_000,
      ytdGp: 4_612_000,
      gradeLetter: "—",
      gradeScore: null,
      ytdVsLytdPct: null,
      exceptions: [
        {
          id: "sales-grade",
          severity: 95,
          severityLabel: "critical",
          title: "Sales grade —",
          metric: "— · 0.0/100 vs last year",
          why: "The YTD scorecard is behind last year — mix, not a single invoice, is the issue.",
        },
      ],
      mikeBrief: {
        health: "Strained",
        headline: "Strained. Sales grade — (0.0/100).",
        drivers: ["YTD sales $23.06M are 0.0% ahead of LYTD."],
      },
      health: "Strained",
    },
    {
      partial: "slices",
      lytd: 20_950_000,
      lytdGp: 4_190_000,
      exceptions: [],
    }
  );
  assert.ok(merged.gradeScore != null && merged.gradeScore >= 50);
  assert.notEqual(merged.gradeLetter, "—");
  assert.ok(merged.ytdVsLytdPct != null && merged.ytdVsLytdPct > 0.09 && merged.ytdVsLytdPct < 0.12);
  assert.equal(
    (merged.exceptions || []).some(function (row: { id?: string; metric?: string }) {
      return row.id === "sales-grade" || String(row.metric || "").indexOf("0.0/100") >= 0;
    }),
    false
  );
  assert.equal(String(merged.health).indexOf("Strained"), -1);
  assert.equal(String(merged.mikeSays || "").indexOf("0.0/100"), -1);
  assert.equal(/are 0\.0%/.test(String(merged.mikeSays || "")), false);
  assert.equal(String(merged.mikeSays || "").indexOf("10.1%") >= 0, true);
});

test("Needs attention drops leftover 0.0/100 when LIVE snap is C+ 63.9 / +10.1%", function () {
  const leftover = [
    {
      id: "sales-grade",
      severityLabel: "critical",
      title: "Sales grade —",
      metric: "— · 0.0/100 vs last year",
      why: "The YTD scorecard is behind last year — mix, not a single invoice, is the issue.",
    },
    { id: "ops-fill", title: "Fill rate" },
  ];
  const snap = {
    gradeLetter: "C+",
    gradeScore: 63.9,
    ytd: 23_060_000,
    lytd: 20_950_000,
    ytdVsLytdPct: 0,
  };
  const kept = filterBriefExceptions(leftover, snap);
  assert.equal(
    kept.some(function (row) {
      return row.id === "sales-grade";
    }),
    false
  );
  assert.equal(kept[0].id, "ops-fill");
  const pct = briefYtdVsLytdPct(snap);
  assert.ok(pct != null);
  assert.equal((pct * 100).toFixed(1), "10.1");
});

test("applyMergedBriefSalesGrade flags a real slip vs last year with the scored letter", function () {
  const merged = applyMergedBriefSalesGrade({
    ytd: 700_000,
    lytd: 1_000_000,
    ytdGp: 140_000,
    lytdGp: 200_000,
    exceptions: [
      {
        id: "sales-grade",
        metric: "— · 0.0/100 vs last year",
        severity: 95,
        severityLabel: "critical",
      },
    ],
  });
  const grade = (merged.exceptions || []).find(function (row: { id?: string }) {
    return row.id === "sales-grade";
  });
  assert.ok(grade);
  assert.equal(String(grade.metric).indexOf("— · 0.0/100"), -1);
  assert.equal(String(grade.metric).indexOf("/100 vs last year") >= 0, true);
  assert.ok(merged.gradeScore != null && merged.gradeScore < 50);
  assert.notEqual(merged.gradeLetter, "—");
  assert.equal(merged.gradePartial, true);
  assert.match(String(merged.gradeScopeNote), /Sales and GP only/);
  assert.match(String(merged.gradeScopeNote), /customers and average invoice/);
});

test("brief score uses the same five inputs as the sales scorecard", function () {
  const totals = {
    sales: 1_000_000,
    salesLy: 900_000,
    gp: 200_000,
    gpLy: 210_000,
    invoices: 400,
    invoicesLy: 380,
    customers: 120,
    customersLy: 110,
  };
  const card = salesScoreFromTotals(totals, DEFAULT_SALES_SCORE_WEIGHTS);
  const brief = salesGradeFromBriefWindows({
    ytd: 1,
    lytd: 1,
    ytdGp: 1,
    lytdGp: 1,
    salesScoreTotals: totals,
  });
  assert.equal(brief.score, card.score);
  assert.equal(brief.usableWeight, 100);
});
