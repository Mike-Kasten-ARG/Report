// @ts-nocheck
import {
  classifyGroup,
  monthKey,
  monthLabel,
  naturalBalance,
  type GlPeriod,
} from "./glLib";

export type CfRole =
  | "cash"
  | "income"
  | "depreciation"
  | "op_asset"
  | "op_liab"
  | "invest"
  | "finance"
  | "equity_skip"
  | "other";

export type CfLine = {
  id: string;
  label: string;
  hint: string;
  amount: number;
  begin: number;
  end: number;
  groups: { code: string; desc: string; amount: number }[];
};

export type CfSection = {
  id: "operating" | "investing" | "financing" | "other";
  title: string;
  total: number;
  lines: CfLine[];
};

export type CfWaterfallRow = {
  name: string;
  kind: "total" | "change";
  section: string;
  start: number;
  end: number;
  value: number;
};

export type CfMonthRow = {
  key: string;
  month: string;
  operating: number;
  investing: number;
  financing: number;
  other: number;
  net: number;
  endCash: number;
};

export type CashFlowStatement = {
  year: number;
  priorYear: number;
  asOf: string;
  asOfLabel: string;
  beginKey: string;
  beginLabel: string;
  beginCash: number;
  endCash: number;
  netChange: number;
  operating: number;
  investing: number;
  financing: number;
  other: number;
  netIncome: number;
  depreciation: number;
  ties: boolean;
  tieDiff: number;
  story: string;
  source: { label: string; amount: number } | null;
  use: { label: string; amount: number } | null;
  sections: CfSection[];
  waterfall: CfWaterfallRow[];
  monthly: CfMonthRow[];
  prior: {
    asOf: string;
    beginCash: number;
    endCash: number;
    netChange: number;
    operating: number;
    investing: number;
    financing: number;
    other: number;
  } | null;
};

type GroupAcc = {
  code: string;
  desc: string;
  role: CfRole;
  side: "debit" | "credit";
  statement: string;
  endBal: number;
  amount: number;
};

type MonthSnap = {
  key: string;
  cash: number;
  groups: Record<string, GroupAcc>;
};

function round2(n: number) {
  return Math.round((n || 0) * 100) / 100;
}

function compact(n: number) {
  const abs = Math.abs(n || 0);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1000000) return sign + "$" + (abs / 1000000).toFixed(2) + "M";
  if (abs >= 1000) return sign + "$" + (abs / 1000).toFixed(0) + "K";
  return sign + "$" + abs.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

function isDepreciation(code: string) {
  const c = String(code || "").toUpperCase();
  if (c.indexOf("BANKCC") >= 0) return false;
  return c.indexOf("DEPR") >= 0 || c.indexOf("AMORT") >= 0 || c.indexOf("ACCUM DEP") >= 0;
}

export function cashFlowRole(groupCode: string, statement: string): CfRole {
  const kind = classifyGroup(groupCode);
  const c = String(groupCode || "").trim().toUpperCase().replace(/\s+/g, " ");

  if (kind === "cash") return "cash";
  if (c.indexOf("UNDEP") >= 0 && statement !== "IS") return "cash";
  if ((c === "CASH" || c.indexOf("B CASH") === 0 || c.indexOf("BANK") >= 0) && statement !== "IS") {
    if (c.indexOf("FEE") < 0 && c.indexOf("CC") < 0) return "cash";
  }

  if (statement === "IS") {
    if (isDepreciation(c)) return "depreciation";
    return "income";
  }

  if (kind === "ar" || kind === "inv" || kind === "oca") return "op_asset";
  if (kind === "ap" || kind === "ccp" || kind === "custdep" || kind === "prliab" || kind === "rentpay" || kind === "accrexp") {
    return "op_liab";
  }
  if (kind === "ppe" || kind === "othast" || kind === "mkt") return "invest";
  if (kind === "np" || kind === "distrib" || kind === "owndrw" || kind === "opbaleq") return "finance";
  if (kind === "re") return "equity_skip";

  if (c === "B ADDPIC" || c === "ADDPIC") return "finance";
  if (c === "B STDEBT" || c === "STDEBT") return "finance";
  if (c === "B TAXPAY" || c === "TAXPAY") return "op_liab";
  if (c === "B OTHCURLI" || c === "OTHCURLI") return "op_liab";

  if (c.indexOf("B ") === 0 || statement === "BS") {
    if (c.indexOf("CASH") >= 0) return "cash";
    if (c.indexOf("RECEIV") >= 0 || /\bAR\b/.test(c)) return "op_asset";
    if (c.indexOf("INV") >= 0 && c.indexOf("INVEST") < 0) return "op_asset";
    if (c.indexOf("PREPAID") >= 0) return "op_asset";
    if (c.indexOf("PAYABLE") >= 0 || c.indexOf("ACCR") >= 0) return "op_liab";
    if (c.indexOf("PPE") >= 0 || c.indexOf("FIXED") >= 0 || c.indexOf("EQUIP") >= 0 || c.indexOf("VEHICLE") >= 0) {
      return "invest";
    }
    if (c.indexOf("INVEST") >= 0 || c.indexOf("SECUR") >= 0) return "invest";
    if (c.indexOf("NOTE") >= 0 || c.indexOf("LOAN") >= 0 || c.indexOf("DEBT") >= 0 || c.indexOf("MORT") >= 0) {
      return "finance";
    }
    if (c.indexOf("DIST") >= 0 || c.indexOf("DRAW") >= 0 || c.indexOf("DIVID") >= 0) return "finance";
    if (c.indexOf("EQUITY") >= 0 || c.indexOf("CAPITAL") >= 0 || c.indexOf("PIC") >= 0) return "finance";
    if (c.indexOf("RETAIN") >= 0) return "equity_skip";
    if (c.indexOf("PAY") >= 0 || c.indexOf("LIAB") >= 0 || c.indexOf("DEP") >= 0) return "op_liab";
    return "other";
  }
  return "other";
}

function lineMeta(role: CfRole, kind: string, code: string) {
  if (role === "income") return { id: "ni", section: "operating" as const, label: "Net income", hint: "P&L for this span (credits in, expenses out)" };
  if (role === "depreciation") {
    return { id: "dep", section: "operating" as const, label: "Depreciation add-back", hint: "Non-cash expense added back to operations" };
  }
  if (role === "op_asset") {
    if (kind === "ar") return { id: "ar", section: "operating" as const, label: "Accounts receivable", hint: "Increase in AR uses cash" };
    if (kind === "inv") return { id: "inv", section: "operating" as const, label: "Inventory", hint: "Increase in stock uses cash" };
    if (kind === "oca") return { id: "oca", section: "operating" as const, label: "Other current assets", hint: "Prepaids and other current assets" };
    return { id: "op_asset_other", section: "operating" as const, label: "Other operating assets", hint: "Working-capital assets" };
  }
  if (role === "op_liab") {
    if (kind === "ap") return { id: "ap", section: "operating" as const, label: "Accounts payable", hint: "Increase in AP provides cash" };
    if (kind === "ccp") return { id: "ccp", section: "operating" as const, label: "Credit cards", hint: "Card balances owed" };
    if (kind === "custdep") return { id: "custdep", section: "operating" as const, label: "Customer deposits", hint: "Cash in before the job ships" };
    if (kind === "prliab") return { id: "prliab", section: "operating" as const, label: "Payroll liabilities", hint: "Payroll withheld / accrued" };
    if (kind === "rentpay") return { id: "rentpay", section: "operating" as const, label: "Rent payable", hint: "Rent still on the books" };
    if (kind === "accrexp") return { id: "accrexp", section: "operating" as const, label: "Accrued expenses", hint: "Costs incurred, not yet paid" };
    if (code.indexOf("TAX") >= 0) return { id: "taxpay", section: "operating" as const, label: "Taxes payable", hint: "Tax still owed" };
    return { id: "op_liab_other", section: "operating" as const, label: "Other operating liabilities", hint: "Other current liabilities" };
  }
  if (role === "invest") {
    if (kind === "ppe") return { id: "ppe", section: "investing" as const, label: "Property & equipment", hint: "Net PPE. Depreciation is not split from capex unless a P&L dep group exists" };
    if (kind === "mkt") return { id: "mkt", section: "investing" as const, label: "Investments", hint: "Marketable securities and investments" };
    if (kind === "othast") return { id: "othast", section: "investing" as const, label: "Other assets", hint: "Long-term / other assets" };
    return { id: "invest_other", section: "investing" as const, label: "Other investing", hint: "Other asset purchases or sales" };
  }
  if (role === "finance") {
    if (kind === "np") return { id: "np", section: "financing" as const, label: "Notes & debt", hint: "Borrowing provides cash; paydown uses cash" };
    if (kind === "distrib") return { id: "distrib", section: "financing" as const, label: "Owner distributions", hint: "Cash taken out of the company" };
    if (kind === "owndrw") return { id: "owndrw", section: "financing" as const, label: "Owner draws", hint: "Owner withdrawals" };
    if (kind === "opbaleq") return { id: "opbaleq", section: "financing" as const, label: "Opening / contributed equity", hint: "Capital in" };
    if (code.indexOf("STDEBT") >= 0 || code.indexOf("DEBT") >= 0) {
      return { id: "stdebt", section: "financing" as const, label: "Short-term debt", hint: "Revolvers and short-term notes" };
    }
    if (code.indexOf("PIC") >= 0 || code.indexOf("CAPITAL") >= 0) {
      return { id: "capital", section: "financing" as const, label: "Capital contributions", hint: "Equity put in" };
    }
    return { id: "finance_other", section: "financing" as const, label: "Other financing", hint: "Other debt or equity" };
  }
  return { id: "other_" + code, section: "other" as const, label: code || "Other", hint: "Unclassified balance-sheet movement" };
}

function emptySnap(key: string): MonthSnap {
  return { key: key, cash: 0, groups: {} };
}

function yearOfKey(key: string) {
  return key ? parseInt(key.slice(0, 4), 10) : 0;
}

function monthOfKey(key: string) {
  return key && key.length >= 7 ? parseInt(key.slice(5, 7), 10) : 0;
}

function lastKeyOnOrBefore(keys: string[], bound: string) {
  let found = "";
  for (let i = 0; i < keys.length; i++) {
    if (keys[i] <= bound) found = keys[i];
  }
  return found;
}

function lastKeyInYear(keys: string[], year: number) {
  let found = "";
  for (let i = 0; i < keys.length; i++) {
    if (yearOfKey(keys[i]) === year) found = keys[i];
  }
  return found;
}

function buildSnaps(periods: GlPeriod[]) {
  const byKey: Record<string, MonthSnap> = {};
  for (let i = 0; i < periods.length; i++) {
    const row = periods[i];
    const key = monthKey(row.endDate);
    if (!key) continue;
    if (!byKey[key]) byKey[key] = emptySnap(key);
    const snap = byKey[key];
    const role = cashFlowRole(row.groupCode, row.statement);
    const side = naturalBalance(row.groupCode, row.statement);
    if (role === "cash" && row.statement === "BS") snap.cash += row.endBal;
    if (!snap.groups[row.groupCode]) {
      snap.groups[row.groupCode] = {
        code: row.groupCode,
        desc: row.groupDesc || row.groupCode,
        role: role,
        side: side,
        statement: row.statement,
        endBal: 0,
        amount: 0,
      };
    }
    const g = snap.groups[row.groupCode];
    if (row.statement === "BS") g.endBal += row.endBal;
    else g.amount += row.amount;
  }
  const keys = Object.keys(byKey);
  keys.sort();
  return { byKey: byKey, keys: keys };
}

function cashImpact(side: "debit" | "credit", delta: number) {
  return side === "credit" ? delta : -delta;
}

function addGroupDetail(line: CfLine, code: string, desc: string, amount: number) {
  if (!amount) return;
  let found = false;
  for (let i = 0; i < line.groups.length; i++) {
    if (line.groups[i].code === code) {
      line.groups[i].amount += amount;
      found = true;
      break;
    }
  }
  if (!found) line.groups.push({ code: code, desc: desc, amount: amount });
}

function statementForWindow(
  snaps: { byKey: Record<string, MonthSnap>; keys: string[] },
  year: number,
  throughKey: string,
  beginKey: string,
  niMode: "ytd" | "month" = "ytd"
): Omit<CashFlowStatement, "monthly" | "prior" | "story" | "source" | "use"> | null {
  const endSnap = snaps.byKey[throughKey];
  if (!endSnap) return null;
  const beginSnap = beginKey ? snaps.byKey[beginKey] : emptySnap(beginKey);
  const beginCash = beginSnap ? beginSnap.cash : 0;
  const endCash = endSnap.cash;

  const lines: Record<string, CfLine & { section: CfSection["id"] }> = {};
  function ensure(meta: { id: string; section: CfSection["id"]; label: string; hint: string }) {
    if (!lines[meta.id]) {
      lines[meta.id] = {
        id: meta.id,
        label: meta.label,
        hint: meta.hint,
        amount: 0,
        begin: 0,
        end: 0,
        groups: [],
        section: meta.section,
      };
    }
    return lines[meta.id];
  }

  let netIncome = 0;
  let depreciation = 0;

  for (let i = 0; i < snaps.keys.length; i++) {
    const key = snaps.keys[i];
    if (yearOfKey(key) !== year) continue;
    if (key > throughKey) continue;
    if (niMode === "month" && key !== throughKey) continue;
    const snap = snaps.byKey[key];
    const codes = Object.keys(snap.groups);
    for (let g = 0; g < codes.length; g++) {
      const acc = snap.groups[codes[g]];
      if (acc.statement === "BS") continue;
      const contrib = acc.side === "credit" ? acc.amount : -acc.amount;
      if (acc.role === "income" || acc.role === "depreciation") netIncome += contrib;
      if (acc.role === "depreciation") {
        const addBack = acc.side === "credit" ? -acc.amount : acc.amount;
        depreciation += addBack;
        const line = ensure(lineMeta("depreciation", classifyGroup(acc.code), acc.code));
        line.amount += addBack;
        addGroupDetail(line, acc.code, acc.desc, addBack);
      }
    }
  }

  const niLine = ensure(lineMeta("income", "sales", "PSI"));
  niLine.amount += netIncome;
  niLine.end = netIncome;

  const allCodes: string[] = [];
  const beginGroups = beginSnap ? beginSnap.groups : {};
  const endGroups = endSnap.groups;
  const beginCodes = Object.keys(beginGroups);
  const endCodes = Object.keys(endGroups);
  for (let i = 0; i < beginCodes.length; i++) if (allCodes.indexOf(beginCodes[i]) < 0) allCodes.push(beginCodes[i]);
  for (let i = 0; i < endCodes.length; i++) if (allCodes.indexOf(endCodes[i]) < 0) allCodes.push(endCodes[i]);

  for (let i = 0; i < allCodes.length; i++) {
    const code = allCodes[i];
    const endG = endGroups[code];
    const beginG = beginGroups[code];
    const sample = endG || beginG;
    if (!sample || sample.statement === "IS") continue;
    if (sample.role === "cash" || sample.role === "income" || sample.role === "depreciation" || sample.role === "equity_skip") {
      continue;
    }
    const beginBal = beginG ? beginG.endBal : 0;
    const endBal = endG ? endG.endBal : 0;
    const delta = endBal - beginBal;
    const impact = cashImpact(sample.side, delta);
    if (!impact && !beginBal && !endBal) continue;
    const meta = lineMeta(sample.role, classifyGroup(code), code);
    const line = ensure(meta);
    line.amount += impact;
    line.begin += beginBal;
    line.end += endBal;
    addGroupDetail(line, code, sample.desc, impact);
  }

  const sectionMap: Record<CfSection["id"], CfSection> = {
    operating: { id: "operating", title: "Cash from operations", total: 0, lines: [] },
    investing: { id: "investing", title: "Cash from investing", total: 0, lines: [] },
    financing: { id: "financing", title: "Cash from financing", total: 0, lines: [] },
    other: { id: "other", title: "Other / unclassified", total: 0, lines: [] },
  };

  const ids = Object.keys(lines);
  for (let i = 0; i < ids.length; i++) {
    const line = lines[ids[i]];
    line.amount = round2(line.amount);
    line.begin = round2(line.begin);
    line.end = round2(line.end);
    const keepCore = line.id === "ni" || line.id === "ar" || line.id === "inv" || line.id === "ap";
    if (!keepCore && Math.abs(line.amount) < 0.5) continue;
    sectionMap[line.section].lines.push(line);
    sectionMap[line.section].total += line.amount;
  }

  const order = ["ni", "dep", "ar", "inv", "oca", "op_asset_other", "ap", "ccp", "custdep", "prliab", "rentpay", "accrexp", "taxpay", "op_liab_other"];
  function sortLines(list: CfLine[]) {
    list.sort((a, b) => {
      const ia = order.indexOf(a.id);
      const ib = order.indexOf(b.id);
      if (ia >= 0 || ib >= 0) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
      return Math.abs(b.amount) - Math.abs(a.amount);
    });
  }
  sortLines(sectionMap.operating.lines);
  sortLines(sectionMap.investing.lines);
  sortLines(sectionMap.financing.lines);
  sortLines(sectionMap.other.lines);

  const operating = round2(sectionMap.operating.total);
  const investing = round2(sectionMap.investing.total);
  const financing = round2(sectionMap.financing.total);
  const other = round2(sectionMap.other.total);
  sectionMap.operating.total = operating;
  sectionMap.investing.total = investing;
  sectionMap.financing.total = financing;
  sectionMap.other.total = other;

  const netChange = round2(endCash - beginCash);
  const explained = round2(operating + investing + financing + other);
  const tieDiff = round2(netChange - explained);
  if (Math.abs(tieDiff) >= 0.5) {
    const plug = ensure({
      id: "plug",
      section: "other",
      label: "Reconciling items",
      hint: "Difference vs the change in cash (unmapped groups or P&L vs retained earnings)",
    });
    plug.amount = round2((plug.amount || 0) + tieDiff);
    if (sectionMap.other.lines.filter((l) => l.id === "plug").length === 0) {
      sectionMap.other.lines.push(plug);
    }
    sectionMap.other.total = round2(sectionMap.other.total + tieDiff);
  }

  const otherTotal = sectionMap.other.total;
  const sections: CfSection[] = [sectionMap.operating, sectionMap.investing, sectionMap.financing];
  if (Math.abs(otherTotal) >= 0.5 || sectionMap.other.lines.length) sections.push(sectionMap.other);

  const waterfall = buildWaterfall(beginCash, operating, investing, financing, otherTotal, endCash);

  return {
    year: year,
    priorYear: year - 1,
    asOf: throughKey,
    asOfLabel: monthLabel(throughKey + "-01"),
    beginKey: beginKey,
    beginLabel: beginKey ? monthLabel(beginKey + "-01") : "Start",
    beginCash: round2(beginCash),
    endCash: round2(endCash),
    netChange: netChange,
    operating: operating,
    investing: investing,
    financing: financing,
    other: otherTotal,
    netIncome: round2(netIncome),
    depreciation: round2(depreciation),
    ties: Math.abs(round2(endCash - (beginCash + operating + investing + financing + otherTotal))) < 1,
    tieDiff: round2(endCash - (beginCash + operating + investing + financing + otherTotal)),
    sections: sections,
    waterfall: waterfall,
  };
}

function buildWaterfall(
  begin: number,
  ops: number,
  inv: number,
  fin: number,
  other: number,
  end: number
): CfWaterfallRow[] {
  const rows: CfWaterfallRow[] = [];
  let cursor = begin;
  rows.push({ name: "Beginning cash", kind: "total", section: "cash", start: 0, end: begin, value: begin });
  function change(name: string, value: number, section: string) {
    if (section === "other" && Math.abs(value) < 0.5) return;
    const next = cursor + value;
    rows.push({
      name: name,
      kind: "change",
      section: section,
      start: cursor,
      end: next,
      value: value,
    });
    cursor = next;
  }
  change("Operations", ops, "operating");
  change("Investing", inv, "investing");
  change("Financing", fin, "financing");
  change("Other", other, "other");
  rows.push({ name: "Ending cash", kind: "total", section: "cash", start: 0, end: end, value: end });
  return rows;
}

function verb(n: number) {
  return n >= 0 ? "brought in" : "used";
}

function makeStory(s: {
  beginCash: number;
  endCash: number;
  operating: number;
  investing: number;
  financing: number;
}) {
  const direction = s.endCash >= s.beginCash ? "rose" : "fell";
  return (
    "Cash " +
    direction +
    " from " +
    compact(s.beginCash) +
    " to " +
    compact(s.endCash) +
    ". Operations " +
    verb(s.operating) +
    " " +
    compact(Math.abs(s.operating)) +
    ", investing " +
    verb(s.investing) +
    " " +
    compact(Math.abs(s.investing)) +
    ", and financing " +
    verb(s.financing) +
    " " +
    compact(Math.abs(s.financing)) +
    "."
  );
}

function pickDrivers(sections: CfSection[]) {
  let source: { label: string; amount: number } | null = null;
  let use: { label: string; amount: number } | null = null;
  for (let s = 0; s < sections.length; s++) {
    const lines = sections[s].lines;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.id === "plug") continue;
      if (line.amount > 0 && (!source || line.amount > source.amount)) {
        source = { label: line.label, amount: line.amount };
      }
      if (line.amount < 0 && (!use || line.amount < use.amount)) {
        use = { label: line.label, amount: line.amount };
      }
    }
  }
  return { source: source, use: use };
}

function monthlySeries(
  snaps: { byKey: Record<string, MonthSnap>; keys: string[] },
  throughKey: string
): CfMonthRow[] {
  const out: CfMonthRow[] = [];
  for (let i = 0; i < snaps.keys.length; i++) {
    const key = snaps.keys[i];
    if (key > throughKey) continue;
    const prevKey = i > 0 ? snaps.keys[i - 1] : "";
    if (!prevKey) continue;
    const y = yearOfKey(key);
    const built = statementForWindow(snaps, y, key, prevKey, "month");
    if (!built) continue;
    out.push({
      key: key,
      month: monthLabel(key + "-01"),
      operating: built.operating,
      investing: built.investing,
      financing: built.financing,
      other: built.other,
      net: built.netChange,
      endCash: built.endCash,
    });
  }
  if (out.length > 18) return out.slice(out.length - 18);
  return out;
}

export function buildCashFlowStatement(
  periods: GlPeriod[],
  year: number,
  month: number | null
): CashFlowStatement | null {
  const snaps = buildSnaps(periods);
  if (!snaps.keys.length) return null;

  let throughKey = lastKeyInYear(snaps.keys, year);
  if (month) {
    const bound = year + "-" + (month < 10 ? "0" + month : String(month));
    const inYear = lastKeyOnOrBefore(snaps.keys, bound);
    if (inYear && yearOfKey(inYear) === year) throughKey = inYear;
  }
  if (!throughKey) throughKey = snaps.keys[snaps.keys.length - 1];
  const resolvedYear = yearOfKey(throughKey) || year;
  const beginKey = lastKeyInYear(snaps.keys, resolvedYear - 1);

  const current = statementForWindow(snaps, resolvedYear, throughKey, beginKey);
  if (!current) return null;

  const throughMonth = monthOfKey(throughKey);
  const priorYear = resolvedYear - 1;
  const priorBound = priorYear + "-" + (throughMonth < 10 ? "0" + throughMonth : String(throughMonth));
  const priorThrough = lastKeyOnOrBefore(snaps.keys, priorBound);
  let prior: CashFlowStatement["prior"] = null;
  if (priorThrough && yearOfKey(priorThrough) === priorYear) {
    const priorBegin = lastKeyInYear(snaps.keys, priorYear - 1);
    const priorStmt = statementForWindow(snaps, priorYear, priorThrough, priorBegin);
    if (priorStmt) {
      prior = {
        asOf: priorStmt.asOf,
        beginCash: priorStmt.beginCash,
        endCash: priorStmt.endCash,
        netChange: priorStmt.netChange,
        operating: priorStmt.operating,
        investing: priorStmt.investing,
        financing: priorStmt.financing,
        other: priorStmt.other,
      };
    }
  }

  const drivers = pickDrivers(current.sections);
  return {
    ...current,
    year: resolvedYear,
    priorYear: priorYear,
    monthly: monthlySeries(snaps, throughKey),
    prior: prior,
    story: makeStory(current),
    source: drivers.source,
    use: drivers.use,
  };
}
