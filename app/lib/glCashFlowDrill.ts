/**
 * Phase 3 CF line drill — accounts + monthly activity.
 *
 * Coder 2 lane. Stay off Coder 3 CF cash-reconcile / statement recon badge
 * (`ties`, StatementReconBadge, importDollarRecon). Stay off Coder 4
 * consolidated/branch scope (`glStatementScope`, StatementChrome.filterSlot,
 * statements/activity page). Reuse fmtAcct in the UI and accountActivity
 * field names (amount / endBal) for monthly rows.
 */
import {
  cashFlowRole,
  type CashFlowStatement,
  type CfLine,
  type CfLineAccount,
  type CfLineMonthRow,
} from "./glCashFlow";
import { accountActivity } from "./glStatement";
import { monthKey, monthLabel, naturalBalance, type GlPeriod } from "./glLib";

export const CF_LINE_ACCOUNTS_EMPTY = "No GL accounts contributed to this line this span.";
export const CF_LINE_MONTHS_EMPTY = "No monthly activity for these accounts this span.";

export type CfLineDrill = {
  lineId: string;
  label: string;
  amount: number;
  accounts: CfLineAccount[];
  months: CfLineMonthRow[];
  accountsEmpty: boolean;
  monthsEmpty: boolean;
  accountsEmptyMessage: string;
  monthsEmptyMessage: string;
};

function yearOfKey(key: string) {
  return key ? parseInt(key.slice(0, 4), 10) : 0;
}

function cashImpact(side: "debit" | "credit", delta: number) {
  return side === "credit" ? delta : -delta;
}

function round2(n: number) {
  return Math.round((n || 0) * 100) / 100;
}

export function findCashFlowLine(statement: CashFlowStatement | null | undefined, lineId: string): CfLine | null {
  const want = String(lineId || "").trim();
  if (!statement || !want) return null;
  const sections = statement.sections || [];
  for (let s = 0; s < sections.length; s++) {
    const rows = sections[s].lines || [];
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].id === want) return rows[i];
    }
  }
  return null;
}

function accountPeriodKey(glNum: string, groupCode: string) {
  return String(glNum || "").trim() + "|" + String(groupCode || "").trim();
}

/**
 * Monthly cash impact for the accounts on a CF line.
 * BS accounts: change in ending balance (signed like the statement).
 * IS accounts: signed period activity. Zero months are dropped — no silent $0.
 */
export function monthsForLineAccounts(
  periods: GlPeriod[],
  accounts: CfLineAccount[] | null | undefined,
  throughKey: string,
  year?: number
): CfLineMonthRow[] {
  const wanted = accounts || [];
  if (!wanted.length || !throughKey) return [];

  function accountWanted(row: GlPeriod) {
    const glNum = String(row.glNum || "").trim();
    if (!glNum) return false;
    for (let i = 0; i < wanted.length; i++) {
      if (wanted[i].glNum !== glNum) continue;
      if (!wanted[i].groupCode || wanted[i].groupCode === row.groupCode) return true;
    }
    return false;
  }

  const byAcct: Record<string, GlPeriod[]> = {};
  for (let i = 0; i < periods.length; i++) {
    const row = periods[i];
    if (!accountWanted(row)) continue;
    const key = accountPeriodKey(row.glNum, row.groupCode);
    if (!byAcct[key]) byAcct[key] = [];
    byAcct[key].push(row);
  }

  const monthMap: Record<string, { amount: number; endBal: number }> = {};
  const acctKeys = Object.keys(byAcct);
  for (let a = 0; a < acctKeys.length; a++) {
    const rows = byAcct[acctKeys[a]].slice().sort(function (x, y) {
      return String(x.endDate || "").localeCompare(String(y.endDate || ""));
    });
    let prevBal: number | null = null;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const key = monthKey(row.endDate);
      if (!key) continue;
      const role = cashFlowRole(row.groupCode, row.statement, null, row.glNum, row.glDesc);
      const side = naturalBalance(row.groupCode, row.statement);
      const isBs = row.statement === "BS" || role === "op_asset" || role === "op_liab" || role === "invest" || role === "finance";
      let impact = 0;
      if (isBs && role !== "income") {
        const begin = prevBal == null ? 0 : prevBal;
        impact = cashImpact(side, row.endBal - begin);
        prevBal = row.endBal;
      } else {
        impact = side === "credit" ? row.amount : -row.amount;
        if (role === "depreciation") {
          impact = side === "credit" ? -row.amount : row.amount;
        }
        prevBal = row.endBal;
      }
      if (key > throughKey) continue;
      if (year && yearOfKey(key) !== year) continue;
      if (!monthMap[key]) monthMap[key] = { amount: 0, endBal: 0 };
      monthMap[key].amount += impact;
      monthMap[key].endBal += row.endBal || 0;
    }
  }

  const keys = Object.keys(monthMap);
  keys.sort();
  const out: CfLineMonthRow[] = [];
  for (let i = 0; i < keys.length; i++) {
    const row = monthMap[keys[i]];
    const amount = round2(row.amount);
    const endBal = round2(row.endBal);
    if (Math.abs(amount) < 0.5) continue;
    out.push({
      key: keys[i],
      month: monthLabel(keys[i] + "-01"),
      amount: amount,
      endBal: endBal,
    });
  }
  return out;
}

/** Fallback when a line has GL numbers but no builder accounts (layout fixtures). */
export function accountsFromActivity(periods: GlPeriod[], glNums: string[]): CfLineAccount[] {
  const out: CfLineAccount[] = [];
  for (let i = 0; i < glNums.length; i++) {
    const glNum = String(glNums[i] || "").trim();
    if (!glNum) continue;
    const months = accountActivity(periods, glNum);
    if (!months.length) continue;
    let amount = 0;
    let end = 0;
    let begin = 0;
    for (let m = 0; m < months.length; m++) {
      amount += months[m].amount;
      end = months[m].endBal;
      if (m === 0) begin = months[m].endBal;
    }
    if (Math.abs(amount) < 0.5 && Math.abs(end) < 0.5) continue;
    out.push({
      glNum: glNum,
      glDesc: glNum,
      groupCode: "",
      groupDesc: "",
      amount: round2(amount),
      begin: round2(begin),
      end: round2(end),
    });
  }
  return out;
}

export function buildCashFlowLineDrill(
  statement: CashFlowStatement,
  periods: GlPeriod[],
  lineId: string
): CfLineDrill | null {
  const line = findCashFlowLine(statement, lineId);
  if (!line) return null;
  const accounts = (line.accounts || []).slice();
  const months = monthsForLineAccounts(periods, accounts, statement.asOf, statement.year);
  const accountsEmpty = !accounts.length;
  const monthsEmpty = !months.length;
  return {
    lineId: line.id,
    label: line.label,
    amount: line.amount,
    accounts: accounts,
    months: months,
    accountsEmpty: accountsEmpty,
    monthsEmpty: monthsEmpty,
    accountsEmptyMessage: CF_LINE_ACCOUNTS_EMPTY,
    monthsEmptyMessage: CF_LINE_MONTHS_EMPTY,
  };
}

/** Attach monthly activity onto each CF line. Accounts already come from the builder. */
export function attachCashFlowLineDrills(statement: CashFlowStatement, periods: GlPeriod[]): CashFlowStatement {
  const sections = (statement.sections || []).map(function (section) {
    const lines = (section.lines || []).map(function (line) {
      const accounts = line.accounts || [];
      return Object.assign({}, line, {
        accounts: accounts,
        months: monthsForLineAccounts(periods, accounts, statement.asOf, statement.year),
      });
    });
    return Object.assign({}, section, { lines: lines });
  });
  return Object.assign({}, statement, { sections: sections });
}

export function cashFlowActivityHref(glNum: string, querySuffix?: string, tenant?: string | null) {
  const params = new URLSearchParams(querySuffix && querySuffix.charAt(0) === "?" ? querySuffix.slice(1) : querySuffix || "");
  params.set("item", glNum);
  params.set("kind", "cf");
  const tag = String(tenant || "").trim();
  if (tag) params.set("tenant", tag);
  return "/gl-dash/cash-flow/activity?" + params.toString();
}
