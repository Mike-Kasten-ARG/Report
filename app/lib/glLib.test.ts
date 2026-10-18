import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildStatement } from "./glStatement";
import { buildGlOverviewModel } from "./glOverview";
import {
  classifyGroup,
  dedupeGlBalanceRows,
  glBalanceIdentityKey,
  isGlCatchAllGroup,
  periodsFromGlBalanceRows,
  statementOf,
  unpackGlBalanceRows,
  type GlBalanceSourceRow,
} from "./glLib";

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
  partial: Partial<GlBalanceSourceRow> & { glNum: string; groupCode: string; bals: number[] }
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
  assert.equal(classifyGroup("FREIGHT"), "frtin");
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
  // REV is not a default P&L revenue code (PSI only). Mapping belongs on uc8-w3-gl.
  assert.equal(round2((sales && sales.money.current) || 0), 0);
  assert.equal(round2((netSales && netSales.money.current) || 0), 0);
  assert.equal(round2((otherPl && otherPl.money.current) || 0), 1434672.7);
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
  assert.equal(round2((prodSales && prodSales.money.current) || 0), 0);
  assert.equal(round2((prodOther && prodOther.money.current) || 0), 100);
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

test("prod misplaces IS copies onto BS; CPG P&L Net sales stays 0 because REV is not PSI", function () {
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
  assert.equal(money(before, "net-sales"), 0);
  assert.equal(money(before, "sales-product"), 0);
  assert.equal(money(before, "other-pl"), 100);
  assert.equal(money(before, "other-opex"), 40);
  assert.equal(money(next, "net-sales"), 0);
  assert.equal(money(next, "sales-product"), 0);
  assert.equal(money(next, "other-pl"), 100);
  assert.equal(money(next, "other-opex"), 40);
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
  assert.equal(src.indexOf("SELECT DISTINCT ON (LOWER(TRIM(group_code)))") >= 0, true);
  const groupFrom = src.indexOf("FROM public.nte_gl_group");
  const groupJoin = src.indexOf(") g ON", groupFrom);
  assert.equal(groupFrom >= 0, true);
  assert.equal(groupJoin > groupFrom, true);
  const groupSql = src.slice(groupFrom, groupJoin);
  assert.equal(groupSql.indexOf("TRIM(tenant_id::text) = ${companyTag}") >= 0, true);
});

test("attachActuals and loadGlCatalog tenant-scope the group join and skip IS catch-all copies", function () {
  const src = readFileSync("app/lib/glBudget/store.ts", "utf8");
  const attachAt = src.indexOf("export async function attachActuals");
  const catalogAt = src.indexOf("export async function loadGlCatalog");
  assert.equal(attachAt >= 0, true);
  assert.equal(src.indexOf("loadGlPeriods(", attachAt) >= 0, true);
  assert.equal(src.indexOf("isGlCatchAllGroup", attachAt) >= 0, true);
  assert.equal(catalogAt >= 0, true);
  const catalogSqlEnd = src.indexOf("LIMIT 8000", catalogAt);
  const catalogSql = src.slice(catalogAt, catalogSqlEnd > catalogAt ? catalogSqlEnd : catalogAt + 1800);
  const groupFrom = catalogSql.indexOf("FROM public.nte_gl_group");
  const groupJoin = catalogSql.indexOf(") g ON", groupFrom);
  assert.equal(groupFrom >= 0, true);
  assert.equal(groupJoin > groupFrom, true);
  assert.equal(catalogSql.slice(groupFrom, groupJoin).indexOf("TRIM(tenant_id::text) = ${companyTag}") >= 0, true);
});
