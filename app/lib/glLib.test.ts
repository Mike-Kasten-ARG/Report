import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildCashFlowStatement } from "./glCashFlow";
import {
  buildStatement,
  defaultBsLayout,
  defaultLineIdForGroup,
  PL_INCOME_SUMMARY_UNAVAILABLE,
} from "./glStatement";
import { buildGlOverviewModel, buildGlRatiosModel } from "./glOverview";
import {
  classifyGroup,
  CURRENT_LIABILITY_GROUPS,
  computeWholesaleRatios,
  currentAssets,
  currentLiabilities,
  dedupeGlBalanceRows,
  emptyBuckets,
  glBalanceIdentityKey,
  isCurrentLiabilityGroup,
  ratioFeedMarks,
  isGlCatchAllGroup,
  parseGlPeriodBalance,
  periodsFromGlBalanceRows,
  pickPreferredReport,
  presentAmount,
  reportLabelRank,
  statementOf,
  statementOfPreferred,
  unpackGlBalanceRows,
  type GlBalanceSourceRow,
} from "./glLib";
import { fmtAcct } from "./glFormat";

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function balsAt(values: { p8?: number; p9?: number }): number[] {
  const bals = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const p8 = values.p8 != null ? values.p8 : 0;
  const p9 = values.p9 != null ? values.p9 : p8;
  bals[7] = p8;
  for (let i = 8; i < 12; i++) bals[i] = p9;
  return bals;
}

function source(
  partial: Partial<GlBalanceSourceRow> & { glNum: string; groupCode: string; bals: Array<number | null> }
): GlBalanceSourceRow {
  return {
    tenantId: partial.tenantId || "cpg",
    glNum: partial.glNum,
    glDesc: partial.glDesc || partial.glNum,
    groupCode: partial.groupCode,
    groupDesc: partial.groupDesc || partial.groupCode,
    reports: partial.reports != null ? partial.reports : "INCOME STATEMENT",
    fiscalYear: partial.fiscalYear || "26",
    fiscal01: partial.fiscal01 == null ? "" : partial.fiscal01,
    suf: partial.suf == null ? "00" : partial.suf,
    bals: partial.bals,
  };
}

/** Warehouse defect: every CPG/BF P&L account is loaded twice — real group + IS. */
function withIsCopy(row: GlBalanceSourceRow, reports = "BALANCE SHEET"): GlBalanceSourceRow[] {
  return [
    row,
    Object.assign({}, row, {
      groupCode: "IS",
      groupDesc: "Net Income or Loss",
      reports: reports,
    }),
  ];
}

test("catch-all group is Inform IS, not a real P&L class", function () {
  assert.equal(isGlCatchAllGroup("IS"), true);
  assert.equal(isGlCatchAllGroup(" income summary "), true);
  assert.equal(isGlCatchAllGroup("REV"), false);
  assert.equal(isGlCatchAllGroup("COS"), false);
  assert.equal(classifyGroup("REV"), "sales");
  assert.equal(classifyGroup("LABEXP"), "opex");
  assert.equal(classifyGroup("FREIGHT"), "frtout");
  assert.equal(statementOf("INCOME STATEMENT", "REV"), "IS");
  assert.equal(statementOf("BALANCE SHEET", "CURASTS"), "BS");
  assert.equal(statementOf("", "REV"), "IS");
  assert.equal(statementOf("", "CURASTS"), "BS");
});

test("identity key is tenant + account + suffix + year, not amount", function () {
  assert.equal(
    glBalanceIdentityKey({ tenantId: "cpg", glNum: "41000000", suf: "00", fiscalYear: "26" }),
    "cpg|41000000|00|26"
  );
  assert.notEqual(
    glBalanceIdentityKey({ tenantId: "cpg", glNum: "41000000", suf: "00", fiscalYear: "26" }),
    glBalanceIdentityKey({ tenantId: "bf", glNum: "41000000", suf: "00", fiscalYear: "26" })
  );
});

test("dedupe drops the IS catch-all copy of the same account-year", function () {
  const rows = withIsCopy(
    source({
      glNum: "41000000",
      groupCode: "REV",
      bals: balsAt({ p8: -11140997.68, p9: -12556026.93 }),
    })
  );
  const kept = dedupeGlBalanceRows(rows);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].groupCode, "REV");
  assert.equal(kept[0].glNum, "41000000");
});

test("dedupe keeps two different accounts that happen to share amounts", function () {
  const bals = balsAt({ p9: 100 });
  const kept = dedupeGlBalanceRows([
    source({ glNum: "41000000", groupCode: "REV", bals: bals }),
    source({ glNum: "44000000", groupCode: "REV", bals: bals }),
  ]);
  assert.equal(kept.length, 2);
  assert.deepEqual(
    kept.map(function (row) {
      return row.glNum;
    }).sort(),
    ["41000000", "44000000"]
  );
});

test("dedupe keeps the same account under two tenants or suffixes", function () {
  const bals = balsAt({ p9: -500 });
  const kept = dedupeGlBalanceRows([
    source({ tenantId: "cpg", glNum: "41000000", suf: "00", groupCode: "REV", bals: bals }),
    source({ tenantId: "bf", glNum: "41000000", suf: "00", groupCode: "REV", bals: bals }),
    source({ tenantId: "cpg", glNum: "41000000", suf: "01", groupCode: "REV", bals: bals }),
  ]);
  assert.equal(kept.length, 3);
});

test("dedupe keeps genuinely distinct non-IS groups on the same account key", function () {
  const bals = balsAt({ p9: 10 });
  const kept = dedupeGlBalanceRows([
    source({ glNum: "51000000", groupCode: "COS", bals: bals }),
    source({ glNum: "51000000", groupCode: "FREIGHT", bals: bals }),
  ]);
  assert.equal(kept.length, 2);
});

test("dedupe keeps an IS-only row when it is the only group", function () {
  const kept = dedupeGlBalanceRows([
    source({ glNum: "39900000", groupCode: "IS", reports: "BALANCE SHEET", bals: balsAt({ p9: 1 }) }),
    source({ glNum: "39900000", groupCode: "IS", reports: "BALANCE SHEET", bals: balsAt({ p9: 1 }) }),
  ]);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].groupCode, "IS");
});

test("balance-sheet accounts without a duplicate stay single", function () {
  const cash = source({
    glNum: "10400000",
    groupCode: "CURASTS",
    reports: "BALANCE SHEET",
    bals: balsAt({ p9: 410518.63 }),
  });
  const kept = dedupeGlBalanceRows([cash]);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].groupCode, "CURASTS");
});

test("CPG September merchandise sales is not doubled after unpack", function () {
  const rows = withIsCopy(
    source({
      glNum: "41000000",
      glDesc: "MERCHANDISE SALES",
      groupCode: "REV",
      bals: balsAt({ p8: -11140997.68, p9: -12556026.93 }),
    })
  );
  const loaded = periodsFromGlBalanceRows(rows, 2026, 2);
  const sep = loaded.periods.filter(function (row) {
    return row.glNum === "41000000" && row.period === 9;
  });
  assert.equal(sep.length, 1);
  assert.equal(sep[0].groupCode, "REV");
  assert.equal(sep[0].statement, "IS");
  assert.equal(round2(sep[0].amount), 1415029.25);
});

test("CPG September 4xxx revenue matches the deduped expected figure", function () {
  const accounts: Array<{ glNum: string; p8: number; p9: number }> = [
    { glNum: "41000000", p8: -11140997.68, p9: -12556026.93 },
    { glNum: "41050000", p8: -800, p9: -800 },
    { glNum: "44000000", p8: -143529.84, p9: -185834.54 },
    { glNum: "47000000", p8: 83367.87, p9: 101092.63 },
    { glNum: "48000000", p8: -18836.11, p9: -13899.62 },
  ];
  const rows: GlBalanceSourceRow[] = [];
  for (let i = 0; i < accounts.length; i++) {
    const acct = accounts[i];
    rows.push.apply(
      rows,
      withIsCopy(
        source({
          glNum: acct.glNum,
          groupCode: "REV",
          bals: balsAt({ p8: acct.p8, p9: acct.p9 }),
        })
      )
    );
  }
  rows.push(
    source({
      glNum: "13000000",
      groupCode: "CURASTS",
      reports: "BALANCE SHEET",
      bals: balsAt({ p9: 3220627.77 }),
    })
  );
  const loaded = periodsFromGlBalanceRows(rows, 2026, 2);
  const sepRev = loaded.periods.filter(function (row) {
    return row.groupCode === "REV" && row.period === 9;
  });
  const unpackRev = round2(
    sepRev.reduce(function (sum, row) {
      return sum + row.amount;
    }, 0)
  );
  assert.equal(unpackRev, 1434672.7);
  const built = buildStatement({ kind: "pl", periods: loaded.periods, year: 2026, month: 9 });
  const sales = built.lines.find(function (row) {
    return row.id === "sales-product";
  });
  const netSales = built.lines.find(function (row) {
    return row.id === "net-sales";
  });
  const otherPl = built.lines.find(function (row) {
    return row.id === "other-pl";
  });
  const otherOpex = built.lines.find(function (row) {
    return row.id === "other-opex";
  });
  assert.equal(round2((sales && sales.money.current) || 0), 1434672.7);
  assert.equal(round2((netSales && netSales.money.current) || 0), 1434672.7);
  assert.equal(round2((otherPl && otherPl.money.current) || 0), 0);
  assert.equal(round2((otherOpex && otherOpex.money.current) || 0), 0);
  const inv = loaded.periods.filter(function (row) {
    return row.glNum === "13000000" && row.period === 9;
  });
  assert.equal(inv.length, 1);
  assert.equal(round2(inv[0].endBal), 3220627.77);
  const overview = buildGlOverviewModel(
    loaded,
    { year: 2026, month: 9, report: "all", groups: [], item: null },
    new Date("2026-10-18T16:00:00Z")
  );
  assert.equal(overview.kpis.asOf, "2026-09");
  assert.equal(round2(overview.kpis.netSales), 12655468.46);
});

test("duplicate nte_glb rows differ by group, so DISTINCT would keep both", function () {
  const bals = balsAt({ p8: -100, p9: -200 });
  const pair = withIsCopy(source({ glNum: "41000000", groupCode: "REV", bals: bals }));
  assert.equal(pair.length, 2);
  assert.equal(pair[0].groupCode, "REV");
  assert.equal(pair[1].groupCode, "IS");
  assert.deepEqual(pair[0].bals, pair[1].bals);
  assert.notEqual(JSON.stringify(pair[0]), JSON.stringify(pair[1]));
  const distinctish = dedupeGlBalanceRows(pair);
  assert.equal(distinctish.length, 1);
  assert.equal(distinctish[0].groupCode, "REV");
});

test("prod-like IS=BS hides the extra copy; IS=income keeps both unpacked rows until dedupe", function () {
  assert.equal(statementOf("Balance Sheet by QTR", "IS"), "BS");
  assert.equal(statementOf("INCOME STATEMENT", "IS"), "IS");
  const bals = balsAt({ p8: 0, p9: -100 });
  const rev = source({ glNum: "41000000", groupCode: "REV", reports: "INCOME STATEMENT", bals: bals });
  const isBs = Object.assign({}, rev, { groupCode: "IS", reports: "Balance Sheet by QTR" });
  const isIncome = Object.assign({}, rev, { groupCode: "IS", reports: "INCOME STATEMENT" });

  function sepRows(rows: GlBalanceSourceRow[], dedupe: boolean) {
    const periods = dedupe
      ? periodsFromGlBalanceRows(rows, 2026, 2).periods
      : unpackGlBalanceRows(rows).unfiltered;
    return periods.filter(function (row) {
      return row.glNum === "41000000" && row.period === 9;
    });
  }

  const prodToday = sepRows([rev, isBs], false);
  assert.equal(prodToday.length, 2);
  assert.deepEqual(
    prodToday
      .map(function (row) {
        return row.statement;
      })
      .sort(),
    ["BS", "IS"]
  );
  const prodPl = buildStatement({
    kind: "pl",
    periods: unpackGlBalanceRows([rev, isBs]).unfiltered,
    year: 2026,
    month: 9,
    skipAutoExclude: true,
  });
  const prodSales = prodPl.lines.find(function (row) {
    return row.id === "sales-product";
  });
  const prodOther = prodPl.lines.find(function (row) {
    return row.id === "other-pl";
  });
  assert.equal(round2((prodSales && prodSales.money.current) || 0), 100);
  assert.equal(round2((prodOther && prodOther.money.current) || 0), 0);
  assert.equal(
    prodPl.accounts.filter(function (row) {
      return row.glNum === "41000000";
    }).length,
    1
  );

  const bothIncome = sepRows([rev, isIncome], false);
  assert.equal(bothIncome.length, 2);
  assert.equal(
    round2(
      bothIncome.reduce(function (sum, row) {
        return sum + row.amount;
      }, 0)
    ),
    200
  );

  const afterFix = sepRows([rev, isIncome], true);
  assert.equal(afterFix.length, 1);
  assert.equal(afterFix[0].groupCode, "REV");
  assert.equal(round2(afterFix[0].amount), 100);
});

test("prod misplaces IS copies onto BS; after layout aliases REV is Product sales and LABEXP is Payroll", function () {
  const bals = balsAt({ p8: 0, p9: -100 });
  const rev = source({ glNum: "41000000", groupCode: "REV", reports: "Income Statement (month)", bals: bals });
  const lab = source({
    glNum: "60210000",
    groupCode: "LABEXP",
    reports: "INCOME STATEMENT",
    bals: balsAt({ p8: 0, p9: 40 }),
  });
  const isBs = Object.assign({}, rev, { groupCode: "IS", reports: "Balance Sheet by QTR" });
  const prod = unpackGlBalanceRows([rev, lab, isBs]).unfiltered;
  const after = periodsFromGlBalanceRows([rev, lab, isBs], 2026, 2).periods;
  function pl(periods: typeof prod) {
    return buildStatement({ kind: "pl", periods: periods, year: 2026, month: 9, skipAutoExclude: true });
  }
  const before = pl(prod);
  const next = pl(after);
  function money(built: ReturnType<typeof pl>, id: string) {
    const line = built.lines.find(function (row) {
      return row.id === id;
    });
    return round2((line && line.money.current) || 0);
  }
  assert.equal(money(before, "net-sales"), 100);
  assert.equal(money(before, "sales-product"), 100);
  assert.equal(money(before, "payroll"), 40);
  assert.equal(money(before, "other-pl"), 0);
  assert.equal(money(before, "other-opex"), 0);
  assert.equal(money(next, "net-sales"), 100);
  assert.equal(money(next, "sales-product"), 100);
  assert.equal(money(next, "payroll"), 40);
  assert.equal(money(next, "other-pl"), 0);
  assert.equal(money(next, "other-opex"), 0);
  const prodIs = prod.filter(function (row) {
    return row.groupCode === "IS" && row.period === 9;
  });
  assert.equal(prodIs.length, 1);
  assert.equal(prodIs[0].statement, "BS");
  const afterIs = after.filter(function (row) {
    return row.groupCode === "IS" && row.period === 9;
  });
  assert.equal(afterIs.length, 0);
});

test("loadGlPeriods SQL tenant-scopes group join and JS-dedupes nte_glb", function () {
  const src = readFileSync("app/lib/glLib.ts", "utf8");
  assert.equal(src.indexOf("FROM public.nte_glb") >= 0, true);
  assert.equal(src.indexOf("dedupeGlBalanceRows") >= 0, true);
  assert.equal(src.indexOf("periodsFromGlBalanceRows") >= 0, true);
  assert.equal(src.indexOf("SELECT DISTINCT ON (TRIM(tenant_id::text), LOWER(TRIM(group_code)))") >= 0, true);
  const groupFrom = src.indexOf("FROM public.nte_gl_group");
  const groupJoin = src.indexOf(") g ON", groupFrom);
  assert.equal(groupFrom >= 0, true);
  assert.equal(groupJoin > groupFrom, true);
  const groupSql = src.slice(groupFrom, groupJoin);
  assert.equal(groupSql.indexOf("TRIM(tenant_id::text) = ANY(${tags}::text[])") >= 0, true);
  assert.equal(src.indexOf("TRIM(g.tenant_id) = TRIM(b.tenant_id::text)") >= 0, true);
  assert.equal(src.indexOf("WHEN reports ILIKE '%trial balance%' OR reports ILIKE '%budget%' THEN 2") >= 0, true);
  assert.equal(src.indexOf("parseGlPeriodBalance") >= 0, true);
  assert.equal(src.indexOf("isGlCatchAllGroup(row.groupCode) && raw == null") >= 0, true);
});

test("attachActuals and loadGlCatalog tenant-scope the group join and skip IS catch-all copies", function () {
  const src = readFileSync("app/lib/glBudget/store.ts", "utf8");
  const attachAt = src.indexOf("export async function attachActuals");
  const catalogAt = src.indexOf("export async function loadGlCatalog");
  assert.equal(attachAt >= 0, true);
  assert.equal(src.indexOf("loadGlPeriods(", attachAt) >= 0, true);
  assert.equal(src.indexOf("isGlCatchAllGroup", attachAt) >= 0, true);
  assert.equal(catalogAt >= 0, true);
  const catalogSql = src.slice(catalogAt, catalogAt + 2200);
  const groupFrom = catalogSql.indexOf("FROM public.nte_gl_group");
  const groupJoin = catalogSql.indexOf(") g ON", groupFrom);
  assert.equal(groupFrom >= 0, true);
  assert.equal(groupJoin > groupFrom, true);
  const groupSql = catalogSql.slice(groupFrom, groupJoin);
  assert.equal(groupSql.indexOf("TRIM(tenant_id::text) = ANY(${tags}::text[])") >= 0, true);
  assert.equal(src.indexOf("TRIM(g.tenant_id) = TRIM(b.tenant_id::text)") >= 0, true);
  assert.equal(src.indexOf("WHEN reports ILIKE '%trial balance%' OR reports ILIKE '%budget%' THEN 2") >= 0, true);
});

function lineMoney(built: ReturnType<typeof buildStatement>, id: string, field: "current" | "ytd") {
  const row = built.lines.find(function (line) {
    return line.id === id;
  });
  return round2((row && row.money[field]) || 0);
}

test("aa-style many reports pick P&L over GL Trial Balance and budget, and trial balance is not BS", function () {
  const salesLabels = [
    "GL Trial Balance",
    "P&L Statement by QTR",
    "P&L Statement Comparison",
    "P&L Statement",
    "Budget vs Actual",
  ];
  const persLabels = ["GL Trial Balance", "P&L Statement Comparison", "P&L Statement"];
  const sheetLabels = ["GL Trial Balance", "Balance Sheet by QTR", "Balance Sheet"];
  assert.equal(pickPreferredReport(salesLabels), "P&L Statement");
  assert.equal(pickPreferredReport(persLabels), "P&L Statement");
  assert.equal(pickPreferredReport(sheetLabels), "Balance Sheet");
  assert.equal(statementOf("GL Trial Balance", "SALES"), "Other");
  assert.equal(statementOf("GL Trial Balance", "PERS"), "Other");
  assert.equal(statementOf("GL Trial Balance", "CURASTS"), "BS");
  assert.equal(statementOf("P&L Statement", "SALES"), "IS");
  assert.equal(statementOf("Profit & Loss Statement", "OIOE"), "IS");
  assert.equal(statementOf("Balance Sheet", "SALES TAX"), "BS");
});

test("CPG FY2026 P09 Product sales, GP, and YTD NI hit the re-smoke targets", function () {
  const rows = [
    source({
      glNum: "41000000",
      groupCode: "REV",
      bals: balsAt({ p8: -11140997.68, p9: -12556026.93 }),
    }),
    source({
      glNum: "41050000",
      groupCode: "REV",
      bals: balsAt({ p8: -800, p9: -800 }),
    }),
    source({
      glNum: "44000000",
      groupCode: "REV",
      bals: balsAt({ p8: -143529.84, p9: -185834.54 }),
    }),
    source({
      glNum: "47000000",
      groupCode: "REV",
      bals: balsAt({ p8: 83367.87, p9: 101092.63 }),
    }),
    source({
      glNum: "48000000",
      groupCode: "REV",
      bals: balsAt({ p8: -18836.11, p9: -13899.62 }),
    }),
    source({
      glNum: "40000000",
      groupCode: "OI",
      bals: balsAt({ p8: -253147.89, p9: -273570.35 }),
    }),
    source({
      glNum: "51000000",
      groupCode: "COS",
      bals: balsAt({ p8: 8176965.29, p9: 9219817.43 }),
    }),
  ];
  const loaded = periodsFromGlBalanceRows(rows, 2026, 2);
  const pl = buildStatement({ kind: "pl", periods: loaded.periods, year: 2026, month: 9 });
  const cf = buildCashFlowStatement(loaded.periods, 2026, 9);
  assert.equal(lineMoney(pl, "sales-product", "current"), 1434672.7);
  assert.equal(lineMoney(pl, "net-sales", "current"), 1455095.16);
  assert.equal(lineMoney(pl, "gross-profit", "current"), 412243.02);
  assert.equal(pl.recon.status, "incomplete");
  assert.equal(pl.recon.incomeSummaryAvailable, false);
  assert.equal(pl.recon.label, PL_INCOME_SUMMARY_UNAVAILABLE);
  assert.ok(cf);
  assert.equal(round2(cf.netIncome), round2(pl.recon.netIncome));
});

test("aa FY2026 P09 Product sales is Sep current; NI YTD is the earlier 868,324.99 target", function () {
  const rows = [
    source({
      tenantId: "aa",
      glNum: "4000",
      groupCode: "SALES",
      reports: "P&L Statement",
      bals: balsAt({ p8: -7866378.08, p9: -8961301.75 }),
    }),
    source({
      tenantId: "aa",
      glNum: "5000",
      groupCode: "COS",
      reports: "P&L Statement",
      bals: balsAt({ p8: 5625307.63, p9: 6380720.18 }),
    }),
    source({
      tenantId: "aa",
      glNum: "6000",
      groupCode: "PERS",
      reports: "P&L Statement",
      bals: balsAt({ p8: 856921.2, p9: 958904 }),
    }),
    source({
      tenantId: "aa",
      glNum: "6100",
      groupCode: "TAX",
      reports: "P&L Statement",
      bals: balsAt({ p8: 598967.38, p9: 681600.92 }),
    }),
    source({
      tenantId: "aa",
      glNum: "6900",
      groupCode: "OIOE",
      reports: "Profit & Loss Statement",
      bals: balsAt({ p8: 64247.11, p9: 71751.66 }),
    }),
    source({
      tenantId: "aa",
      glNum: "1000",
      groupCode: "CURASTS",
      reports: "Balance Sheet",
      bals: balsAt({ p9: 3898017.81 }),
    }),
    source({
      tenantId: "aa",
      glNum: "2000",
      groupCode: "CURLIA",
      reports: "Balance Sheet",
      bals: balsAt({ p9: -1815207.79 }),
    }),
    source({
      tenantId: "aa",
      glNum: "3000",
      groupCode: "SE",
      reports: "Balance Sheet",
      bals: balsAt({ p9: -1214485.03 }),
    }),
  ];
  const loaded = periodsFromGlBalanceRows(rows, 2026, 2);
  const pl = buildStatement({ kind: "pl", periods: loaded.periods, year: 2026, month: 9 });
  const cf = buildCashFlowStatement(loaded.periods, 2026, 9);
  assert.equal(lineMoney(pl, "sales-product", "current"), 1094923.67);
  assert.equal(lineMoney(pl, "sales-product", "ytd"), 8961301.75);
  assert.equal(lineMoney(pl, "net-income", "current"), 147390.23);
  assert.equal(lineMoney(pl, "net-income", "ytd"), 868324.99);
  assert.equal(pl.recon.incomeSummaryAvailable, false);
  assert.equal(pl.recon.label, PL_INCOME_SUMMARY_UNAVAILABLE);
  assert.ok(cf);
  assert.equal(round2(cf.netIncome), 868324.99);
  assert.equal(round2(cf.netIncome), round2(pl.recon.netIncome));
  const bs = buildStatement({ kind: "bs", periods: loaded.periods, year: 2026, month: 9 });
  assert.equal(lineMoney(bs, "current-year-ni", "ytd"), 868324.99);
  assert.equal(round2(lineMoney(bs, "total-assets", "ytd")), 3898017.81);
  assert.equal(bs.recon.status, "reconciled");
});

test("yb FY2026 P09 Inform IS catch-all is NI YTD 1,971,839.21 and stays off the P&L", function () {
  assert.equal(isGlCatchAllGroup("IS"), true);
  assert.equal(presentAmount(-1971839.21, "IS", "IS"), 1971839.21);
  const rows = withIsCopy(
    source({
      tenantId: "yb",
      glNum: "40000000",
      groupCode: "PSI",
      bals: balsAt({ p8: -20963204.19, p9: -24169278.37 }),
    })
  ).concat(
    withIsCopy(
      source({
        tenantId: "yb",
        glNum: "50000000",
        groupCode: "COS",
        bals: balsAt({ p8: 16600969.19, p9: 19105905.28 }),
      })
    ),
    source({
      tenantId: "yb",
      glNum: "5099",
      groupCode: "OTHCOGS",
      bals: balsAt({ p9: 6229.47 }),
    })
  );
  const loaded = periodsFromGlBalanceRows(rows, 2026, 2);
  const pl = buildStatement({ kind: "pl", periods: loaded.periods, year: 2026, month: 9 });
  assert.equal(defaultLineIdForGroup("pl", "OTHCOGS"), "exclude-ni");
  assert.equal(lineMoney(pl, "sales-product", "current"), 3206074.18);
  assert.equal(lineMoney(pl, "cogs", "current"), 2504936.09);
  assert.equal(lineMoney(pl, "exclude-ni", "ytd"), 6229.47);
  assert.equal(lineMoney(pl, "income-summary", "ytd"), 0);
});

test("yb native Inform codes stay on Product sales / Payroll and are unchanged", function () {
  const rows = [
    source({
      tenantId: "yb",
      glNum: "40000000",
      groupCode: "PSI",
      bals: balsAt({ p8: -20963204.19, p9: -24169278.37 }),
    }),
    source({
      tenantId: "yb",
      glNum: "50000000",
      groupCode: "COS",
      bals: balsAt({ p8: 16600969.19, p9: 19105905.28 }),
    }),
    source({
      tenantId: "yb",
      glNum: "60000000",
      groupCode: "PAYROLL",
      bals: balsAt({ p8: 1562604.78, p9: 1751559.69 }),
    }),
  ];
  const loaded = periodsFromGlBalanceRows(rows, 2026, 2);
  const pl = buildStatement({ kind: "pl", periods: loaded.periods, year: 2026, month: 9 });
  assert.equal(defaultLineIdForGroup("pl", "PSI"), "sales-product");
  assert.equal(lineMoney(pl, "sales-product", "current"), 3206074.18);
  assert.equal(lineMoney(pl, "payroll", "current"), 188954.91);
  assert.equal(lineMoney(pl, "cogs", "current"), 2504936.09);
});

test("BI-01 ratios reuse the BS current-liability set including B TAXPAY and B OTHCURLI", function () {
  CURRENT_LIABILITY_GROUPS.forEach(function (code) {
    assert.equal(isCurrentLiabilityGroup(code), true, code);
  });
  const bsCodes: string[] = [];
  const clIds = ["ap", "ccp", "custdep", "prliab", "taxpay", "accrexp", "rentpay", "othliab"];
  defaultBsLayout().lines.forEach(function (line) {
    if (clIds.indexOf(line.id) < 0) return;
    (line.groupCodes || []).forEach(function (code) {
      if (bsCodes.indexOf(code) < 0) bsCodes.push(code);
    });
  });
  CURRENT_LIABILITY_GROUPS.forEach(function (code) {
    assert.equal(bsCodes.indexOf(code) >= 0, true, code);
  });
  const b = emptyBuckets();
  b.cash = 10744790.32;
  b.inv = 1082199.29;
  b.ap = 1895818.85;
  b.taxpay = 351024.1;
  b.othcurli = -15056.56;
  assert.equal(round2(currentAssets(b)), 11826989.61);
  assert.equal(round2(currentLiabilities(b)), 2231786.39);
  const r = computeWholesaleRatios(b, 10);
  assert.equal(round2(r.currentRatio || 0), 5.3);
  assert.equal(round2(r.quickRatio || 0), 4.81);
  assert.equal(round2(r.workingCapital || 0), 9595203.22);
});

test("ratio feed marks TAXPAY and OTHCURLI as current liabilities", function () {
  assert.equal(ratioFeedMarks("taxpay").currentLiabilities, true);
  assert.equal(ratioFeedMarks("othcurli").currentLiabilities, true);
  assert.equal(ratioFeedMarks("ap").currentLiabilities, true);
  assert.equal(ratioFeedMarks("curlia").currentLiabilities, true);
  assert.equal(ratioFeedMarks("cash").currentLiabilities, false);
  assert.equal(ratioFeedMarks("cash").currentAssets, true);
  assert.equal(ratioFeedMarks("inv").currentAssets, true);
  assert.equal(ratioFeedMarks("inv").currentAssetsExInv, false);
  assert.equal(classifyGroup("B TAXPAY"), "taxpay");
  assert.equal(classifyGroup("B OTHCURLI"), "othcurli");

  const now = new Date("2026-10-30T16:00:00Z");
  function period(group: string, endBal: number) {
    return {
      glNum: group,
      glDesc: group,
      groupCode: group,
      groupDesc: group,
      reports: "Balance Sheet",
      statement: "BS" as const,
      fiscalYear: "2026",
      period: 10,
      endDate: "2026-10-30",
      endBal: endBal,
      amount: 0,
    };
  }
  const model = buildGlRatiosModel(
    {
      periods: [
        period("B CASH", 100),
        period("B AR", 50),
        period("B INV", 40),
        period("B AP", 30),
        period("B TAXPAY", 10),
        period("B OTHCURLI", 5),
        {
          glNum: "PSI",
          glDesc: "Sales",
          groupCode: "PSI",
          groupDesc: "Sales",
          reports: "Income Statement",
          statement: "IS" as const,
          fiscalYear: "2026",
          period: 10,
          endDate: "2026-10-30",
          endBal: 0,
          amount: 20,
        },
      ],
      pair: { latest: 2026, prior: 2025 },
    },
    null,
    now
  );
  const byGroup: Record<string, any> = {};
  for (let i = 0; i < model.groups.length; i++) byGroup[model.groups[i].group] = model.groups[i];
  assert.equal(byGroup["B TAXPAY"].currentLiabilities, 10);
  assert.equal(byGroup["B OTHCURLI"].currentLiabilities, 5);
  let cl = 0;
  for (let i = 0; i < model.groups.length; i++) {
    if (model.groups[i].currentLiabilities != null) cl += model.groups[i].currentLiabilities;
  }
  assert.equal(cl, model.currentLiabilities);
  assert.equal(model.currentLiabilities, 45);
});

const GROUP_REPORT_RANK_SQL = [
  "WHEN reports ILIKE '%trial balance%' OR reports ILIKE '%budget%' THEN 2",
  "OR reports ILIKE '%P&L%'",
  "OR reports ILIKE '%profit and loss%'",
  "AND reports NOT ILIKE '%trial balance%'",
  "LENGTH(TRIM(reports))",
  "TRIM(reports)",
];

function shuffleLabels(items: string[], seed: number): string[] {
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
      const shuffled = shuffleLabels(group.labels, seed * 17 + g);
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
    const src = readFileSync(files[f], "utf8");
    assert.equal(
      src.indexOf("SELECT DISTINCT ON (TRIM(tenant_id::text), LOWER(TRIM(group_code)))") >= 0,
      true,
      files[f]
    );
    for (let i = 0; i < GROUP_REPORT_RANK_SQL.length; i++) {
      assert.equal(src.indexOf(GROUP_REPORT_RANK_SQL[i]) >= 0, true, files[f] + " " + GROUP_REPORT_RANK_SQL[i]);
    }
  }
});

test("NULL mid-year Income Summary columns stay absent instead of unpacking to $0", function () {
  assert.equal(parseGlPeriodBalance(null), null);
  assert.equal(parseGlPeriodBalance(""), null);
  assert.equal(parseGlPeriodBalance("   "), null);
  assert.equal(parseGlPeriodBalance("0.00"), 0);
  assert.equal(parseGlPeriodBalance("-60.00"), -60);

  const bals: Array<number | null> = [null, null, null, null, null, null, null, null, null, null, null, -60];
  const isRow = source({
    glNum: "3900",
    groupCode: "IS",
    reports: "BALANCE SHEET",
    bals: bals,
  });
  const rev = source({
    glNum: "4000",
    groupCode: "PSI",
    reports: "INCOME STATEMENT",
    bals: [-10, -20, -30, -40, -50, -60, -70, -80, -90, -100, -110, -120],
  });
  const unpacked = unpackGlBalanceRows([isRow, rev]).unfiltered;
  const isP09 = unpacked.filter(function (row) {
    return row.glNum === "3900" && row.period === 9;
  });
  const isP12 = unpacked.filter(function (row) {
    return row.glNum === "3900" && row.period === 12;
  });
  assert.equal(isP09.length, 0, "NULL P09 must not unpack to a present $0 row");
  assert.equal(isP12.length, 1);
  assert.equal(round2(isP12[0].endBal), 60);

  const mid = buildStatement({ kind: "pl", periods: unpacked, year: 2026, month: 9 });
  assert.equal(mid.recon.incomeSummaryAvailable, false);
  assert.equal(mid.recon.incomeSummary, null);
  assert.equal(mid.recon.difference, null);
  assert.equal(mid.recon.differencePct, null);
  assert.equal(fmtAcct(mid.recon.incomeSummary), "—");
  assert.equal(mid.columnTies && mid.columnTies.ytd.incomeSummary, null);
  assert.equal(mid.columnTies && mid.columnTies.current.incomeSummary, null);
  assert.equal(mid.columnTies && mid.columnTies.ytd.difference, null);

  const yearEnd = buildStatement({ kind: "pl", periods: unpacked, year: 2026, month: 12 });
  assert.equal(yearEnd.recon.incomeSummaryAvailable, true);
  assert.equal(round2(yearEnd.recon.incomeSummary || 0), 60);
  assert.notEqual(fmtAcct(yearEnd.recon.incomeSummary), "—");
  // As-of P12 IS is present; P11 IS was NULL while P11 sales exist → month tie is null, not YTD-0.
  assert.equal(yearEnd.columnTies && yearEnd.columnTies.ytd.incomeSummary, 60);
  assert.equal(yearEnd.columnTies && yearEnd.columnTies.current.incomeSummary, null);
  assert.equal(yearEnd.columnTies && yearEnd.columnTies.current.difference, null);
  // Prior year is absent entirely → same 0 as missing P&L amounts.
  assert.equal(yearEnd.columnTies && yearEnd.columnTies.priorYear.incomeSummary, 0);
  assert.equal(yearEnd.columnTies && yearEnd.columnTies.last12.incomeSummary, 60);

  const priorRev = source({
    glNum: "4000",
    groupCode: "PSI",
    reports: "INCOME STATEMENT",
    fiscalYear: "25",
    bals: [-5, -10, -15, -20, -25, -30, -35, -40, -45, -50, -55, -60],
  });
  const withPrior = unpackGlBalanceRows([isRow, rev, priorRev]).unfiltered;
  const yearEndPrior = buildStatement({ kind: "pl", periods: withPrior, year: 2026, month: 12 });
  assert.equal(yearEndPrior.recon.incomeSummaryAvailable, true);
  assert.equal(yearEndPrior.columnTies && yearEndPrior.columnTies.ytd.incomeSummary, 60);
  assert.equal(yearEndPrior.columnTies && yearEndPrior.columnTies.current.incomeSummary, null);
  assert.equal(yearEndPrior.columnTies && yearEndPrior.columnTies.priorYear.incomeSummary, null);
  assert.equal(yearEndPrior.columnTies && yearEndPrior.columnTies.last12.incomeSummary, null);

  const zeroIs = source({
    glNum: "3900",
    groupCode: "IS",
    reports: "BALANCE SHEET",
    bals: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  });
  const zeroP09 = unpackGlBalanceRows([zeroIs]).unfiltered.filter(function (row) {
    return row.period === 9;
  });
  assert.equal(zeroP09.length, 1);
  assert.equal(zeroP09[0].endBal, 0);
});


