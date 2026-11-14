import {
  applyWhatIf,
  isOpenOrderWhatIfKind,
  isQuoteWhatIfKind,
  roundMoney,
  scaleMoney,
  type WhatIfScenario,
} from "./apply";

export type OpenOrderMix = {
  topCustomer?: string;
  topCustomerSales?: number;
  highMarginSales?: number;
  highMarginGp?: number;
};

const AGE_SHIFT: Record<string, string> = {
  "0-30": "31-60",
  "31-60": "61-90",
  "61-90": "91-150",
  "91-150": "150+",
  "150+": "150+",
};

export function openOrderAgeBucket(label: string) {
  const text = String(label || "");
  if (/150\+/.test(text)) return "150+";
  const match = /(\d+)\s*-\s*(\d+)/.exec(text);
  if (!match) return "Unknown";
  return match[1] + "-" + match[2];
}

/** Share of a bucket that is still open after clearing ages older than `days`. */
export function openOrderAgeKeep(label: string, days: number) {
  const bucket = openOrderAgeBucket(label);
  if (bucket === "Unknown") return 1;
  if (bucket === "150+") return days >= 151 ? 1 : 0;
  const match = /^(\d+)-(\d+)$/.exec(bucket);
  if (!match) return 1;
  const lo = Number(match[1]);
  const hi = Number(match[2]);
  if (hi <= days) return 1;
  if (lo > days) return 0;
  return (days - lo + 1) / (hi - lo + 1);
}

function clipKeep(n: number) {
  if (!Number.isFinite(n) || n < 0) return 0;
  return n > 1 ? 1 : n;
}

function statusOf(row: { label?: string; status?: string }) {
  return String(row.status || row.label || "");
}

function isBackOrder(row: { label?: string; status?: string; qtyBo?: number }) {
  if (Number(row.qtyBo) > 0) return true;
  return /back\s*order/i.test(statusOf(row));
}

function isShippable(row: { label?: string; status?: string; qtyBo?: number }) {
  if (isBackOrder(row)) return false;
  return /shippable/i.test(statusOf(row));
}

function moneyOf(row: any, keys: string[]) {
  for (let i = 0; i < keys.length; i++) {
    if (row && row[keys[i]] != null) return Number(row[keys[i]]) || 0;
  }
  return 0;
}

export function openOrderStatusKeep(row: { label?: string; status?: string; qtyBo?: number }, scenario: WhatIfScenario) {
  const kind = scenario.kind;
  if (kind === "oo-cancel-bo") return isBackOrder(row) ? clipKeep(1 - scenario.amount / 100) : 1;
  if (kind === "oo-ship-shippable") return isShippable(row) ? 0 : 1;
  if (kind === "oo-warehouse-capacity") return 1;
  if (kind === "oo-supplier-delay") return 1;
  return 1;
}

export function openOrderRowKeep(
  row: any,
  scenario: WhatIfScenario,
  mix?: OpenOrderMix | null
) {
  const kind = scenario.kind;
  if (kind === "oo-clear-older") return openOrderAgeKeep(row.age || row.age_bucket || row.label, scenario.amount);
  if (kind === "oo-cancel-bo" || kind === "oo-ship-shippable") return openOrderStatusKeep(row, scenario);
  if (kind === "oo-lose-largest") {
    const needle = String((mix && mix.topCustomer) || "").trim().toLowerCase();
    if (!needle) return 1;
    const cust = String(row.customer || row.cust || row.custNum || row.name || "").trim().toLowerCase();
    return cust && (cust === needle || needle.indexOf(cust) >= 0 || cust.indexOf(needle) >= 0) ? 0 : 1;
  }
  if (kind === "oo-prioritize-margin") {
    const sales = moneyOf(row, ["openMdse", "sales", "orderAmt"]);
    const gp = Number(row.gp) || 0;
    const house = Number(row.houseGpPct);
    if (sales > 0 && Number.isFinite(house) && gp / sales >= house) return 0;
    return 1;
  }
  return 1;
}

function weightedKeep(
  rows: any[] | undefined,
  scenario: WhatIfScenario,
  mix: OpenOrderMix | null | undefined,
  countKey: string,
  moneyKey: string
) {
  const list = Array.isArray(rows) ? rows : [];
  let money = 0;
  let keptMoney = 0;
  let count = 0;
  let keptCount = 0;
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    const keep = openOrderRowKeep(row, scenario, mix);
    const m = Number(row[moneyKey] != null ? row[moneyKey] : row.sales) || 0;
    const n = Number(row[countKey] != null ? row[countKey] : row.value) || 0;
    money += m;
    keptMoney += m * keep;
    count += n;
    keptCount += n * keep;
  }
  return {
    moneyKeep: money ? clipKeep(keptMoney / money) : 1,
    countKeep: count ? clipKeep(keptCount / count) : 1,
  };
}

function scaleCount(n: number, keep: number) {
  return Math.round((Number(n) || 0) * keep);
}

function applyCostPct(sales: number, gp: number, scenario: WhatIfScenario) {
  const next = applyWhatIf(sales, gp, scenario);
  return { sales: roundMoney(sales), gp: next.gp };
}

function mixFromPayload(data: any, mix?: OpenOrderMix | null): OpenOrderMix {
  const top = data && data.topCustomer;
  return {
    topCustomer: (mix && mix.topCustomer) || (top && (top.cust || top.name || top.label || top.customer)) || "",
    topCustomerSales: (mix && mix.topCustomerSales) || (top && Number(top.sales)) || 0,
    highMarginSales: (mix && mix.highMarginSales) || Number(data && data.marginHigh && data.marginHigh.sales) || 0,
    highMarginGp: (mix && mix.highMarginGp) || Number(data && data.marginHigh && data.marginHigh.gp) || 0,
  };
}

function withGp(
  keep: { moneyKeep: number; countKeep: number },
  gpKeep?: number
): { moneyKeep: number; countKeep: number; gpKeep?: number } {
  return { moneyKeep: keep.moneyKeep, countKeep: keep.countKeep, gpKeep: gpKeep };
}

function overallKeep(data: any, scenario: WhatIfScenario, mix: OpenOrderMix): {
  moneyKeep: number;
  countKeep: number;
  gpKeep?: number;
} {
  const kind = scenario.kind;
  const sales = Number(data && data.kpis && data.kpis.sales) || 0;
  const gp = Number(data && data.kpis && data.kpis.gp) || 0;
  if (kind === "oo-clear-older") return withGp(weightedKeep(data.aging, scenario, mix, "value", "sales"));
  if (kind === "oo-cancel-bo" || kind === "oo-ship-shippable") {
    return withGp(weightedKeep(data.status, scenario, mix, "value", "sales"));
  }
  if (kind === "oo-lose-largest") {
    const top = Number(mix.topCustomerSales) || 0;
    const keep = sales && top ? clipKeep(1 - top / sales) : 1;
    return { moneyKeep: keep, countKeep: keep };
  }
  if (kind === "oo-prioritize-margin") {
    const high = Number(mix.highMarginSales) || 0;
    const highGp = Number(mix.highMarginGp) || 0;
    return {
      moneyKeep: sales && high ? clipKeep(1 - high / sales) : 1,
      countKeep: 1,
      gpKeep: gp && highGp ? clipKeep(1 - highGp / gp) : undefined,
    };
  }
  if (kind === "oo-warehouse-capacity" || kind === "oo-supplier-delay") {
    return { moneyKeep: 1, countKeep: 1 };
  }
  if (kind === "cost-pct") {
    const next = applyCostPct(sales, gp, scenario);
    return { moneyKeep: 1, countKeep: 1, gpKeep: gp ? next.gp / gp : 1 };
  }
  return { moneyKeep: 1, countKeep: 1 };
}

function remapStatus(rows: any[], scenario: WhatIfScenario, mix: OpenOrderMix) {
  const list = Array.isArray(rows) ? rows : [];
  if (scenario.kind === "oo-warehouse-capacity") {
    let shippable: any = null;
    let boCount = 0;
    let boSales = 0;
    const out: any[] = [];
    for (let i = 0; i < list.length; i++) {
      const row = list[i];
      if (isBackOrder(row)) {
        boCount += Number(row.value) || 0;
        boSales += Number(row.sales) || 0;
        continue;
      }
      shippable = Object.assign({}, row);
      out.push(shippable);
    }
    if (shippable) {
      shippable.value = (Number(shippable.value) || 0) + boCount;
      if (shippable.sales != null) shippable.sales = (Number(shippable.sales) || 0) + boSales;
    } else if (boCount || boSales) {
      out.push({ label: "Shippable", value: boCount, sales: boSales });
    }
    return out;
  }
  if (scenario.kind === "oo-supplier-delay") {
    let bo: any = null;
    let shipCount = 0;
    let shipSales = 0;
    const out: any[] = [];
    for (let i = 0; i < list.length; i++) {
      const row = list[i];
      if (isShippable(row)) {
        shipCount += Number(row.value) || 0;
        shipSales += Number(row.sales) || 0;
        continue;
      }
      bo = Object.assign({}, row);
      out.push(bo);
    }
    if (bo) {
      bo.value = (Number(bo.value) || 0) + shipCount;
      if (bo.sales != null) bo.sales = (Number(bo.sales) || 0) + shipSales;
    } else if (shipCount || shipSales) {
      out.push({ label: "Back Order", value: shipCount, sales: shipSales });
    }
    return out;
  }
  return list
    .map(function (row) {
      const keep = openOrderRowKeep(row, scenario, mix);
      if (!keep) return null;
      const next = Object.assign({}, row, { value: scaleCount(row.value, keep) });
      if (row.sales != null) next.sales = scaleMoney(Number(row.sales) || 0, keep);
      if (row.gp != null) next.gp = scaleMoney(Number(row.gp) || 0, keep);
      return next;
    })
    .filter(Boolean);
}

function remapAging(rows: any[], scenario: WhatIfScenario, mix: OpenOrderMix) {
  const list = Array.isArray(rows) ? rows : [];
  if (scenario.kind === "oo-supplier-delay") {
    const shifted: Record<string, { label: string; value: number; sales: number; gp: number }> = {};
    for (let i = 0; i < list.length; i++) {
      const row = list[i];
      const bucket = openOrderAgeBucket(row.label);
      const dest = AGE_SHIFT[bucket] || bucket;
      const label = dest === "Unknown" ? row.label : dest + " Days";
      if (!shifted[dest]) shifted[dest] = { label: label, value: 0, sales: 0, gp: 0 };
      shifted[dest].value += Number(row.value) || 0;
      shifted[dest].sales += Number(row.sales) || 0;
      shifted[dest].gp += Number(row.gp) || 0;
    }
    const order = ["0-30", "31-60", "61-90", "91-150", "150+", "Unknown"];
    const out: any[] = [];
    for (let i = 0; i < order.length; i++) {
      const row = shifted[order[i]];
      if (row && (row.value || row.sales)) out.push(row);
    }
    return out;
  }
  return list
    .map(function (row) {
      const keep = openOrderRowKeep(row, scenario, mix);
      if (!keep) return null;
      const next = Object.assign({}, row, { value: scaleCount(row.value, keep) });
      if (row.sales != null) next.sales = scaleMoney(Number(row.sales) || 0, keep);
      return next;
    })
    .filter(Boolean);
}

export function restatesOpenOrderBook(scenario: WhatIfScenario) {
  return isOpenOrderWhatIfKind(scenario.kind) || isQuoteWhatIfKind(scenario.kind) || scenario.kind === "cost-pct";
}

export function applyOpenOrderWhatIf(data: any, scenario: WhatIfScenario, mixInput?: OpenOrderMix | null) {
  if (!data || !data.kpis) return data;
  const mix = mixFromPayload(data, mixInput);
  const keep = overallKeep(data, scenario, mix);
  const sales = Number(data.kpis.sales) || 0;
  const orderAmt = Number(data.kpis.orderAmt) || 0;
  const gp = Number(data.kpis.gp) || 0;
  const orders = Number(data.kpis.orders) || 0;
  const gpKeep = keep.gpKeep == null ? keep.moneyKeep : keep.gpKeep;
  const kpis = Object.assign({}, data.kpis, {
    sales: scaleMoney(sales, keep.moneyKeep),
    orderAmt: scaleMoney(orderAmt, keep.moneyKeep),
    gp: scaleMoney(gp, gpKeep),
    orders: scaleCount(orders, keep.countKeep),
  });
  const map = Array.isArray(data.map)
    ? data.map
        .map(function (row: any) {
          const total = scaleMoney(Number(row.total) || 0, keep.moneyKeep);
          const count = scaleCount(row.count, keep.countKeep);
          return Object.assign({}, row, { total: total, count: count, avg: count ? total / count : 0 });
        })
        .filter(function (row: any) {
          return row.count || row.total;
        })
    : data.map;
  return Object.assign({}, data, {
    kpis: kpis,
    map: map,
    status: remapStatus(data.status, scenario, mix),
    aging: remapAging(data.aging, scenario, mix),
  });
}

export function applyOpenOrderBackorders(data: any, scenario: WhatIfScenario) {
  if (!data || !data.kpis) return data;
  let keep = 1;
  if (scenario.kind === "oo-cancel-bo") keep = clipKeep(1 - scenario.amount / 100);
  if (scenario.kind === "oo-warehouse-capacity") keep = 0;
  if (scenario.kind === "oo-ship-shippable") keep = 1;
  function scaleRow(row: any) {
    if (!row) return row;
    return Object.assign({}, row, {
      dollars: scaleMoney(Number(row.dollars) || 0, keep),
      qty: Math.round((Number(row.qty) || 0) * keep * 100) / 100,
    });
  }
  const kpis = Object.assign({}, data.kpis, {
    dollars: scaleMoney(Number(data.kpis.dollars) || 0, keep),
    qty: Math.round((Number(data.kpis.qty) || 0) * keep * 100) / 100,
    notOnPoDollars: scaleMoney(Number(data.kpis.notOnPoDollars) || 0, keep),
    notOnPoQty: Math.round((Number(data.kpis.notOnPoQty) || 0) * keep * 100) / 100,
    lines: scenario.kind === "oo-warehouse-capacity" ? 0 : data.kpis.lines,
  });
  return Object.assign({}, data, {
    kpis: kpis,
    salesmen: Array.isArray(data.salesmen) ? data.salesmen.map(scaleRow) : data.salesmen,
    linesByWriter: Array.isArray(data.linesByWriter) ? data.linesByWriter.map(scaleRow) : data.linesByWriter,
  });
}

export function applyOpenOrderQuotes(data: any, scenario: WhatIfScenario, mix?: OpenOrderMix | null) {
  if (!data || !data.kpis) return data;
  if (scenario.kind === "cost-pct") {
    const quoted = Number(data.kpis.quoted) || 0;
    const gp = Number(data.kpis.gp) || 0;
    const openQuoted = Number(data.kpis.openQuoted) || 0;
    const openGp = Number(data.kpis.openGp) || 0;
    const next = applyCostPct(quoted, gp, scenario);
    const nextOpen = applyCostPct(openQuoted, openGp, scenario);
    const kpis = Object.assign({}, data.kpis, {
      quoted: next.sales,
      gp: next.gp,
      gpPct: quoted ? Math.round((next.gp / next.sales) * 10000) / 100 : 0,
      openQuoted: nextOpen.sales,
      openGp: nextOpen.gp,
    });
    return Object.assign({}, data, { kpis: kpis });
  }
  if (scenario.kind === "oo-lose-largest") {
    const top = mixFromPayload(data, mix);
    const quoted = Number(data.kpis.quoted) || 0;
    const keep = quoted && top.topCustomerSales ? clipKeep(1 - top.topCustomerSales / quoted) : 1;
    const kpis = Object.assign({}, data.kpis, {
      quoted: scaleMoney(quoted, keep),
      gp: scaleMoney(Number(data.kpis.gp) || 0, keep),
      openQuoted: scaleMoney(Number(data.kpis.openQuoted) || 0, keep),
      openGp: scaleMoney(Number(data.kpis.openGp) || 0, keep),
    });
    return Object.assign({}, data, { kpis: kpis });
  }
  if (scenario.kind === "quote-convert") {
    const keep = clipKeep(1 - scenario.amount / 100);
    const quotes = Number(data.kpis.quotes) || 0;
    const openQuotes = Number(data.kpis.openQuotes) || 0;
    const nextOpenQuotes = Math.round(openQuotes * keep);
    const convertedDelta = openQuotes - nextOpenQuotes;
    const priorFulfilled = ((Number(data.kpis.fulfilledPct) || 0) / 100) * quotes;
    const kpis = Object.assign({}, data.kpis, {
      openQuoted: scaleMoney(Number(data.kpis.openQuoted) || 0, keep),
      openGp: scaleMoney(Number(data.kpis.openGp) || 0, keep),
      openQuotes: nextOpenQuotes,
      fulfilledPct: quotes ? ((priorFulfilled + convertedDelta) / quotes) * 100 : 0,
      openPct: quotes ? (nextOpenQuotes / quotes) * 100 : 0,
    });
    const conversion = Array.isArray(data.conversion)
      ? data.conversion.map(function (row: any) {
          const label = String(row.label || "");
          if (/converted/i.test(label)) {
            return Object.assign({}, row, { value: (Number(row.value) || 0) + convertedDelta });
          }
          if (/^open$/i.test(label)) {
            return Object.assign({}, row, { value: nextOpenQuotes });
          }
          return row;
        })
      : data.conversion;
    return Object.assign({}, data, { kpis: kpis, conversion: conversion });
  }
  return data;
}

export function applyOpenOrderQuoteCustomers(data: any, scenario: WhatIfScenario) {
  if (!data) return data;
  if (scenario.kind === "cost-pct") return data;
  if (scenario.kind === "quote-convert") {
    const pct = clipKeep(scenario.amount / 100);
    const convertRow = function (row: any) {
      if (!row) return row;
      const quotes = Number(row.quotes) || 0;
      const converted = Number(row.converted) || 0;
      const open = Math.max(quotes - converted, 0);
      const extra = open * pct;
      const nextConverted = converted + extra;
      return Object.assign({}, row, {
        converted: nextConverted,
        fulfilledPct: quotes ? (nextConverted / quotes) * 100 : 0,
      });
    }
    const topSales = Array.isArray(data.topSales) ? data.topSales.map(convertRow) : data.topSales;
    const topFulfillment = Array.isArray(data.topFulfillment) ? data.topFulfillment.map(convertRow) : data.topFulfillment;
    const bottomFulfillment = Array.isArray(data.bottomFulfillment)
      ? data.bottomFulfillment.map(convertRow)
      : data.bottomFulfillment;
    let quotes = 0;
    let converted = 0;
    const ranked = Array.isArray(data.topSales) ? data.topSales : [];
    for (let i = 0; i < ranked.length; i++) {
      quotes += Number(ranked[i].quotes) || 0;
      const open = Math.max((Number(ranked[i].quotes) || 0) - (Number(ranked[i].converted) || 0), 0);
      converted += (Number(ranked[i].converted) || 0) + open * pct;
    }
    return Object.assign({}, data, {
      topSales: topSales,
      topFulfillment: topFulfillment,
      bottomFulfillment: bottomFulfillment,
      kpis: data.kpis
        ? Object.assign({}, data.kpis, {
            fulfilledPct: quotes ? (converted / quotes) * 100 : 0,
          })
        : data.kpis,
    });
  }
  if (scenario.kind !== "oo-lose-largest") return data;
  const top = Array.isArray(data.topSales) && data.topSales[0] ? data.topSales[0] : null;
  if (!top) return data;
  const mix = { topCustomer: String(top.cust || top.name || ""), topCustomerSales: Number(top.sales) || 0 };
  function drop(row: any) {
    return openOrderRowKeep(row, scenario, mix) > 0;
  }
  const quoted = Number(data.kpis && data.kpis.avgQuote) || 0;
  const next = {
    topSales: Array.isArray(data.topSales) ? data.topSales.filter(drop) : data.topSales,
    topFulfillment: Array.isArray(data.topFulfillment) ? data.topFulfillment.filter(drop) : data.topFulfillment,
    bottomFulfillment: Array.isArray(data.bottomFulfillment) ? data.bottomFulfillment.filter(drop) : data.bottomFulfillment,
    topAvg: Array.isArray(data.topAvg) ? data.topAvg.filter(drop) : data.topAvg,
    bottomAvg: Array.isArray(data.bottomAvg) ? data.bottomAvg.filter(drop) : data.bottomAvg,
  };
  return Object.assign({}, data, next, {
    kpis: data.kpis
      ? Object.assign({}, data.kpis, {
          avgQuote: quoted,
        })
      : data.kpis,
  });
}

export function applyOpenOrderDrillRow(row: any, scenario: WhatIfScenario, mix?: OpenOrderMix | null, houseGpPct?: number) {
  if (!row) return row;
  const tagged = houseGpPct != null ? Object.assign({}, row, { houseGpPct: houseGpPct }) : row;
  const keep = openOrderRowKeep(tagged, scenario, mix);
  const next = Object.assign({}, row);
  if (scenario.kind === "oo-warehouse-capacity") {
    next.qtyBo = 0;
    next.status = "Shippable";
    return next;
  }
  if (scenario.kind === "oo-supplier-delay") {
    next.status = "Back Order";
    return next;
  }
  if (scenario.kind === "cost-pct") {
    const sales = moneyOf(row, ["openMdse", "orderAmt", "sales"]);
    const gp = Number(row.gp) || 0;
    const priced = applyCostPct(sales, gp, scenario);
    next.gp = priced.gp;
    return next;
  }
  if (row.openMdse != null) next.openMdse = scaleMoney(row.openMdse, keep);
  if (row.orderAmt != null) next.orderAmt = scaleMoney(row.orderAmt, keep);
  if (row.sales != null) next.sales = scaleMoney(row.sales, keep);
  if (row.gp != null) next.gp = scaleMoney(row.gp, keep);
  if (row.qty != null) next.qty = Math.round((Number(row.qty) || 0) * keep * 100) / 100;
  if (row.qtyOpen != null) next.qtyOpen = Math.round((Number(row.qtyOpen) || 0) * keep * 100) / 100;
  if (row.qtyBo != null) next.qtyBo = Math.round((Number(row.qtyBo) || 0) * keep * 100) / 100;
  if (row.qtyOrd != null) next.qtyOrd = Math.round((Number(row.qtyOrd) || 0) * keep * 100) / 100;
  return next;
}
