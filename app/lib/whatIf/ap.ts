import { isApWhatIfKind, roundMoney, roundPct, type WhatIfScenario } from "./apply";
import { whatIfLabel } from "./scenario";

const OPEN_KINDS: Record<string, boolean> = {
  "ap-pay-pct": true,
  "ap-overdue-pay": true,
  "ap-discount-capture": true,
  "ap-discount-pct": true,
};

const PAID_KINDS: Record<string, boolean> = {
  "ap-dpo-days": true,
  "ap-dpo-target": true,
};

function noteFor(scenario: WhatIfScenario) {
  return whatIfLabel(scenario) + ". These amounts are the what-if, not the original AP.";
}

function clipPct(n: number) {
  if (n < 0) return 0;
  if (n > 100) return 100;
  return roundPct(n);
}

function overduePct(balance: number, overdueAmt: number) {
  return balance > 0 ? clipPct((overdueAmt / balance) * 100) : 0;
}

function scaleMoneyRows(rows: any[], factor: number, key: string) {
  if (!Array.isArray(rows)) return rows;
  return rows.map(function (row) {
    const next = Object.assign({}, row);
    next[key] = roundMoney((Number(row[key]) || 0) * factor);
    return next;
  });
}

function scaleOverdue(rows: any[], factor: number) {
  const next = Array.isArray(rows)
    ? rows.map(function (row) {
        const total = roundMoney((Number(row.total) || 0) * factor);
        const count = Math.round((Number(row.count) || 0) * factor);
        return Object.assign({}, row, { total: total, count: count });
      })
    : [];
  let sum = 0;
  for (let i = 0; i < next.length; i++) sum += Number(next[i].total) || 0;
  return next.map(function (row) {
    return Object.assign({}, row, { pct: sum > 0 ? roundPct((Number(row.total) / sum) * 100) : 0 });
  });
}

export function restateApOpen(data: any, scenario: WhatIfScenario) {
  if (!data || !data.kpis || !OPEN_KINDS[scenario.kind]) return data;
  const amount = Number(scenario.amount) || 0;
  const kpis = Object.assign({}, data.kpis);
  const balance = Number(kpis.balance) || 0;
  const overdueAmt = Number(kpis.overdueAmt) || 0;
  const discount = Number(kpis.discount) || 0;
  const overdueInvoices = Number(kpis.overdueInvoices) || 0;
  let overdue = Array.isArray(data.overdue) ? data.overdue.slice() : [];
  let aging = Array.isArray(data.aging) ? data.aging.slice() : data.aging;
  let discounts = Array.isArray(data.discounts) ? data.discounts.slice() : data.discounts;

  if (scenario.kind === "ap-pay-pct") {
    const factor = Math.max(0, 1 - amount / 100);
    kpis.balance = roundMoney(balance * factor);
    kpis.overdueAmt = roundMoney(overdueAmt * factor);
    kpis.discount = roundMoney(discount * factor);
    overdue = scaleOverdue(overdue, factor);
    aging = scaleMoneyRows(aging, factor, "value");
    discounts = scaleMoneyRows(discounts, factor, "value");
  } else if (scenario.kind === "ap-overdue-pay") {
    const factor = Math.max(0, 1 - amount / 100);
    const take = overdueAmt * (amount / 100);
    kpis.overdueAmt = roundMoney(overdueAmt - take);
    kpis.balance = roundMoney(Math.max(0, balance - take));
    kpis.overdueInvoices = Math.round(overdueInvoices * factor);
    overdue = scaleOverdue(overdue, factor);
    aging = scaleMoneyRows(aging, kpis.balance / (balance || 1), "value");
  } else if (scenario.kind === "ap-discount-capture") {
    const factor = amount / 100;
    kpis.discount = roundMoney(discount * factor);
    discounts = scaleMoneyRows(discounts, factor, "value");
  } else if (scenario.kind === "ap-discount-pct") {
    const factor = Math.max(0, 1 - amount / 100);
    kpis.discount = roundMoney(discount * factor);
    discounts = scaleMoneyRows(discounts, factor, "value");
  }

  kpis.overduePct = overduePct(kpis.balance, kpis.overdueAmt);
  return Object.assign({}, data, {
    kpis: kpis,
    overdue: overdue,
    aging: aging,
    discounts: discounts,
    note: noteFor(scenario),
  });
}

export function restateApPaid(data: any, scenario: WhatIfScenario) {
  if (!data || !data.kpis || !PAID_KINDS[scenario.kind]) return data;
  const amount = Number(scenario.amount) || 0;
  const kpis = Object.assign({}, data.kpis);
  if (scenario.kind === "ap-dpo-days") {
    kpis.dso = roundPct(Math.max(0, (Number(kpis.dso) || 0) + amount));
  } else if (scenario.kind === "ap-dpo-target") {
    kpis.dso = roundPct(Math.max(0, amount));
  }
  return Object.assign({}, data, { kpis: kpis, note: noteFor(scenario) });
}

export function restatesApBook(scenario: WhatIfScenario) {
  return isApWhatIfKind(scenario.kind);
}
