import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  pickPreferredReport,
  reportLabelRank,
  statementOf,
  statementOfPreferred,
} from "./glLib";

const GROUP_REPORT_RANK_SQL = [
  "WHEN reports ILIKE '%trial balance%' OR reports ILIKE '%budget%' THEN 2",
  "OR reports ILIKE '%P&L%'",
  "OR reports ILIKE '%profit and loss%'",
  "AND reports NOT ILIKE '%trial balance%'",
  "LENGTH(TRIM(reports))",
  "TRIM(reports)",
];

function read(rel: string) {
  return readFileSync(rel, "utf8");
}

function shuffle<T>(items: T[], seed: number): T[] {
  const out = items.slice();
  let s = seed >>> 0;
  for (let i = out.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

const AA_GROUPS: { code: string; labels: string[]; expected: "IS" | "BS" | "Other" }[] = [
  {
    code: "SALES",
    labels: [
      "GL Trial Balance",
      "Profit & Loss Statement",
      "P&L Statement by QTR",
      "P&L Statement Comparison",
      "P&L Statement",
      "Annual Budget",
      "Comparative Balance Sheet",
    ],
    expected: "IS",
  },
  {
    code: "PERS",
    labels: [
      "GL Trial Balance",
      "P&L Statement Comparison",
      "Profit & Loss Statement",
      "Annual Budget",
      "Comparative Balance Sheet",
    ],
    expected: "IS",
  },
  {
    code: "COS",
    labels: [
      "Comparative Balance Sheet",
      "GL Trial Balance",
      "Profit & Loss Statement",
      "Budget vs Actual",
    ],
    expected: "IS",
  },
  {
    code: "CURASTS",
    labels: [
      "GL Trial Balance",
      "Balance Sheet",
      "Income Statement",
      "Annual Budget",
    ],
    expected: "BS",
  },
  {
    code: "SE",
    labels: [
      "Income Statement by QTR",
      "GL Trial Balance",
      "Balance Sheet",
      "Budget",
    ],
    expected: "BS",
  },
];

test("statementOf never files a TRIAL BALANCE label as the balance sheet", function () {
  assert.equal(statementOf("GL Trial Balance"), "Other");
  assert.equal(statementOf("gl trial balance", "SALES"), "Other");
  assert.equal(statementOf("TRIAL BALANCE", "PERS"), "Other");
  assert.equal(statementOf("GL Trial Balance Sheet"), "Other");
  assert.equal(statementOf("Balance Sheet"), "BS");
  assert.equal(statementOf("P&L Statement"), "IS");
  assert.equal(statementOf("Profit & Loss Statement"), "IS");
  assert.equal(statementOf("GL Trial Balance", "B CASH"), "BS");
  assert.equal(statementOf("GL Trial Balance", "PSI"), "IS");
});

test("aa-style multi-label groups classify the same way regardless of input order", function () {
  for (let g = 0; g < AA_GROUPS.length; g++) {
    const group = AA_GROUPS[g];
    const baselinePick = pickPreferredReport(group.labels);
    const baseline = statementOfPreferred(group.labels, group.code);
    assert.equal(baseline, group.expected, group.code + " baseline");
    assert.equal(reportLabelRank(baselinePick) < 2, true, group.code + " must not pick TB/budget");

    for (let seed = 1; seed <= 40; seed++) {
      const shuffled = shuffle(group.labels, seed * 17 + g);
      assert.equal(pickPreferredReport(shuffled), baselinePick, group.code + " pick seed " + seed);
      assert.equal(statementOfPreferred(shuffled, group.code), baseline, group.code + " class seed " + seed);
    }
  }
});

test("only a trial-balance label falls through to the default group classification", function () {
  assert.equal(statementOfPreferred(["GL Trial Balance"], "SALES"), "Other");
  assert.equal(statementOfPreferred(["GL Trial Balance", "Annual Budget"], "SALES"), "Other");
  assert.equal(statementOfPreferred(["GL Trial Balance"], "B CASH"), "BS");
  assert.equal(statementOfPreferred(["Annual Budget", "GL Trial Balance", "P&L Statement"], "SALES"), "IS");
});

test("loadGlPeriods and loadGlCatalog use the same report-label ranking ORDER BY", function () {
  const files = ["app/lib/glLib.ts", "app/lib/glBudget/store.ts"];
  for (let f = 0; f < files.length; f++) {
    const src = read(files[f]);
    assert.equal(src.indexOf("SELECT DISTINCT ON (LOWER(TRIM(group_code)))") >= 0, true, files[f]);
    for (let i = 0; i < GROUP_REPORT_RANK_SQL.length; i++) {
      assert.equal(src.indexOf(GROUP_REPORT_RANK_SQL[i]) >= 0, true, files[f] + " " + GROUP_REPORT_RANK_SQL[i]);
    }
  }
});
