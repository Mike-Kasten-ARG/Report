import { isArWhatIfKind, roundMoney, roundPct, type WhatIfScenario } from "./apply";
import { whatIfLabel } from "./scenario";

const OPEN_KINDS: Record<string, boolean> = {
  "ar-collect-pct": true,
  "ar-overdue-pct": true,
  "ar-top-overdue": true,
  "ar-largest-pct": true,
  "ar-overdue-share": true,
};

const PAID_KINDS: Record<string, boolean> = {
  "ar-ontime-pct": true,
  "ar-days-faster": true,
};

function noteFor(scenario: WhatIfScenario) {
  return whatIfLabel(scenario) + ". These amounts are the what-if, not the original AR.";
}

function clipPct(n: number) {
  if (n < 0) return 0;
  if (n > 100) return 100;
  return roundPct(n);
}

function overduePct(balance: number, overdueAmt: number) {
  return balance > 0 ? clipPct((overdueAmt / balance) * 100) : 0;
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

function recomputeOverduePct(rows: any[]) {
  let sum = 0;
  for (let i = 0; i < rows.length; i++) sum += Number(rows[i].total) || 0;
  return rows.map(function (row) {
    return Object.assign({}, row, { pct: sum > 0 ? roundPct((Number(row.total) / sum) * 100) : 0 });
  });
}

export function restateArOpen(data: any, scenario: WhatIfScenario) {
  if (!data || !data.kpis || !OPEN_KINDS[scenario.kind]) return data;
  const amount = Number(scenario.amount) || 0;
  const kpis = Object.assign({}, data.kpis);
  const balance = Number(kpis.balance) || 0;
  const overdueAmt = Number(kpis.overdueAmt) || 0;
  const discount = Number(kpis.discount) || 0;
  const overdueInvoices = Number(kpis.overdueInvoices) || 0;
  let overdue = Array.isArray(data.overdue) ? data.overdue.slice() : [];

  if (scenario.kind === "ar-collect-pct") {
    const factor = Math.max(0, 1 - amount / 100);
    kpis.balance = roundMoney(balance * factor);
    kpis.overdueAmt = roundMoney(overdueAmt * factor);
    kpis.discount = roundMoney(discount * factor);
    overdue = scaleOverdue(overdue, factor);
  } else if (scenario.kind === "ar-overdue-pct") {
    const factor = Math.max(0, 1 - amount / 100);
    const take = overdueAmt * (amount / 100);
    kpis.overdueAmt = roundMoney(overdueAmt - take);
    kpis.balance = roundMoney(Math.max(0, balance - take));
    kpis.overdueInvoices = Math.round(overdueInvoices * factor);
    overdue = scaleOverdue(overdue, factor);
  } else if (scenario.kind === "ar-top-overdue") {
    const n = Math.max(0, Math.min(Math.round(amount), overdue.length));
    let take = 0;
    let takeCount = 0;
    overdue = overdue.map(function (row: any, i: number) {
      if (i >= n) return Object.assign({}, row);
      take += Number(row.total) || 0;
      takeCount += Number(row.count) || 0;
      return Object.assign({}, row, { total: 0, count: 0, pct: 0 });
    });
    overdue = recomputeOverduePct(overdue);
    kpis.overdueAmt = roundMoney(Math.max(0, overdueAmt - take));
    kpis.balance = roundMoney(Math.max(0, balance - take));
    kpis.overdueInvoices = Math.max(0, overdueInvoices - takeCount);
  } else if (scenario.kind === "ar-largest-pct") {
    if (!overdue.length) {
      return Object.assign({}, data, { note: noteFor(scenario) });
    }
    const first = overdue[0];
    const firstTotal = Number(first.total) || 0;
    const firstCount = Number(first.count) || 0;
    const take = firstTotal * (amount / 100);
    const nextFirst = Object.assign({}, first, {
      total: roundMoney(firstTotal - take),
      count: Math.round(firstCount * (1 - amount / 100)),
    });
    overdue = [nextFirst].concat(overdue.slice(1));
    overdue = recomputeOverduePct(overdue);
    kpis.overdueAmt = roundMoney(Math.max(0, overdueAmt - take));
    kpis.balance = roundMoney(Math.max(0, balance - take));
    kpis.overdueInvoices = Math.max(0, overdueInvoices - (firstCount - nextFirst.count));
  } else if (scenario.kind === "ar-overdue-share") {
    const target = clipPct(amount);
    const denom = 1 - target / 100;
    if (denom <= 0 || balance <= 0 || overduePct(balance, overdueAmt) <= target) {
      kpis.overduePct = overduePct(kpis.balance, kpis.overdueAmt);
      return Object.assign({}, data, { kpis: kpis, note: noteFor(scenario) });
    }
    const take = (overdueAmt - (target / 100) * balance) / denom;
    const factor = overdueAmt > 0 ? Math.max(0, (overdueAmt - take) / overdueAmt) : 1;
    kpis.overdueAmt = roundMoney(overdueAmt - take);
    kpis.balance = roundMoney(Math.max(0, balance - take));
    kpis.overdueInvoices = Math.round(overdueInvoices * factor);
    overdue = scaleOverdue(overdue, factor);
  }

  kpis.overduePct = overduePct(kpis.balance, kpis.overdueAmt);
  return Object.assign({}, data, { kpis: kpis, overdue: overdue, note: noteFor(scenario) });
}

export function restateArPaid(data: any, scenario: WhatIfScenario) {
  if (!data || !data.kpis || !PAID_KINDS[scenario.kind]) return data;
  const amount = Number(scenario.amount) || 0;
  const kpis = Object.assign({}, data.kpis);
  if (scenario.kind === "ar-ontime-pct") {
    kpis.onTimePct = clipPct(amount);
  } else if (scenario.kind === "ar-days-faster") {
    kpis.dpo = roundPct(Math.max(0, (Number(kpis.dpo) || 0) - amount));
  }
  return Object.assign({}, data, { kpis: kpis, note: noteFor(scenario) });
}

export function restatesArBook(scenario: WhatIfScenario) {
  return isArWhatIfKind(scenario.kind);
}
