import { defaultPlLayout, finishMoney, type BuiltStatement, type StatementLineRow, type StatementMoney } from "../glStatement";
import { cashFlowCashRecon } from "../glCashFlow";
import { isGlWhatIfKind, roundMoney, roundPct, type WhatIfScenario } from "./apply";
import { whatIfLabel } from "./scenario";

const MAX_GM_PCT = 99;
const MIN_GM_PCT = -200;

const SALES_GROUPS: Record<string, boolean> = {
  PSI: true,
  REV: true,
  SALES: true,
};

function emptyMoney(): StatementMoney {
  return finishMoney(0, 0, 0, null, 0);
}

function addMoney(a: StatementMoney, b: StatementMoney, sign: number): StatementMoney {
  const budget =
    a.budget == null && b.budget == null ? null : (a.budget || 0) + (b.budget || 0) * sign;
  return finishMoney(
    a.current + b.current * sign,
    a.ytd + b.ytd * sign,
    a.priorYear + b.priorYear * sign,
    budget,
    (a.last12 || 0) + (b.last12 || 0) * sign
  );
}

function scaleActuals(money: StatementMoney, factor: number): StatementMoney {
  return finishMoney(
    roundMoney(money.current * factor),
    roundMoney(money.ytd * factor),
    money.priorYear,
    money.budget,
    roundMoney((money.last12 || 0) * factor)
  );
}

function hitBudgetMoney(money: StatementMoney): StatementMoney {
  if (money.budget == null) return money;
  const ytd = money.ytd;
  const factor = Math.abs(ytd) >= 0.005 ? money.budget / ytd : 1;
  return finishMoney(
    roundMoney(money.current * factor),
    roundMoney(money.budget),
    money.priorYear,
    money.budget,
    roundMoney((money.last12 || 0) * factor)
  );
}

function noteFor(scenario: WhatIfScenario) {
  return whatIfLabel(scenario) + ". These amounts are the what-if, not the original GL.";
}

function isLeaf(line: StatementLineRow) {
  return line && line.kind === "line";
}

function isProductSales(line: StatementLineRow) {
  if (!isLeaf(line)) return false;
  if (line.id === "sales-product") return true;
  return /product sales/i.test(String(line.label || ""));
}

function isOpexLeaf(line: StatementLineRow) {
  return isLeaf(line) && line.sectionId === "opex";
}

function isCosLeaf(line: StatementLineRow) {
  return isLeaf(line) && line.sectionId === "cos";
}

function ytdOf(line: StatementLineRow | undefined) {
  return line && line.money ? Number(line.money.ytd) || 0 : 0;
}

function findLine(lines: StatementLineRow[], id: string) {
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].id === id) return lines[i];
  }
  return null;
}

function clipGmPct(n: number) {
  if (n > MAX_GM_PCT) return MAX_GM_PCT;
  if (n < MIN_GM_PCT) return MIN_GM_PCT;
  return n;
}

function keepByLine(lines: StatementLineRow[], scenario: WhatIfScenario): Record<string, number> {
  const keep: Record<string, number> = {};
  if (scenario.kind === "gl-sales-pct") {
    const factor = 1 + scenario.amount / 100;
    for (let i = 0; i < lines.length; i++) {
      if (isProductSales(lines[i])) keep[lines[i].id] = factor < 0 ? 0 : factor;
    }
    return keep;
  }
  if (scenario.kind === "gl-opex-pct") {
    const factor = 1 + scenario.amount / 100;
    for (let i = 0; i < lines.length; i++) {
      if (isOpexLeaf(lines[i])) keep[lines[i].id] = factor < 0 ? 0 : factor;
    }
    return keep;
  }
  if (scenario.kind === "gl-largest-opex") {
    let best: StatementLineRow | null = null;
    for (let i = 0; i < lines.length; i++) {
      if (!isOpexLeaf(lines[i])) continue;
      if (!best || Math.abs(ytdOf(lines[i])) > Math.abs(ytdOf(best))) best = lines[i];
    }
    if (best) {
      const factor = 1 - Math.abs(scenario.amount) / 100;
      keep[best.id] = factor < 0 ? 0 : factor;
    }
    return keep;
  }
  if (scenario.kind === "gl-gm-points") {
    const netSales = findLine(lines, "net-sales");
    const totalCos = findLine(lines, "total-cos");
    let sales = ytdOf(netSales || undefined);
    let cos = ytdOf(totalCos || undefined);
    if (!netSales) {
      sales = 0;
      for (let i = 0; i < lines.length; i++) {
        if (isLeaf(lines[i]) && lines[i].sectionId === "revenue") sales += ytdOf(lines[i]);
      }
    }
    if (!totalCos) {
      cos = 0;
      for (let i = 0; i < lines.length; i++) {
        if (isCosLeaf(lines[i])) cos += ytdOf(lines[i]);
      }
    }
    if (Math.abs(sales) < 0.005) return keep;
    const actualPct = ((sales - cos) / sales) * 100;
    const target = clipGmPct(actualPct + scenario.amount);
    const newCos = sales * (1 - target / 100);
    const factor = Math.abs(cos) < 0.005 ? 1 : newCos / cos;
    for (let i = 0; i < lines.length; i++) {
      if (isCosLeaf(lines[i])) keep[lines[i].id] = factor;
    }
    return keep;
  }
  return keep;
}

function applyLineMoney(line: StatementLineRow, scenario: WhatIfScenario, keep: Record<string, number>) {
  if (!isLeaf(line)) return line.money;
  if (scenario.kind === "gl-hit-budget") return hitBudgetMoney(line.money);
  if (keep[line.id] == null || keep[line.id] === 1) return line.money;
  return scaleActuals(line.money, keep[line.id]);
}

function rebuildPl(data: BuiltStatement, scenario: WhatIfScenario): BuiltStatement {
  const lines = Array.isArray(data.lines) ? data.lines : [];
  const keep = keepByLine(lines, scenario);
  const byId: Record<string, StatementLineRow> = {};
  for (let i = 0; i < lines.length; i++) byId[lines[i].id] = lines[i];
  const computed: Record<string, StatementMoney> = {};
  const layout = defaultPlLayout();
  for (let i = 0; i < layout.lines.length; i++) {
    const def = layout.lines[i];
    const existing = byId[def.id];
    if (def.kind === "line") {
      computed[def.id] = existing ? applyLineMoney(existing, scenario, keep) : emptyMoney();
      continue;
    }
    if (def.kind !== "subtotal" && def.kind !== "total") {
      computed[def.id] = existing ? existing.money : emptyMoney();
      continue;
    }
    let money = emptyMoney();
    const ids = def.sumIds || [];
    for (let s = 0; s < ids.length; s++) {
      const id = ids[s];
      if (id === "neg-cos") money = addMoney(money, computed["total-cos"] || emptyMoney(), -1);
      else if (id === "neg-opex") money = addMoney(money, computed["total-opex"] || emptyMoney(), -1);
      else money = addMoney(money, computed[id] || emptyMoney(), 1);
    }
    computed[def.id] = money;
  }
  const nextLines = lines.map(function (line) {
    if (computed[line.id]) return Object.assign({}, line, { money: computed[line.id] });
    if (isLeaf(line)) return Object.assign({}, line, { money: applyLineMoney(line, scenario, keep) });
    return line;
  });
  const accounts = Array.isArray(data.accounts)
    ? data.accounts.map(function (row) {
        if (scenario.kind === "gl-hit-budget") {
          return Object.assign({}, row, { money: hitBudgetMoney(row.money) });
        }
        const factor = keep[row.lineId];
        if (factor == null || factor === 1) return row;
        return Object.assign({}, row, { money: scaleActuals(row.money, factor) });
      })
    : data.accounts;
  return Object.assign({}, data, {
    lines: nextLines,
    accounts: accounts,
    note: noteFor(scenario),
  });
}

export function restateGlStatement(data: any, scenario: WhatIfScenario) {
  if (!data || !isGlWhatIfKind(scenario.kind)) return data;
  if (data.kind !== "pl") return data;
  if (scenario.kind === "gl-cfo-pct") return data;
  return rebuildPl(data as BuiltStatement, scenario);
}

export function restateGlOverview(data: any, scenario: WhatIfScenario) {
  if (!data || !data.kpis || !isGlWhatIfKind(scenario.kind)) return data;
  const kpis = Object.assign({}, data.kpis);
  let compare = data.compare;
  if (scenario.kind === "gl-sales-pct" && kpis.netSales != null) {
    const factor = 1 + scenario.amount / 100;
    const nextFactor = factor < 0 ? 0 : factor;
    kpis.netSales = roundMoney(Number(kpis.netSales) * nextFactor);
    if (Array.isArray(compare)) {
      compare = compare.map(function (row: any) {
        const group = String(row.group || "").trim().toUpperCase();
        if (!SALES_GROUPS[group]) return row;
        return Object.assign({}, row, { ac: roundMoney(Number(row.ac) * nextFactor) });
      });
    }
  }
  if (scenario.kind === "gl-gm-points" && kpis.grossMarginPct != null) {
    kpis.grossMarginPct = roundPct(clipGmPct(Number(kpis.grossMarginPct) * 100 + scenario.amount)) / 100;
  }
  return Object.assign({}, data, { kpis: kpis, compare: compare, note: noteFor(scenario) });
}

export function restateGlRatios(data: any, scenario: WhatIfScenario) {
  if (!data || !isGlWhatIfKind(scenario.kind)) return data;
  if (scenario.kind === "gl-sales-pct" && data.netSales != null) {
    const factor = 1 + scenario.amount / 100;
    return Object.assign({}, data, {
      netSales: roundMoney(Number(data.netSales) * (factor < 0 ? 0 : factor)),
      note: noteFor(scenario),
    });
  }
  if (scenario.kind !== "gl-gm-points") return data;
  const cards = Array.isArray(data.cards)
    ? data.cards.map(function (row: any) {
        if (row.key !== "grossMarginPct" || row.value == null) return row;
        const value = roundPct(clipGmPct(Number(row.value) * 100 + scenario.amount)) / 100;
        const mom = row.prior != null ? value - Number(row.prior) : row.mom;
        return Object.assign({}, row, { value: value, mom: mom });
      })
    : data.cards;
  const trend = Array.isArray(data.trend)
    ? data.trend.map(function (row: any, idx: number) {
        if (idx !== data.trend.length - 1 || row.grossMarginPct == null) return row;
        return Object.assign({}, row, {
          grossMarginPct: roundPct(clipGmPct(Number(row.grossMarginPct) + scenario.amount)),
        });
      })
    : data.trend;
  return Object.assign({}, data, { cards: cards, trend: trend, note: noteFor(scenario) });
}

function scaleNum(n: number, factor: number) {
  return roundMoney(n * factor);
}

function scaleCompMoney(money: any, factor: number) {
  if (!money) return money;
  return {
    month: money.month == null ? null : scaleNum(Number(money.month) || 0, factor),
    quarter: money.quarter == null ? null : scaleNum(Number(money.quarter) || 0, factor),
    ytd: money.ytd == null ? null : scaleNum(Number(money.ytd) || 0, factor),
    priorYear: money.priorYear,
  };
}

export function restateGlCashFlow(data: any, scenario: WhatIfScenario) {
  if (!data || !isGlWhatIfKind(scenario.kind)) return data;
  if (scenario.kind !== "gl-cfo-pct") return data;
  const factor = 1 + scenario.amount / 100;
  const nextFactor = factor < 0 ? 0 : factor;
  const operating = scaleNum(Number(data.operating) || 0, nextFactor);
  const delta = operating - (Number(data.operating) || 0);
  const endCash = roundMoney((Number(data.endCash) || 0) + delta);
  const roll = cashFlowCashRecon(
    Number(data.beginCash) || 0,
    operating,
    Number(data.investing) || 0,
    Number(data.financing) || 0,
    endCash
  );
  const sections = Array.isArray(data.sections)
    ? data.sections.map(function (section: any) {
        if (!section || section.id !== "operating") return section;
        return Object.assign({}, section, {
          total: scaleNum(Number(section.total) || 0, nextFactor),
          lines: Array.isArray(section.lines)
            ? section.lines.map(function (line: any) {
                return Object.assign({}, line, { amount: scaleNum(Number(line.amount) || 0, nextFactor) });
              })
            : section.lines,
        });
      })
    : data.sections;
  const waterfall = Array.isArray(data.waterfall)
    ? data.waterfall.map(function (row: any) {
        if (!row) return row;
        if (row.section === "operating" && row.kind === "change") {
          return Object.assign({}, row, {
            end: roundMoney((Number(row.start) || 0) + operating),
            value: operating,
          });
        }
        if (row.name === "Ending cash" || (row.kind === "total" && row.section === "cash" && row.value === data.endCash)) {
          return Object.assign({}, row, { end: endCash, value: endCash });
        }
        return row;
      })
    : data.waterfall;
  const monthly = Array.isArray(data.monthly)
    ? data.monthly.map(function (row: any) {
        if (!row) return row;
        const nextOps = scaleNum(Number(row.operating) || 0, nextFactor);
        return Object.assign({}, row, {
          operating: nextOps,
          net: roundMoney((Number(row.net) || 0) + (nextOps - (Number(row.operating) || 0))),
        });
      })
    : data.monthly;
  const comparisons = data.comparisons
    ? Object.assign({}, data.comparisons, {
        lines: Array.isArray(data.comparisons.lines)
          ? data.comparisons.lines.map(function (line: any) {
              if (!line || line.sectionId !== "operating" || line.kind === "header") return line;
              return Object.assign({}, line, { money: scaleCompMoney(line.money, nextFactor) });
            })
          : data.comparisons.lines,
      })
    : data.comparisons;
  return Object.assign({}, data, {
    operating: operating,
    endCash: endCash,
    netChange: roundMoney((Number(data.netChange) || 0) + delta),
    periodActivity: roll.periodActivity,
    impliedEndCash: roll.impliedEndCash,
    ties: roll.ties,
    tieDiff: roll.tieDiff,
    recon: roll.recon,
    sections: sections,
    waterfall: waterfall,
    monthly: monthly,
    comparisons: comparisons,
    note: noteFor(scenario),
  });
}

export function restatesGlBook(scenario: WhatIfScenario) {
  return isGlWhatIfKind(scenario.kind);
}
