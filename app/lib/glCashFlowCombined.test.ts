import test from "node:test";
import assert from "node:assert/strict";
import { buildCashFlowStatement, cashFlowCashRecon } from "./glCashFlow";
import {
  cashFlowMonthAlignBanner,
  cashFlowPartialBanner,
  commonCashFlowAsOf,
  mergeCashFlowStatements,
  presentCombinedCashFlow,
  sliceGlLoadScope,
} from "./glCashFlowCombined";
import { periodsForCombinedView, presentAmount, type GlPeriod } from "./glLib";
import { GL_ALIGN_BANNER } from "./glCopy";

function period(
  partial: Partial<GlPeriod> & { glNum: string; groupCode: string; statement: "IS" | "BS" | "Other" }
): GlPeriod {
  return {
    glNum: partial.glNum,
    glDesc: partial.glDesc || partial.glNum,
    groupCode: partial.groupCode,
    groupDesc: partial.groupDesc || partial.groupCode,
    reports: partial.reports || "",
    statement: partial.statement,
    fiscalYear: partial.fiscalYear || "26",
    period: partial.period || 12,
    endDate: partial.endDate || "2026-12-31",
    endBal: partial.endBal == null ? 0 : partial.endBal,
    amount: partial.amount == null ? 0 : partial.amount,
  };
}

function cpgBooks() {
  return [
    period({ glNum: "11100000", groupCode: "B CASH", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 100 }),
    period({ glNum: "4000", groupCode: "REV", statement: "IS", fiscalYear: "26", endDate: "2026-12-31", amount: 40 }),
    period({ glNum: "11100000", groupCode: "B CASH", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 140 }),
  ];
}

function bfBooks() {
  return [
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 50 }),
    period({ glNum: "4000", groupCode: "REV", statement: "IS", fiscalYear: "26", endDate: "2026-12-31", amount: 20 }),
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 70 }),
  ];
}

function supBooks() {
  return [
    period({ glNum: "1010", groupCode: "B CASH", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 20 }),
    period({ glNum: "4000", groupCode: "REV", statement: "IS", fiscalYear: "26", endDate: "2026-12-31", amount: 10 }),
    period({
      glNum: "65500000",
      glDesc: "Unmapped tenant account",
      groupCode: "B FOO655",
      statement: "BS",
      fiscalYear: "25",
      endDate: "2025-12-31",
      endBal: 0,
    }),
    period({
      glNum: "65500000",
      glDesc: "Unmapped tenant account",
      groupCode: "B FOO655",
      statement: "BS",
      fiscalYear: "26",
      endDate: "2026-12-31",
      endBal: 5,
    }),
    period({ glNum: "1010", groupCode: "B CASH", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 25 }),
  ];
}

test("combined cash flow begin/end cash equals the sum of singles and is not $0", function () {
  const cpg = buildCashFlowStatement(cpgBooks(), 2026, 12)!;
  const bf = buildCashFlowStatement(bfBooks(), 2026, 12)!;
  const sup = buildCashFlowStatement(supBooks(), 2026, 12)!;
  assert.equal(cpg.beginCash, 100);
  assert.equal(cpg.endCash, 140);
  assert.equal(bf.beginCash, 50);
  assert.equal(bf.endCash, 70);
  assert.equal(sup.beginCash, 20);
  assert.equal(sup.endCash, 25);
  const merged = mergeCashFlowStatements([
    { tag: "cpg", statement: cpg },
    { tag: "bf", statement: bf },
    { tag: "sup", statement: sup },
  ]);
  assert.equal(merged.beginCash, cpg.beginCash + bf.beginCash + sup.beginCash);
  assert.equal(merged.endCash, cpg.endCash + bf.endCash + sup.endCash);
  assert.equal(merged.operating, cpg.operating + bf.operating + sup.operating);
  assert.equal(merged.investing, cpg.investing + bf.investing + sup.investing);
  assert.equal(merged.financing, cpg.financing + bf.financing + sup.financing);
  assert.ok(merged.beginCash !== 0);
  assert.ok(merged.endCash !== 0);
  assert.equal(merged.beginCash, 170);
  assert.equal(merged.endCash, 235);
});

test("combined CPG dividends + BF depreciation still tie begin + O/I/F = end", function () {
  const cpgBooksWithDiv = [
    period({ glNum: "10400000", groupCode: "CURASTS", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 1000, glDesc: "CASH in Bank" }),
    period({
      glNum: "35800000",
      groupCode: "SE",
      statement: "BS",
      fiscalYear: "25",
      endDate: "2025-12-31",
      endBal: presentAmount(150, "SE", "BS"),
      glDesc: "DIVIDENDS",
    }),
    period({ glNum: "10400000", groupCode: "CURASTS", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 800, glDesc: "CASH in Bank" }),
    period({
      glNum: "35800000",
      groupCode: "SE",
      statement: "BS",
      fiscalYear: "26",
      endDate: "2026-12-31",
      endBal: presentAmount(200, "SE", "BS"),
      glDesc: "DIVIDENDS",
    }),
  ];
  const bfBooksWithDep = [
    period({ glNum: "10400000", groupCode: "CURASTS", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 500, glDesc: "CASH IN BANK" }),
    period({ glNum: "22000000", groupCode: "FIXASTS", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: -100, glDesc: "LESS ACCUMULATED DEPRECIATION" }),
    period({ glNum: "10400000", groupCode: "CURASTS", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 500, glDesc: "CASH IN BANK" }),
    period({ glNum: "22000000", groupCode: "FIXASTS", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: -120, glDesc: "LESS ACCUMULATED DEPRECIATION" }),
    period({ glNum: "62200000", groupCode: "OE", statement: "IS", fiscalYear: "26", endDate: "2026-12-31", amount: 20, glDesc: "DEPRECIATION EXPENSE" }),
  ];
  const views: Array<number | null> = [12, null];
  for (let i = 0; i < views.length; i++) {
    const month = views[i];
    const cpg = buildCashFlowStatement(cpgBooksWithDiv, 2026, month)!;
    const bf = buildCashFlowStatement(bfBooksWithDep, 2026, month)!;
    assert.equal(cpg.financing, -200);
    assert.equal(bf.depreciation, 20);
    assert.equal(bf.investing, 0);
    const cpgRoll = cashFlowCashRecon(cpg.beginCash, cpg.operating, cpg.investing, cpg.financing, cpg.endCash);
    const bfRoll = cashFlowCashRecon(bf.beginCash, bf.operating, bf.investing, bf.financing, bf.endCash);
    assert.equal(cpgRoll.ties, true, "cpg month=" + String(month));
    assert.equal(bfRoll.ties, true, "bf month=" + String(month));
    const merged = mergeCashFlowStatements([
      { tag: "cpg", statement: cpg },
      { tag: "bf", statement: bf },
    ]);
    const combinedRoll = cashFlowCashRecon(
      merged.beginCash,
      merged.operating,
      merged.investing,
      merged.financing,
      merged.endCash
    );
    assert.equal(combinedRoll.ties, true, "combined month=" + String(month));
    assert.equal(merged.tieDiff, 0, "combined residual month=" + String(month));
    assert.equal(merged.beginCash, 1500);
    assert.equal(merged.endCash, 1300);
    assert.equal(merged.financing, -200);
  }
});

test("combined cash flow does not attach the CoA align banner when fan-out data is valid", function () {
  const presented = presentCombinedCashFlow([
    { tag: "cpg", statement: buildCashFlowStatement(cpgBooks(), 2026, 12)! },
    { tag: "bf", statement: buildCashFlowStatement(bfBooks(), 2026, 12)! },
  ]);
  assert.equal(presented.combined, true);
  assert.equal(presented.glsAlign, true);
  assert.equal(presented.glAlignBanner, null);
  assert.notEqual(presented.glAlignBanner, GL_ALIGN_BANNER);
  assert.ok(presented.beginCash !== 0);
  assert.ok(presented.endCash !== 0);
});

test("combined cash flow keeps 65500000 unmapped on the owning tenant and recomputes residual after the sum", function () {
  const cpg = buildCashFlowStatement(cpgBooks(), 2026, 12)!;
  const sup = buildCashFlowStatement(supBooks(), 2026, 12)!;
  const merged = mergeCashFlowStatements([
    { tag: "cpg", statement: cpg },
    { tag: "sup", statement: sup },
  ]);
  const unmapped = (merged.trust && merged.trust.unmappedAccounts) || [];
  const hit = unmapped.find(function (row) {
    return row.glNum === "65500000";
  });
  assert.ok(hit);
  assert.equal(hit && hit.tenant, "sup");
  const roll = merged.endCash - merged.beginCash - (merged.operating + merged.investing + merged.financing);
  assert.ok(Math.abs(roll - merged.tieDiff) < 0.51);
});

test("row-level combine keeps cash when the same GL number has a different group; fan-out still sums", function () {
  const cpg = [
    period({ glNum: "1000", groupCode: "CURASTS", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 100 }),
    period({ glNum: "1000", groupCode: "CURASTS", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 80 }),
    period({ glNum: "4000", groupCode: "REV", statement: "IS", fiscalYear: "26", endDate: "2026-12-31", amount: 10 }),
  ];
  const bf = [
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 50 }),
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 40 }),
    period({ glNum: "4000", groupCode: "REV", statement: "IS", fiscalYear: "26", endDate: "2026-12-31", amount: 5 }),
  ];
  const cpgStmt = buildCashFlowStatement(cpg, 2026, 12)!;
  const bfStmt = buildCashFlowStatement(bf, 2026, 12)!;
  assert.equal(cpgStmt.beginCash, 0);
  assert.equal(bfStmt.beginCash, 50);
  assert.equal(bfStmt.endCash, 40);
  const rowLevel = buildCashFlowStatement(periodsForCombinedView(cpg.concat(bf), "combined"), 2026, 12)!;
  assert.equal(rowLevel.beginCash, 50);
  assert.equal(rowLevel.endCash, 40);
  const fanOut = mergeCashFlowStatements([
    { tag: "cpg", statement: cpgStmt },
    { tag: "bf", statement: bfStmt },
  ]);
  assert.equal(fanOut.beginCash, cpgStmt.beginCash + bfStmt.beginCash);
  assert.equal(fanOut.endCash, cpgStmt.endCash + bfStmt.endCash);
  assert.equal(fanOut.beginCash, 50);
  assert.equal(fanOut.endCash, 40);
});

test("single-tenant cash flow is unchanged when merge sees one slice", function () {
  const cpg = buildCashFlowStatement(cpgBooks(), 2026, 12)!;
  const merged = mergeCashFlowStatements([{ tag: "cpg", statement: cpg }]);
  assert.equal(merged.beginCash, cpg.beginCash);
  assert.equal(merged.endCash, cpg.endCash);
  assert.equal(merged.operating, cpg.operating);
  assert.equal((merged as { combined?: boolean }).combined, undefined);
});

test("sliceGlLoadScope is single-tenant", function () {
  const sliced = sliceGlLoadScope(
    {
      tenantTags: ["bf", "cpg", "sup"],
      tenantIds: ["b", "c", "s"],
      cacheKey: "all",
      mode: "combined",
      primaryId: "b",
      primaryTag: "bf",
    },
    1
  );
  assert.equal(sliced.mode, "single");
  assert.deepEqual(sliced.tenantTags, ["cpg"]);
  assert.deepEqual(sliced.tenantIds, ["c"]);
});

test("common as-of is the earliest latest month and names each tenant", function () {
  assert.equal(commonCashFlowAsOf(["2026-12", "2026-09", "2026-11"]), "2026-09");
  const banner = cashFlowMonthAlignBanner(
    [
      { tag: "cpg", asOf: "2026-12" },
      { tag: "bf", asOf: "2026-09" },
    ],
    "2026-09"
  );
  assert.match(String(banner), /CPG 2026-12/);
  assert.match(String(banner), /BF 2026-09/);
  assert.match(String(banner), /Combined uses 2026-09/);
  assert.equal(cashFlowMonthAlignBanner([{ tag: "cpg", asOf: "2026-12" }, { tag: "bf", asOf: "2026-12" }], "2026-12"), null);
});

test("partial cash-flow banner names missing and failed tenants", function () {
  assert.match(String(cashFlowPartialBanner(["sup"], ["yb"])), /No cash flow data: SUP/);
  assert.match(String(cashFlowPartialBanner(["sup"], ["yb"])), /Failed to load: YB/);
  assert.equal(cashFlowPartialBanner([], []), null);
});

test("merged cash-flow accounts keep a tenant label and months sum by key", function () {
  const cpg = buildCashFlowStatement(cpgBooks(), 2026, 12)!;
  const bf = buildCashFlowStatement(bfBooks(), 2026, 12)!;
  const ops = (cpg.sections || []).find(function (row) {
    return row.id === "operating";
  });
  if (ops && ops.lines[0]) {
    ops.lines[0].accounts = [
      { glNum: "4000", glDesc: "Sales", groupCode: "REV", groupDesc: "Revenue", amount: 40, begin: 0, end: 0 },
    ];
    ops.lines[0].months = [{ key: "2026-12", month: "Dec 2026", amount: 40, endBal: 140 }];
  }
  const bfOps = (bf.sections || []).find(function (row) {
    return row.id === "operating";
  });
  if (bfOps && bfOps.lines[0]) {
    bfOps.lines[0].accounts = [
      { glNum: "4000", glDesc: "Sales", groupCode: "REV", groupDesc: "Revenue", amount: 20, begin: 0, end: 0 },
    ];
    bfOps.lines[0].months = [{ key: "2026-12", month: "Dec 2026", amount: 20, endBal: 70 }];
  }
  const merged = mergeCashFlowStatements([
    { tag: "cpg", statement: cpg },
    { tag: "bf", statement: bf },
  ]);
  const line = ((merged.sections || []).find(function (row) {
    return row.id === "operating";
  }) || { lines: [] }).lines[0];
  const accounts = (line && line.accounts) || [];
  assert.equal(accounts.length, 2);
  assert.ok(accounts.some(function (row) { return row.tenant === "cpg" && row.glNum === "4000"; }));
  assert.ok(accounts.some(function (row) { return row.tenant === "bf" && row.glNum === "4000"; }));
  const month = ((line && line.months) || []).find(function (row) {
    return row.key === "2026-12";
  });
  assert.equal(month && month.amount, 60);
});
