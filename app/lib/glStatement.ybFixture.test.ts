import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseGlPeriodBalance, periodsFromGlBalanceRows, type GlBalanceSourceRow } from "./glLib";
import { buildCashFlowStatement } from "./glCashFlow";
import { buildStatement } from "./glStatement";

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function lineMoney(
  built: ReturnType<typeof buildStatement>,
  id: string,
  field: "current" | "ytd"
) {
  const row = built.lines.find(function (line) {
    return line.id === id;
  });
  return round2((row && row.money[field]) || 0);
}

function sourceFrom76(row: Record<string, unknown>): GlBalanceSourceRow {
  const bals: Array<number | null> = [];
  for (let p = 1; p <= 12; p++) bals.push(parseGlPeriodBalance(row["p" + p]));
  return {
    tenantId: String(row.tenant_id || ""),
    glNum: String(row.gl_num || ""),
    glDesc: String(row.gl_desc || ""),
    groupCode: String(row.group_code || "Unknown"),
    groupDesc: String(row.group_desc || "Unknown"),
    reports: String(row.reports || ""),
    fiscalYear: String(row.fiscal_year || ""),
    fiscal01: row.fiscal01 == null ? null : String(row.fiscal01),
    suf: String(row.suf || ""),
    bals: bals,
  };
}

test("yb FY2026 P09 real Inform rows: NI YTD 1,971,839.21 and BS A = L&E", function () {
  const raw = JSON.parse(
    readFileSync(join(process.cwd(), "app/lib/glFixtures/rows76-yb.json"), "utf8")
  ) as Array<Record<string, unknown>>;
  assert.equal(raw.length, 666);
  const loaded = periodsFromGlBalanceRows(raw.map(sourceFrom76), 2026, 2);
  const pl = buildStatement({ kind: "pl", periods: loaded.periods, year: 2026, month: 9 });
  const bs = buildStatement({ kind: "bs", periods: loaded.periods, year: 2026, month: 9 });
  assert.equal(lineMoney(pl, "cogs", "current"), 2504936.09);
  assert.equal(lineMoney(pl, "payroll", "current"), 188954.91);
  assert.equal(lineMoney(pl, "net-sales", "current"), 3319387.31);
  assert.equal(lineMoney(pl, "net-income", "current"), -54707.16);
  assert.equal(lineMoney(pl, "net-income", "ytd"), 1971839.21);
  assert.equal(lineMoney(bs, "current-year-ni", "ytd"), 1971839.21);
  assert.equal(lineMoney(bs, "current-year-ni", "current"), 1971839.21);
  assert.equal(lineMoney(bs, "total-assets", "ytd"), 12936718.62);
  assert.equal(lineMoney(bs, "total-l-and-e", "ytd"), 12936718.62);
  assert.equal(lineMoney(bs, "total-assets", "current"), 12936718.62);
  assert.equal(lineMoney(bs, "total-l-and-e", "current"), 12936718.62);
  assert.equal(round2(lineMoney(bs, "total-assets", "ytd") - lineMoney(bs, "total-l-and-e", "ytd")), 0);
});

test("yb FY2026 P09 cash-flow NI equals P&L NI on rows76-yb.json", function () {
  const raw = JSON.parse(
    readFileSync(join(process.cwd(), "app/lib/glFixtures/rows76-yb.json"), "utf8")
  ) as Array<Record<string, unknown>>;
  const loaded = periodsFromGlBalanceRows(raw.map(sourceFrom76), 2026, 2);
  const pl = buildStatement({ kind: "pl", periods: loaded.periods, year: 2026, month: 9 });
  const cf = buildCashFlowStatement(loaded.periods, 2026, 9);
  assert.ok(cf);
  assert.equal(round2(pl.recon.netIncome), 1971839.21);
  assert.equal(round2(cf.netIncome), 1971839.21);
  assert.equal(round2(cf.netIncome), round2(pl.recon.netIncome));
});
