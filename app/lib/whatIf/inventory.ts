import { isInvWhatIfKind, roundMoney, roundPct, type WhatIfScenario } from "./apply";
import { skuInventoryRatios } from "../inventoryRatios";
import { whatIfLabel } from "./scenario";

function noteFor(scenario: WhatIfScenario) {
  return whatIfLabel(scenario) + ". These amounts are the what-if, not the original inventory snapshot.";
}

function scaleDonut(rows: any[], factor: number) {
  if (!Array.isArray(rows)) return rows;
  return rows.map(function (row) {
    if (!row || row.value == null) return row;
    return Object.assign({}, row, { value: roundMoney((Number(row.value) || 0) * factor) });
  });
}

function scaleRankMoney(rows: any[], factor: number) {
  if (!Array.isArray(rows)) return rows;
  return rows.map(function (row) {
    if (!row) return row;
    return Object.assign({}, row, {
      uniform: roundMoney((Number(row.uniform) || 0) * factor),
      variable: roundMoney((Number(row.variable) || 0) * factor),
    });
  });
}

function scaleDemand(rows: any[], factor: number) {
  if (!Array.isArray(rows)) return rows;
  return rows.map(function (row) {
    if (!row) return row;
    return Object.assign({}, row, {
      units: roundPct((Number(row.units) || 0) * factor),
      sales: roundMoney((Number(row.sales) || 0) * factor),
    });
  });
}

function applyStockFactorToRatios(kpis: any, factor: number) {
  if (!kpis || !(factor > 0)) return kpis;
  const next = Object.assign({}, kpis);
  if (kpis.gmroi != null && Number.isFinite(Number(kpis.gmroi))) {
    next.gmroi = roundPct(Number(kpis.gmroi) / factor);
  }
  if (kpis.turns != null && Number.isFinite(Number(kpis.turns))) {
    next.turns = roundPct(Number(kpis.turns) / factor);
  }
  return next;
}

function finishGmroiKpis(kpis: any, sales12w: number, gp12w: number, inventoryValue: number) {
  const ratios = skuInventoryRatios({ sales12w: sales12w, gp12w: gp12w, inventoryValue: inventoryValue });
  return Object.assign({}, kpis, {
    inventoryValue: roundMoney(inventoryValue),
    sales12w: roundMoney(sales12w),
    gp12w: roundMoney(gp12w),
    cogs12w: roundMoney(ratios.cogs12w),
    gmPct: ratios.gmPct,
    turns: ratios.turns,
    turnsInfinite: ratios.turnsInfinite,
    gmroi: ratios.gmroi,
    gmroiInfinite: ratios.gmroiInfinite,
    periodGmroi: ratios.periodGmroi,
    periodGmroiInfinite: ratios.periodGmroiInfinite,
    cogsTurns: ratios.cogsTurns,
    cogsTurnsInfinite: ratios.cogsTurnsInfinite,
    dio: ratios.dio,
  });
}

function restateGmroiRow(row: any, salesFactor: number, gpFactor: number, valueFactor: number) {
  if (!row) return row;
  const sales12w = (Number(row.revenue12w) || 0) * salesFactor;
  const gp12w = (Number(row.gp12w) || 0) * gpFactor;
  const value = (Number(row.value) || 0) * valueFactor;
  const ratios = skuInventoryRatios({ sales12w: sales12w, gp12w: gp12w, inventoryValue: value });
  return Object.assign({}, row, {
    revenue12w: roundMoney(sales12w),
    gp12w: roundMoney(gp12w),
    value: roundMoney(value),
    oh: roundPct((Number(row.oh) || 0) * valueFactor),
    cogs12w: roundMoney(ratios.cogs12w),
    gmPct: ratios.gmPct,
    turns: ratios.turns,
    turnsInfinite: ratios.turnsInfinite,
    gmroi: ratios.gmroi,
    gmroiInfinite: ratios.gmroiInfinite,
    periodGmroi: ratios.periodGmroi,
    periodGmroiInfinite: ratios.periodGmroiInfinite,
    cogsTurns: ratios.cogsTurns,
    cogsTurnsInfinite: ratios.cogsTurnsInfinite,
    dio: ratios.dio,
  });
}

function mapGmroiRows(rows: any[], salesFactor: number, gpFactor: number, valueFactor: number) {
  if (!Array.isArray(rows)) return rows;
  return rows.map(function (row) {
    return restateGmroiRow(row, salesFactor, gpFactor, valueFactor);
  });
}

function shortUnitCost(row: any) {
  const qty = Number(row.shortQty) || 0;
  if (!(qty > 0)) return 0;
  return (Number(row.shortValue) || 0) / qty;
}

function scaleShortRow(row: any, factor: number) {
  if (!row) return row;
  return Object.assign({}, row, {
    shortQty: roundPct((Number(row.shortQty) || 0) * factor),
    shortValue: roundMoney((Number(row.shortValue) || 0) * factor),
  });
}

function recountShortKpis(kpis: any, table: any[]) {
  let shortQty = 0;
  let shortValue = 0;
  let stillShort = 0;
  for (let i = 0; i < table.length; i++) {
    const qty = Number(table[i].shortQty) || 0;
    const value = Number(table[i].shortValue) || 0;
    shortQty += qty;
    shortValue += value;
    if (qty > 0 || value > 0) stillShort += 1;
  }
  return Object.assign({}, kpis, {
    shortQty: roundPct(shortQty),
    shortValue: roundMoney(shortValue),
    atRiskSkus: stillShort,
  });
}

export function restateInventoryShorts(data: any, scenario: WhatIfScenario) {
  if (!data || !data.kpis || !isInvWhatIfKind(scenario.kind)) return data;
  const amount = Number(scenario.amount) || 0;
  const kpis = Object.assign({}, data.kpis);
  let worst = Array.isArray(data.worst) ? data.worst.map(function (row: any) {
    return Object.assign({}, row);
  }) : [];
  let zeroOh = data.zeroOh;
  let belowCover = data.belowCover;
  let incoming = data.incoming;
  let vendorShort = data.vendorShort;

  if (scenario.kind === "inv-short-top") {
    const n = Math.max(0, Math.min(Math.round(amount), worst.length));
    let takeQty = 0;
    let takeValue = 0;
    worst = worst.map(function (row: any, i: number) {
      if (i >= n) return row;
      takeQty += Number(row.shortQty) || 0;
      takeValue += Number(row.shortValue) || 0;
      return Object.assign({}, row, { shortQty: 0, shortValue: 0, need: Number(row.oh) || 0 });
    });
    kpis.shortQty = roundPct(Math.max(0, (Number(kpis.shortQty) || 0) - takeQty));
    kpis.shortValue = roundMoney(Math.max(0, (Number(kpis.shortValue) || 0) - takeValue));
    kpis.atRiskSkus = Math.max(0, (Number(kpis.atRiskSkus) || 0) - n);
  } else if (scenario.kind === "inv-short-pct") {
    const factor = Math.max(0, 1 - amount / 100);
    kpis.shortQty = roundPct((Number(kpis.shortQty) || 0) * factor);
    kpis.shortValue = roundMoney((Number(kpis.shortValue) || 0) * factor);
    worst = worst.map(function (row: any) {
      return scaleShortRow(row, factor);
    });
    zeroOh = Array.isArray(zeroOh)
      ? zeroOh.map(function (row: any) {
          return scaleShortRow(row, factor);
        })
      : zeroOh;
    belowCover = Array.isArray(belowCover)
      ? belowCover.map(function (row: any) {
          return scaleShortRow(row, factor);
        })
      : belowCover;
    vendorShort = scaleDonut(vendorShort, factor);
  } else if (scenario.kind === "inv-buy-amt") {
    const gap = Number(kpis.shortValue) || 0;
    const take = Math.min(Math.max(0, amount), gap);
    const factor = gap > 0 ? Math.max(0, (gap - take) / gap) : 1;
    kpis.shortValue = roundMoney(gap - take);
    kpis.shortQty = roundPct((Number(kpis.shortQty) || 0) * factor);
    worst = worst.map(function (row: any) {
      return scaleShortRow(row, factor);
    });
    vendorShort = scaleDonut(vendorShort, factor);
  } else if (scenario.kind === "inv-receive-po") {
    worst = worst.map(function (row: any) {
      const incomingQty = (Number(row.onPo) || 0) + (Number(row.inbound) || 0);
      const shortQty = Math.max(0, (Number(row.shortQty) || 0) - incomingQty);
      const cost = shortUnitCost(row);
      return Object.assign({}, row, {
        shortQty: roundPct(shortQty),
        shortValue: roundMoney(shortQty * cost),
        oh: roundPct((Number(row.oh) || 0) + Math.min(incomingQty, Number(row.shortQty) || 0)),
      });
    });
    incoming = Array.isArray(incoming)
      ? incoming.map(function (row: any) {
          const fill = Number(row.incoming) || 0;
          const shortQty = Math.max(0, (Number(row.shortQty) || 0) - fill);
          return Object.assign({}, row, { shortQty: roundPct(shortQty), oh: roundPct((Number(row.oh) || 0) + fill) });
        })
      : incoming;
    const next = recountShortKpis(kpis, worst);
    Object.assign(kpis, next);
  } else if (scenario.kind === "inv-demand-pct") {
    const factor = 1 + amount / 100;
    if (factor > 0) {
      worst = worst.map(function (row: any) {
        const avg = (Number(row.avgWeekly) || 0) * factor;
        const peak = (Number(row.peakWeekly) || 0) * factor;
        const need = (Number(row.need) || 0) * factor;
        const incomingQty = (Number(row.onPo) || 0) + (Number(row.inbound) || 0);
        const shortQty = Math.max(0, need - (Number(row.oh) || 0) - incomingQty);
        const cost = shortUnitCost(row);
        return Object.assign({}, row, {
          avgWeekly: roundPct(avg),
          peakWeekly: roundPct(peak),
          need: roundPct(need),
          shortQty: roundPct(shortQty),
          shortValue: roundMoney(shortQty * cost),
        });
      });
      Object.assign(kpis, recountShortKpis(kpis, worst));
    }
  } else {
    return data;
  }

  return Object.assign({}, data, {
    kpis: kpis,
    worst: worst,
    zeroOh: zeroOh,
    belowCover: belowCover,
    incoming: incoming,
    vendorShort: vendorShort,
    totalAtRisk: kpis.atRiskSkus,
    note: noteFor(scenario),
  });
}

export function restateInventoryOverview(data: any, scenario: WhatIfScenario) {
  if (!data || !data.kpis || !isInvWhatIfKind(scenario.kind)) return data;
  const amount = Number(scenario.amount) || 0;
  let kpis = Object.assign({}, data.kpis);
  const value = Number(kpis.totalValue) || 0;
  const onHand = Number(kpis.totalOnHand) || 0;
  let valueByWarehouse = data.valueByWarehouse;
  let onHandByWarehouse = data.onHandByWarehouse;
  let valueByRank = data.valueByRank;
  let topValue = data.topValue;
  let topOh = data.topOh;
  let demandSeries = data.demandSeries;

  if (scenario.kind === "inv-value-pct") {
    const factor = Math.max(0, 1 - amount / 100);
    kpis.totalValue = roundMoney(value * factor);
    kpis.totalOnHand = roundPct(onHand * factor);
    kpis = applyStockFactorToRatios(kpis, factor || 1);
    valueByWarehouse = scaleDonut(valueByWarehouse, factor);
    onHandByWarehouse = scaleDonut(onHandByWarehouse, factor);
    valueByRank = scaleRankMoney(valueByRank, factor);
    topValue = scaleDonut(topValue, factor);
    topOh = scaleDonut(topOh, factor);
  } else if (scenario.kind === "inv-buy-amt") {
    kpis.totalValue = roundMoney(value + Math.max(0, amount));
    if (value > 0) kpis = applyStockFactorToRatios(kpis, kpis.totalValue / value);
  } else if (scenario.kind === "inv-gmroi-target") {
    const current = Number(kpis.gmroi);
    if (current > 0 && amount > 0 && value > 0) {
      const factor = current / amount;
      kpis.totalValue = roundMoney(value * factor);
      kpis.totalOnHand = roundPct(onHand * factor);
      kpis = applyStockFactorToRatios(kpis, factor);
      valueByWarehouse = scaleDonut(valueByWarehouse, factor);
      onHandByWarehouse = scaleDonut(onHandByWarehouse, factor);
      valueByRank = scaleRankMoney(valueByRank, factor);
    }
  } else if (scenario.kind === "inv-gm-points") {
    const turns = Number(kpis.turns);
    const gmroi = Number(kpis.gmroi);
    if (turns > 0 && gmroi != null && Number.isFinite(gmroi)) {
      const gmPct = gmroi / turns;
      kpis.gmroi = roundPct((gmPct + amount / 100) * turns);
    }
  } else if (scenario.kind === "inv-demand-pct") {
    const factor = 1 + amount / 100;
    if (factor > 0) {
      demandSeries = scaleDemand(demandSeries, factor);
      if (kpis.gmroi != null) kpis.gmroi = roundPct(Number(kpis.gmroi) * factor);
      if (kpis.turns != null) kpis.turns = roundPct(Number(kpis.turns) * factor);
    }
  } else {
    return data;
  }

  return Object.assign({}, data, {
    kpis: kpis,
    valueByWarehouse: valueByWarehouse,
    onHandByWarehouse: onHandByWarehouse,
    valueByRank: valueByRank,
    topValue: topValue,
    topOh: topOh,
    demandSeries: demandSeries,
    note: noteFor(scenario),
  });
}

export function restateInventoryValue(data: any, scenario: WhatIfScenario) {
  if (!data || !data.kpis || !isInvWhatIfKind(scenario.kind)) return data;
  const amount = Number(scenario.amount) || 0;
  const kpis = Object.assign({}, data.kpis);
  const value = Number(kpis.totalValue) || 0;
  const onHand = Number(kpis.totalOnHand) || 0;
  let valueByLine = data.valueByLine;
  let valueByWarehouse = data.valueByWarehouse;

  if (scenario.kind === "inv-value-pct") {
    const factor = Math.max(0, 1 - amount / 100);
    kpis.totalValue = roundMoney(value * factor);
    kpis.totalOnHand = roundPct(onHand * factor);
    valueByLine = scaleDonut(valueByLine, factor);
    valueByWarehouse = scaleDonut(valueByWarehouse, factor);
  } else if (scenario.kind === "inv-buy-amt") {
    kpis.totalValue = roundMoney(value + Math.max(0, amount));
  } else if (scenario.kind === "inv-gmroi-target") {
    return data;
  } else if (scenario.kind === "inv-demand-pct") {
    const factor = 1 + amount / 100;
    kpis.avgWeeklyDemand = roundPct((Number(kpis.avgWeeklyDemand) || 0) * factor);
    kpis.peakWeeklyDemand = roundPct((Number(kpis.peakWeeklyDemand) || 0) * factor);
  } else {
    return data;
  }

  return Object.assign({}, data, {
    kpis: kpis,
    valueByLine: valueByLine,
    valueByWarehouse: valueByWarehouse,
    note: noteFor(scenario),
  });
}

export function restateInventoryGmroi(data: any, scenario: WhatIfScenario) {
  if (!data || !data.kpis || !isInvWhatIfKind(scenario.kind)) return data;
  const amount = Number(scenario.amount) || 0;
  let sales12w = Number(data.kpis.sales12w) || 0;
  let gp12w = Number(data.kpis.gp12w) || 0;
  let inventoryValue = Number(data.kpis.inventoryValue) || 0;
  let salesFactor = 1;
  let gpFactor = 1;
  let valueFactor = 1;

  if (scenario.kind === "inv-value-pct") {
    valueFactor = Math.max(0, 1 - amount / 100);
    inventoryValue = inventoryValue * valueFactor;
  } else if (scenario.kind === "inv-buy-amt") {
    inventoryValue = inventoryValue + Math.max(0, amount);
    valueFactor = Number(data.kpis.inventoryValue) > 0 ? inventoryValue / Number(data.kpis.inventoryValue) : 1;
  } else if (scenario.kind === "inv-gmroi-target") {
    const current = Number(data.kpis.gmroi);
    if (!(current > 0) || !(amount > 0) || !(inventoryValue > 0)) return data;
    valueFactor = current / amount;
    inventoryValue = inventoryValue * valueFactor;
  } else if (scenario.kind === "inv-gm-points") {
    const gm = sales12w > 0 ? gp12w / sales12w : 0;
    gpFactor = gm + amount / 100;
    gp12w = sales12w * gpFactor;
    gpFactor = (Number(data.kpis.gp12w) || 0) > 0 ? gp12w / Number(data.kpis.gp12w) : 1;
  } else if (scenario.kind === "inv-demand-pct") {
    salesFactor = 1 + amount / 100;
    gpFactor = salesFactor;
    sales12w = sales12w * salesFactor;
    gp12w = gp12w * gpFactor;
  } else {
    return data;
  }

  const kpis = finishGmroiKpis(data.kpis, sales12w, gp12w, inventoryValue);
  return Object.assign({}, data, {
    kpis: kpis,
    topGmroi: mapGmroiRows(data.topGmroi, salesFactor, gpFactor, valueFactor),
    lowGmroi: mapGmroiRows(data.lowGmroi, salesFactor, gpFactor, valueFactor),
    note: noteFor(scenario),
  });
}

export function restatesInventoryBook(scenario: WhatIfScenario) {
  return isInvWhatIfKind(scenario.kind);
}
