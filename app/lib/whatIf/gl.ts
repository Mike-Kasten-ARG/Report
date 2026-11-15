import { cashFlowCashRecon } from "../glCashFlow";
import {
  defaultBsLayout,
  defaultPlLayout,
  finishMoney,
  type BuiltStatement,
  type StatementLayout,
  type StatementLineRow,
  type StatementMoney,
} from "../glStatement";
import { isGlWhatIfKind, roundMoney, roundPct, type WhatIfScenario } from "./apply";
import { whatIfLabel } from "./scenario";

const MAX_GM_PCT = 99;
const MIN_GM_PCT = -200;

const SALES_GROUPS: Record<string, boolean> = {
  PSI: true,
  REV: true,
  SALES: true,
};

const PL_KINDS: Record<string, boolean> = {
  "gl-sales-pct": true,
  "gl-opex-pct": true,
  "gl-gm-points": true,
  "gl-top-opex": true,
  "gl-payroll-pct": true,
  "gl-cogs-pct": true,
  "gl-rev-gm": true,
  "gl-op-profit-amt": true,
};

const BS_KINDS: Record<string, boolean> = {
  "gl-ar-amt": true,
  "gl-inv-pct": true,
  "gl-debt-amt": true,
  "gl-capex-amt": true,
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

function shiftActuals(money: StatementMoney, delta: number): StatementMoney {
  return finishMoney(
    roundMoney(money.current + delta),
    roundMoney(money.ytd + delta),
    money.priorYear,
    money.budget,
    roundMoney((money.last12 || 0) + delta)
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

function isRevenueLeaf(line: StatementLineRow) {
  return isLeaf(line) && line.sectionId === "revenue";
}

function isOpexLeaf(line: StatementLineRow) {
  return isLeaf(line) && line.sectionId === "opex";
}

function isCosLeaf(line: StatementLineRow) {
  return isLeaf(line) && line.sectionId === "cos";
}

function isPayroll(line: StatementLineRow) {
  if (!isLeaf(line)) return false;
  if (line.id === "payroll") return true;
  return /payroll/i.test(String(line.label || ""));
}

function ytdOf(line: StatementLineRow | null | undefined) {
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

function clipFactor(n: number) {
  if (!Number.isFinite(n) || n < 0) return 0;
  return n;
}

function keepByLine(lines: StatementLineRow[], scenario: WhatIfScenario): Record<string, number> {
  const keep: Record<string, number> = {};
  if (scenario.kind === "gl-sales-pct") {
    const factor = clipFactor(1 + scenario.amount / 100);
    for (let i = 0; i < lines.length; i++) {
      if (isProductSales(lines[i])) keep[lines[i].id] = factor;
    }
    return keep;
  }
  if (scenario.kind === "gl-rev-gm") {
    const factor = clipFactor(1 + scenario.amount / 100);
    for (let i = 0; i < lines.length; i++) {
      if (isRevenueLeaf(lines[i]) || isCosLeaf(lines[i])) keep[lines[i].id] = factor;
    }
    return keep;
  }
  if (scenario.kind === "gl-opex-pct") {
    const factor = clipFactor(1 + scenario.amount / 100);
    for (let i = 0; i < lines.length; i++) {
      if (isOpexLeaf(lines[i])) keep[lines[i].id] = factor;
    }
    return keep;
  }
  if (scenario.kind === "gl-payroll-pct") {
    const factor = clipFactor(1 + scenario.amount / 100);
    for (let i = 0; i < lines.length; i++) {
      if (isPayroll(lines[i])) keep[lines[i].id] = factor;
    }
    return keep;
  }
  if (scenario.kind === "gl-cogs-pct") {
    const factor = clipFactor(1 + scenario.amount / 100);
    for (let i = 0; i < lines.length; i++) {
      if (isCosLeaf(lines[i])) keep[lines[i].id] = factor;
    }
    return keep;
  }
  if (scenario.kind === "gl-top-opex") {
    const opex: StatementLineRow[] = [];
    for (let i = 0; i < lines.length; i++) {
      if (isOpexLeaf(lines[i])) opex.push(lines[i]);
    }
    opex.sort(function (a, b) {
      return Math.abs(ytdOf(b)) - Math.abs(ytdOf(a));
    });
    const factor = clipFactor(1 - Math.abs(scenario.amount) / 100);
    const n = Math.min(5, opex.length);
    for (let i = 0; i < n; i++) keep[opex[i].id] = factor;
    return keep;
  }
  if (scenario.kind === "gl-op-profit-amt") {
    let opex = 0;
    for (let i = 0; i < lines.length; i++) {
      if (isOpexLeaf(lines[i])) opex += ytdOf(lines[i]);
    }
    if (opex <= 0) return keep;
    const take = Math.min(Math.abs(scenario.amount), opex);
    const factor = clipFactor(1 - take / opex);
    for (let i = 0; i < lines.length; i++) {
      if (isOpexLeaf(lines[i])) keep[lines[i].id] = factor;
    }
    return keep;
  }
  if (scenario.kind === "gl-gm-points") {
    const netSales = findLine(lines, "net-sales");
    const totalCos = findLine(lines, "total-cos");
    let sales = ytdOf(netSales);
    let cos = ytdOf(totalCos);
    if (!netSales) {
      sales = 0;
      for (let i = 0; i < lines.length; i++) {
        if (isRevenueLeaf(lines[i])) sales += ytdOf(lines[i]);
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

function bsDeltas(lines: StatementLineRow[], scenario: WhatIfScenario): Record<string, number> {
  const cash = Math.max(0, ytdOf(findLine(lines, "cash")));
  if (scenario.kind === "gl-ar-amt") {
    const ar = Math.max(0, ytdOf(findLine(lines, "ar")));
    const take = Math.min(Math.abs(scenario.amount), ar);
    return { ar: -take, cash: take };
  }
  if (scenario.kind === "gl-inv-pct") {
    const inv = ytdOf(findLine(lines, "inv"));
    const take = roundMoney(inv * (Math.abs(scenario.amount) / 100));
    return { inv: -take, cash: take };
  }
  if (scenario.kind === "gl-debt-amt") {
    const debt = Math.max(0, ytdOf(findLine(lines, "np")));
    const take = Math.min(Math.abs(scenario.amount), cash, debt);
    if (!take) return {};
    return { np: -take, cash: -take };
  }
  if (scenario.kind === "gl-capex-amt") {
    const take = Math.min(Math.abs(scenario.amount), cash);
    return { cash: -take, ppe: take };
  }
  return {};
}

function rebuildFromLayout(
  data: BuiltStatement,
  layout: StatementLayout,
  nextLeaf: (line: StatementLineRow) => StatementMoney
): BuiltStatement {
  const lines = Array.isArray(data.lines) ? data.lines : [];
  const byId: Record<string, StatementLineRow> = {};
  for (let i = 0; i < lines.length; i++) byId[lines[i].id] = lines[i];
  const computed: Record<string, StatementMoney> = {};
  for (let i = 0; i < layout.lines.length; i++) {
    const def = layout.lines[i];
    const existing = byId[def.id];
    if (def.kind === "line") {
      computed[def.id] = existing ? nextLeaf(existing) : emptyMoney();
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
    if (isLeaf(line)) return Object.assign({}, line, { money: nextLeaf(line) });
    return line;
  });
  return Object.assign({}, data, { lines: nextLines, note: "" });
}

function rebuildPl(data: BuiltStatement, scenario: WhatIfScenario): BuiltStatement {
  const lines = Array.isArray(data.lines) ? data.lines : [];
  const keep = keepByLine(lines, scenario);
  const next = rebuildFromLayout(data, defaultPlLayout(), function (line) {
    if (keep[line.id] == null || keep[line.id] === 1) return line.money;
    return scaleActuals(line.money, keep[line.id]);
  });
  const accounts = Array.isArray(data.accounts)
    ? data.accounts.map(function (row) {
        const factor = keep[row.lineId];
        if (factor == null || factor === 1) return row;
        return Object.assign({}, row, { money: scaleActuals(row.money, factor) });
      })
    : data.accounts;
  return Object.assign({}, next, { accounts: accounts, note: noteFor(scenario) });
}

function rebuildBs(data: BuiltStatement, scenario: WhatIfScenario): BuiltStatement {
  const lines = Array.isArray(data.lines) ? data.lines : [];
  const deltas = bsDeltas(lines, scenario);
  const next = rebuildFromLayout(data, defaultBsLayout(), function (line) {
    const delta = deltas[line.id];
    if (!delta) return line.money;
    return shiftActuals(line.money, delta);
  });
  return Object.assign({}, next, { note: noteFor(scenario) });
}

export function restateGlStatement(data: any, scenario: WhatIfScenario) {
  if (!data || !isGlWhatIfKind(scenario.kind)) return data;
  if (data.kind === "pl" && PL_KINDS[scenario.kind]) return rebuildPl(data as BuiltStatement, scenario);
  if (data.kind === "bs" && BS_KINDS[scenario.kind]) return rebuildBs(data as BuiltStatement, scenario);
  return data;
}

export function restateGlOverview(data: any, scenario: WhatIfScenario) {
  if (!data || !data.kpis || !isGlWhatIfKind(scenario.kind)) return data;
  const kpis = Object.assign({}, data.kpis);
  let compare = data.compare;
  if ((scenario.kind === "gl-sales-pct" || scenario.kind === "gl-rev-gm") && kpis.netSales != null) {
    const factor = clipFactor(1 + scenario.amount / 100);
    kpis.netSales = roundMoney(Number(kpis.netSales) * factor);
    if (Array.isArray(compare) && scenario.kind === "gl-sales-pct") {
      compare = compare.map(function (row: any) {
        const group = String(row.group || "")
          .trim()
          .toUpperCase();
        if (!SALES_GROUPS[group]) return row;
        return Object.assign({}, row, { ac: roundMoney(Number(row.ac) * factor) });
      });
    }
  }
  if (scenario.kind === "gl-gm-points" && kpis.grossMarginPct != null) {
    kpis.grossMarginPct = roundPct(clipGmPct(Number(kpis.grossMarginPct) * 100 + scenario.amount)) / 100;
  }
  if (scenario.kind === "gl-cogs-pct" && kpis.grossMarginPct != null) {
    const gm = Number(kpis.grossMarginPct);
    const cogsShare = 1 - gm;
    kpis.grossMarginPct = roundPct(clipGmPct((1 - cogsShare * (1 + scenario.amount / 100)) * 100)) / 100;
  }
  return Object.assign({}, data, { kpis: kpis, compare: compare, note: noteFor(scenario) });
}

function cardValue(cards: any[], key: string) {
  for (let i = 0; i < cards.length; i++) {
    if (cards[i] && cards[i].key === key) return cards[i].value;
  }
  return null;
}

function patchCard(cards: any[], key: string, value: number | null) {
  return cards.map(function (row) {
    if (!row || row.key !== key || value == null) return row;
    const mom = row.prior != null ? value - Number(row.prior) : row.mom;
    return Object.assign({}, row, { value: value, mom: mom });
  });
}

function ytdMonthsFromAsOf(asOf: unknown) {
  const key = String(asOf || "");
  const month = parseInt(key.slice(5, 7), 10);
  return month >= 1 && month <= 12 ? month : 12;
}

export function restateGlRatios(data: any, scenario: WhatIfScenario) {
  if (!data || !isGlWhatIfKind(scenario.kind)) return data;
  if (scenario.kind === "gl-sales-pct" || scenario.kind === "gl-rev-gm") {
    if (data.netSales == null) return data;
    const factor = clipFactor(1 + scenario.amount / 100);
    return Object.assign({}, data, {
      netSales: roundMoney(Number(data.netSales) * factor),
      note: noteFor(scenario),
    });
  }
  if (scenario.kind === "gl-gm-points") {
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

  let cards = Array.isArray(data.cards) ? data.cards.slice() : [];
  let cash = data.cash;
  let inventory = data.inventory;
  let currentAssets = data.currentAssets;
  const cl = Number(data.currentLiabilities);
  const hasCl = data.currentLiabilities != null && cl !== 0;

  if (scenario.kind === "gl-dso-days" || scenario.kind === "gl-ar-amt") {
    const dso = cardValue(cards, "dso");
    const months = ytdMonthsFromAsOf(data.asOf);
    const salesAnn = data.netSales != null ? (Number(data.netSales) * 12) / months : null;
    if (scenario.kind === "gl-dso-days" && dso != null) {
      const nextDso = Math.max(0, Number(dso) - Math.abs(scenario.amount));
      if (salesAnn && cash != null) {
        const oldAr = (Number(dso) / 365) * salesAnn;
        const newAr = (nextDso / 365) * salesAnn;
        cash = roundMoney(Number(cash) + (oldAr - newAr));
      }
      cards = patchCard(cards, "dso", roundPct(nextDso));
    }
    if (scenario.kind === "gl-ar-amt") {
      const take = Math.abs(scenario.amount);
      if (dso != null && salesAnn) {
        const oldAr = (Number(dso) / 365) * salesAnn;
        const newAr = Math.max(0, oldAr - take);
        const collected = oldAr - newAr;
        if (cash != null) cash = roundMoney(Number(cash) + collected);
        cards = patchCard(cards, "dso", salesAnn ? roundPct((newAr / salesAnn) * 365) : dso);
      } else if (cash != null) {
        cash = roundMoney(Number(cash) + take);
      }
    }
  }

  if (scenario.kind === "gl-dpo-days") {
    const dpo = cardValue(cards, "dpo");
    if (dpo != null) cards = patchCard(cards, "dpo", roundPct(Number(dpo) + Math.abs(scenario.amount)));
  }

  if (scenario.kind === "gl-inv-pct" && inventory != null) {
    const oldInv = Number(inventory);
    const nextInv = roundMoney(oldInv * clipFactor(1 - Math.abs(scenario.amount) / 100));
    const freed = oldInv - nextInv;
    inventory = nextInv;
    if (cash != null) cash = roundMoney(Number(cash) + freed);
    const dio = cardValue(cards, "dio");
    const turns = cardValue(cards, "inventoryTurnover");
    const gmroi = cardValue(cards, "gmroi");
    const invSales = cardValue(cards, "inventoryToSales");
    const ratio = oldInv ? nextInv / oldInv : 1;
    if (dio != null) cards = patchCard(cards, "dio", roundPct(Number(dio) * ratio));
    if (turns != null && ratio) cards = patchCard(cards, "inventoryTurnover", roundPct(Number(turns) / ratio));
    if (gmroi != null && ratio) cards = patchCard(cards, "gmroi", roundPct(Number(gmroi) / ratio));
    if (invSales != null) cards = patchCard(cards, "inventoryToSales", Number(invSales) * ratio);
  }

  if (scenario.kind === "gl-debt-amt" && cash != null) {
    const take = Math.min(Math.abs(scenario.amount), Math.max(0, Number(cash)));
    cash = roundMoney(Number(cash) - take);
    if (currentAssets != null) currentAssets = roundMoney(Number(currentAssets) - take);
  }
  if (scenario.kind === "gl-capex-amt" && cash != null) {
    const take = Math.min(Math.abs(scenario.amount), Math.max(0, Number(cash)));
    cash = roundMoney(Number(cash) - take);
    if (currentAssets != null) currentAssets = roundMoney(Number(currentAssets) - take);
  }

  if (cash != data.cash && cash != null) {
    const cashRatio = cardValue(cards, "cashRatio");
    if (hasCl) cards = patchCard(cards, "cashRatio", Number(cash) / cl);
    else if (cashRatio != null && data.cash) cards = patchCard(cards, "cashRatio", Number(cashRatio) * (Number(cash) / Number(data.cash)));
  }
  if (inventory != data.inventory && currentAssets != null && hasCl) {
    cards = patchCard(cards, "quickRatio", (Number(currentAssets) - Number(inventory || 0)) / cl);
  }
  if (currentAssets != data.currentAssets && currentAssets != null && hasCl) {
    cards = patchCard(cards, "currentRatio", Number(currentAssets) / cl);
    cards = patchCard(cards, "workingCapital", Number(currentAssets) - cl);
  }
  const dio = cardValue(cards, "dio");
  const dso = cardValue(cards, "dso");
  const dpo = cardValue(cards, "dpo");
  if (dio != null && dso != null && dpo != null) cards = patchCard(cards, "ccc", Number(dio) + Number(dso) - Number(dpo));

  return Object.assign({}, data, {
    cash: cash,
    inventory: inventory,
    currentAssets: currentAssets,
    cards: cards,
    note: noteFor(scenario),
  });
}

function nudgeCashFlow(data: any, scenario: WhatIfScenario, opsDelta: number, invDelta: number, finDelta: number) {
  const operating = roundMoney((Number(data.operating) || 0) + opsDelta);
  const investing = roundMoney((Number(data.investing) || 0) + invDelta);
  const financing = roundMoney((Number(data.financing) || 0) + finDelta);
  const endCash = roundMoney((Number(data.endCash) || 0) + opsDelta + invDelta + finDelta);
  const roll = cashFlowCashRecon(Number(data.beginCash) || 0, operating, investing, financing, endCash);
  const sections = Array.isArray(data.sections)
    ? data.sections.map(function (section: any) {
        if (!section) return section;
        if (section.id === "operating" && opsDelta) {
          return Object.assign({}, section, { total: roundMoney((Number(section.total) || 0) + opsDelta) });
        }
        if (section.id === "investing" && invDelta) {
          return Object.assign({}, section, { total: roundMoney((Number(section.total) || 0) + invDelta) });
        }
        if (section.id === "financing" && finDelta) {
          return Object.assign({}, section, { total: roundMoney((Number(section.total) || 0) + finDelta) });
        }
        return section;
      })
    : data.sections;
  const waterfall = Array.isArray(data.waterfall)
    ? data.waterfall.map(function (row: any) {
        if (!row) return row;
        if (row.section === "operating" && row.kind === "change") {
          return Object.assign({}, row, { end: roundMoney((Number(row.start) || 0) + operating), value: operating });
        }
        if (row.section === "investing" && row.kind === "change") {
          return Object.assign({}, row, { end: roundMoney((Number(row.start) || 0) + investing), value: investing });
        }
        if (row.section === "financing" && row.kind === "change") {
          return Object.assign({}, row, { end: roundMoney((Number(row.start) || 0) + financing), value: financing });
        }
        if (row.name === "Ending cash" || (row.kind === "total" && row.section === "cash")) {
          return Object.assign({}, row, { end: endCash, value: endCash });
        }
        return row;
      })
    : data.waterfall;
  return Object.assign({}, data, {
    operating: operating,
    investing: investing,
    financing: financing,
    endCash: endCash,
    netChange: roundMoney((Number(data.netChange) || 0) + opsDelta + invDelta + finDelta),
    periodActivity: roll.periodActivity,
    impliedEndCash: roll.impliedEndCash,
    ties: roll.ties,
    tieDiff: roll.tieDiff,
    recon: roll.recon,
    sections: sections,
    waterfall: waterfall,
    note: noteFor(scenario),
  });
}

export function restateGlCashFlow(data: any, scenario: WhatIfScenario) {
  if (!data || !isGlWhatIfKind(scenario.kind)) return data;
  if (scenario.kind === "gl-ar-amt") return nudgeCashFlow(data, scenario, Math.abs(scenario.amount), 0, 0);
  if (scenario.kind === "gl-debt-amt") return nudgeCashFlow(data, scenario, 0, 0, -Math.abs(scenario.amount));
  if (scenario.kind === "gl-capex-amt") return nudgeCashFlow(data, scenario, 0, -Math.abs(scenario.amount), 0);
  return data;
}

export function restatesGlBook(scenario: WhatIfScenario) {
  return isGlWhatIfKind(scenario.kind);
}
