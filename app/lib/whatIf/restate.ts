import { scaleGp, scaleMoney, unitFactorFor, type WhatIfSlice } from "./apply";
import { whatIfLabel } from "./scenario";
import type { WhatIfScales } from "./loadScales";

export function restateDrilldown(data: any, scales: WhatIfScales) {
  if (!data || data.dash !== "invoice") return data;
  const slice = scales.window;
  const rows = Array.isArray(data.rows) ? data.rows.map((row: any) => restateDrillRow(row, slice)) : data.rows;
  const totals = data.totals ? { ...data.totals } : data.totals;
  if (totals && totals.revenue != null) {
    const actualRevenue = Number(data.totals.revenue) || 0;
    totals.revenue = scaleMoney(actualRevenue, slice.salesFactor);
    if (data.grain !== "lines" && totals.gp != null) {
      totals.gp = scaleGp(actualRevenue, Number(data.totals.gp) || 0, slice);
    }
  }
  return {
    ...data,
    totals: totals,
    rows: rows,
    note: whatIfLabel(scales.scenario) + ". These amounts are the what-if, not the original invoice.",
  };
}

function restateDrillRow(row: any, slice: WhatIfSlice) {
  const next = { ...row };
  if (row.mdseAmt != null) next.mdseAmt = scaleMoney(row.mdseAmt, slice.salesFactor);
  if (row.revenue != null) next.revenue = scaleMoney(row.revenue, slice.salesFactor);
  if (row.lineExt != null) next.lineExt = scaleMoney(row.lineExt, slice.salesFactor);
  if (row.invAmount != null) next.invAmount = scaleMoney(row.invAmount, slice.salesFactor);
  if (row.gp != null && row.lineExt == null) {
    next.gp = scaleGp(Number(row.mdseAmt ?? row.revenue) || 0, Number(row.gp) || 0, slice);
  }
  return next;
}

export function restateSeasonal(result: any, scales: WhatIfScales) {
  if (!result) return result;
  const factor = scales.window.salesFactor;
  const scaleRow = (row: any) => ({
    ...row,
    priorSales: scaleMoney(row.priorSales, factor),
    thisSales: scaleMoney(row.thisSales, factor),
    predictedSales: scaleMoney(row.predictedSales, factor),
  });
  const summary = result.summary ? { ...result.summary } : result.summary;
  if (summary) {
    summary.customerPredictedDollars = scaleMoney(summary.customerPredictedDollars, factor);
    summary.productPredictedDollars = scaleMoney(summary.productPredictedDollars, factor);
  }
  return {
    ...result,
    summary: summary,
    customers: Array.isArray(result.customers) ? result.customers.map(scaleRow) : result.customers,
    products: Array.isArray(result.products) ? result.products.map(scaleRow) : result.products,
  };
}

export function restateSalesRows(rows: any[], slice: WhatIfSlice) {
  return rows.map((row) => {
    const count = Number(row.count) || 0;
    const total = scaleMoney(Number(row.total) || 0, slice.salesFactor);
    return {
      ...row,
      total: total,
      avg: count ? Math.round((total / count) * 100) / 100 : 0,
    };
  });
}

export function restateUnits(units: number, scales: WhatIfScales | null) {
  if (!scales) return units;
  return Math.round((Number(units) || 0) * unitFactorFor(scales.scenario) * 100) / 100;
}

function moneyPct(gp: number, sales: number) {
  if (!sales) return 0;
  return Math.round((gp / sales) * 10000) / 100;
}

function restateMoneyPair(sales: number, gp: number, slice: WhatIfSlice) {
  return {
    sales: scaleMoney(sales, slice.salesFactor),
    gp: scaleGp(sales, gp, slice),
  };
}

/** Variance rows are merchandise $. One window factor keeps each row's change in proportion. */
export function restateVarianceRows(rows: any[], scales: WhatIfScales) {
  const factor = scales.window.salesFactor;
  return rows.map(function (row) {
    const current = scaleMoney(Number(row.current) || 0, factor);
    const prior = scaleMoney(Number(row.prior) || 0, factor);
    const delta = Math.round((current - prior) * 100) / 100;
    const pct = prior > 0 ? Math.round(((current - prior) / prior) * 1000) / 10 : null;
    return Object.assign({}, row, { current: current, prior: prior, delta: delta, pct: pct, down: delta < 0 });
  });
}

function restateFreightSlice(slice: any, whatIf: WhatIfSlice) {
  if (!slice) return slice;
  const pair = restateMoneyPair(Number(slice.sales) || 0, Number(slice.gp) || 0, whatIf);
  return Object.assign({}, slice, {
    sales: pair.sales,
    gp: pair.gp,
    freightGpPts: moneyPct(Number(slice.freightGp) || 0, pair.sales),
    underRecoveryPts: moneyPct(Number(slice.underRecovery) || 0, pair.sales),
  });
}

export function restateFreight(data: any, scales: WhatIfScales) {
  if (!data || !data.house) return data;
  const current = restateFreightSlice(data.house.current, scales.window);
  const prior = restateFreightSlice(data.house.prior, scales.prior);
  const house = Object.assign({}, data.house, {
    current: current,
    prior: prior,
    delta: Object.assign({}, data.house.delta, {
      sales: Math.round((current.sales - prior.sales) * 100) / 100,
      gp: Math.round((current.gp - prior.gp) * 100) / 100,
      freightGpPts: Math.round((current.freightGpPts - prior.freightGpPts) * 100) / 100,
      underRecoveryPts: Math.round((current.underRecoveryPts - prior.underRecoveryPts) * 100) / 100,
    }),
  });
  const scaleRow = function (row: any) {
    if (!row || row.sales == null) return row;
    const pair = restateMoneyPair(Number(row.sales) || 0, Number(row.gp) || 0, scales.window);
    return Object.assign({}, row, { sales: pair.sales, gp: pair.gp });
  };
  return Object.assign({}, data, {
    house: house,
    eaters: Array.isArray(data.eaters) ? data.eaters.map(scaleRow) : data.eaters,
    customers: Array.isArray(data.customers) ? data.customers.map(scaleRow) : data.customers,
    shipVia: Array.isArray(data.shipVia) ? data.shipVia.map(scaleRow) : data.shipVia,
  });
}

function restateLeakSlice(slice: any, whatIf: WhatIfSlice) {
  if (!slice) return slice;
  const pair = restateMoneyPair(Number(slice.sales) || 0, Number(slice.gp) || 0, whatIf);
  const gpPct = moneyPct(pair.gp, pair.sales);
  return Object.assign({}, slice, {
    sales: pair.sales,
    gp: pair.gp,
    cost: Math.round((pair.sales - pair.gp) * 100) / 100,
    gpPct: gpPct,
    houseGpPct: gpPct,
  });
}

export function restateMarginLeak(data: any, scales: WhatIfScales) {
  if (!data || !data.house) return data;
  const current = restateLeakSlice(data.house.current, scales.window);
  const prior = restateLeakSlice(data.house.prior, scales.prior);
  const house = Object.assign({}, data.house, {
    current: current,
    prior: prior,
    delta: Object.assign({}, data.house.delta, {
      sales: Math.round((current.sales - prior.sales) * 100) / 100,
      cost: Math.round((current.cost - prior.cost) * 100) / 100,
      gp: Math.round((current.gp - prior.gp) * 100) / 100,
      gpPct: Math.round((current.gpPct - prior.gpPct) * 100) / 100,
      houseGpPct: Math.round((current.houseGpPct - prior.houseGpPct) * 100) / 100,
    }),
  });
  const scaleRow = function (row: any) {
    if (!row || row.sales == null) return row;
    const pair = restateMoneyPair(Number(row.sales) || 0, Number(row.gp) || 0, scales.window);
    const next = Object.assign({}, row, { sales: pair.sales, gp: pair.gp });
    if (row.gpPct != null) next.gpPct = moneyPct(pair.gp, pair.sales);
    if (row.cost != null) next.cost = Math.round((pair.sales - pair.gp) * 100) / 100;
    return next;
  };
  return Object.assign({}, data, {
    house: house,
    invoices: Array.isArray(data.invoices) ? data.invoices.map(scaleRow) : data.invoices,
    customers: Array.isArray(data.customers) ? data.customers.map(scaleRow) : data.customers,
  });
}
