import { num } from "./openOrderQuery";
import {
  emptyQuoteDashboardKpis,
  type QuoteDashboardKpis,
} from "./quoteDashboardStatus";

export type QuoteDashBranch = { label: string; value: number; tenant?: string };

export type QuoteDashTimelinePoint = {
  month: string;
  quotes: number;
  converted: number;
};

export type QuoteDashSlice = {
  tag: string;
  kpis: QuoteDashboardKpis;
  branches: QuoteDashBranch[];
  timeline: QuoteDashTimelinePoint[];
  warehouses: string[];
  writers: string[];
  customers: string[];
};

export type QuoteDashJson = {
  kpis: {
    quoted: number;
    gp: number;
    gpPct: number;
    quotes: number;
    fulfilledPct: number;
    expiredPct: number;
    openPct: number;
    openQuoted: number;
    openQuotes: number;
    openGp: number;
  };
  conversion: { label: string; value: number }[];
  branches: QuoteDashBranch[];
  timeline: { month: string; pct: number; quotes: number; converted: number }[];
  avgPct: number;
  warehouses: string[];
  writers: string[];
  customers: string[];
};

function finalizeKpis(out: QuoteDashboardKpis): QuoteDashboardKpis {
  const total = out.quotes;
  out.gpPct = out.quoted > 0 ? (out.gp / out.quoted) * 100 : 0;
  out.fulfilledPct = total ? (out.converted / total) * 100 : 0;
  out.expiredPct = total ? (out.expired / total) * 100 : 0;
  out.openPct = total ? (out.open / total) * 100 : 0;
  return out;
}

function uniqueLabels(lists: string[][]): string[] {
  const seen: Record<string, boolean> = {};
  const out: string[] = [];
  for (let i = 0; i < lists.length; i++) {
    const list = lists[i] || [];
    for (let j = 0; j < list.length; j++) {
      const label = String(list[j] || "").trim();
      if (!label || seen[label]) continue;
      seen[label] = true;
      out.push(label);
    }
  }
  out.sort();
  return out;
}

export function mergeQuoteDashSlices(parts: QuoteDashSlice[]): QuoteDashSlice {
  const kpis = emptyQuoteDashboardKpis();
  const branches: QuoteDashBranch[] = [];
  const monthMap: Record<string, QuoteDashTimelinePoint> = {};
  const warehouses: string[][] = [];
  const writers: string[][] = [];
  const customers: string[][] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    kpis.quoted += num(part.kpis.quoted);
    kpis.gp += num(part.kpis.gp);
    kpis.quotes += num(part.kpis.quotes);
    kpis.converted += num(part.kpis.converted);
    kpis.expired += num(part.kpis.expired);
    kpis.open += num(part.kpis.open);
    kpis.openQuoted += num(part.kpis.openQuoted);
    kpis.openQuotes += num(part.kpis.openQuotes);
    kpis.openGp += num(part.kpis.openGp);
    for (let b = 0; b < part.branches.length; b++) {
      const row = part.branches[b];
      branches.push({ label: row.label, value: row.value, tenant: part.tag });
    }
    for (let t = 0; t < part.timeline.length; t++) {
      const row = part.timeline[t];
      const month = String(row.month || "");
      if (!month) continue;
      if (!monthMap[month]) monthMap[month] = { month: month, quotes: 0, converted: 0 };
      monthMap[month].quotes += num(row.quotes);
      monthMap[month].converted += num(row.converted);
    }
    warehouses.push(part.warehouses);
    writers.push(part.writers);
    customers.push(part.customers);
  }
  branches.sort(function (a, b) {
    return b.value - a.value;
  });
  const timeline = Object.keys(monthMap)
    .sort()
    .map(function (month) {
      return monthMap[month];
    });
  return {
    tag: "all",
    kpis: finalizeKpis(kpis),
    branches: branches,
    timeline: timeline,
    warehouses: uniqueLabels(warehouses),
    writers: uniqueLabels(writers),
    customers: uniqueLabels(customers),
  };
}

export function presentQuoteDash(slice: QuoteDashSlice, combined: boolean): QuoteDashJson {
  const kpis = slice.kpis;
  const conversion = [
    { label: "Converted", value: kpis.converted },
    { label: "Expired", value: kpis.expired },
    { label: "Open", value: kpis.open },
  ].filter(function (row) {
    return row.value > 0;
  });
  const timeline = slice.timeline.map(function (row) {
    return {
      month: row.month,
      pct: row.quotes ? (row.converted / row.quotes) * 100 : 0,
      quotes: row.quotes,
      converted: row.converted,
    };
  });
  const avgPct =
    timeline.length > 0
      ? timeline.reduce(function (sum, row) {
          return sum + row.pct;
        }, 0) / timeline.length
      : kpis.fulfilledPct;
  const branches = slice.branches.map(function (row) {
    const base: QuoteDashBranch = { label: row.label, value: row.value };
    if (combined && (row.tenant || slice.tag)) {
      return Object.assign(base, { tenant: row.tenant || slice.tag });
    }
    return base;
  });
  return {
    kpis: {
      quoted: kpis.quoted,
      gp: kpis.gp,
      gpPct: kpis.gpPct,
      quotes: kpis.quotes,
      fulfilledPct: kpis.fulfilledPct,
      expiredPct: kpis.expiredPct,
      openPct: kpis.openPct,
      openQuoted: kpis.openQuoted,
      openQuotes: kpis.openQuotes,
      openGp: kpis.openGp,
    },
    conversion: conversion,
    branches: branches,
    timeline: timeline,
    avgPct: avgPct,
    warehouses: slice.warehouses,
    writers: slice.writers,
    customers: slice.customers,
  };
}
