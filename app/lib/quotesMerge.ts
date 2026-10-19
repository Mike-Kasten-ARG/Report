import {
  mergeTenantFilterCatalogs,
  type FilterCatalog,
  type FilterCatalogItem,
} from "./openOrderCombinedFilters";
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
  warehouses: FilterCatalog;
  writers: FilterCatalog;
  customers: FilterCatalog;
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
  warehouses: FilterCatalog;
  writers: FilterCatalog;
  customers: FilterCatalog;
};

function finalizeKpis(out: QuoteDashboardKpis): QuoteDashboardKpis {
  const total = out.quotes;
  out.gpPct = out.quoted > 0 ? (out.gp / out.quoted) * 100 : 0;
  out.fulfilledPct = total ? (out.converted / total) * 100 : 0;
  out.expiredPct = total ? (out.expired / total) * 100 : 0;
  out.openPct = total ? (out.open / total) * 100 : 0;
  return out;
}

function catalogStrings(list: FilterCatalog | undefined): string[] {
  const rows = Array.isArray(list) ? list : [];
  const out: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const item = rows[i];
    if (typeof item === "string") {
      const label = item.trim();
      if (label) out.push(label);
      continue;
    }
    const rec = item as FilterCatalogItem;
    const raw = String(rec && rec.value || "").trim();
    const sep = raw.indexOf(":") >= 0 ? raw.indexOf(":") : raw.indexOf("|");
    const code = sep > 0 ? raw.slice(sep + 1).trim() : String(rec && rec.label || "").trim();
    if (code) out.push(code);
  }
  return out;
}

export function mergeQuoteDashSlices(parts: QuoteDashSlice[]): QuoteDashSlice {
  const kpis = emptyQuoteDashboardKpis();
  const branches: QuoteDashBranch[] = [];
  const monthMap: Record<string, QuoteDashTimelinePoint> = {};
  const warehouseParts: Array<{ tag: string; items: string[] }> = [];
  const writerParts: Array<{ tag: string; items: string[] }> = [];
  const customerParts: Array<{ tag: string; items: string[] }> = [];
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
    warehouseParts.push({ tag: part.tag, items: catalogStrings(part.warehouses) });
    writerParts.push({ tag: part.tag, items: catalogStrings(part.writers) });
    customerParts.push({ tag: part.tag, items: catalogStrings(part.customers) });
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
    warehouses: mergeTenantFilterCatalogs(warehouseParts),
    writers: mergeTenantFilterCatalogs(writerParts),
    customers: mergeTenantFilterCatalogs(customerParts),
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
