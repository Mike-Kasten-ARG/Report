import { isOpenOrderWhatIfKind, scaleGp, scaleMoney, unitFactorFor, type WhatIfSlice } from "./apply";
import {
  applyOpenOrderBackorders,
  applyOpenOrderDrillRow,
  applyOpenOrderQuoteCustomers,
  applyOpenOrderQuotes,
  applyOpenOrderWhatIf,
  restatesOpenOrderBook,
} from "./openOrder";
import { restateApOpen, restateApPaid } from "./ap";
import { restateArOpen, restateArPaid } from "./ar";
import {
  restateInventoryGmroi,
  restateInventoryOverview,
  restateInventoryShorts,
  restateInventoryValue,
} from "./inventory";
import {
  restateOpsBackorders,
  restateOpsCycleTimes,
  restateOpsOverview,
  restateOpsWarehouse,
  restateOpsWriters,
} from "./operations";
import {
  restatePurchasingLate,
  restatePurchasingOpenPos,
  restatePurchasingOverview,
  restatePurchasingReceipts,
  restatePurchasingVendors,
} from "./purchasing";
import {
  restateGlCashFlow,
  restateGlOverview,
  restateGlRatios,
  restateGlStatement,
} from "./gl";
import {
  restateReturnsCustomers,
  restateReturnsDrilldown,
  restateReturnsLines,
  restateReturnsOverview,
  restateReturnsProducts,
} from "./returns";
import { whatIfLabel } from "./scenario";
import type { WhatIfScales } from "./loadScales";

export {
  restateApOpen,
  restateApPaid,
  restateArOpen,
  restateArPaid,
  restateGlCashFlow,
  restateGlOverview,
  restateGlRatios,
  restateGlStatement,
  restateInventoryGmroi,
  restateInventoryOverview,
  restateInventoryShorts,
  restateInventoryValue,
  restateOpsBackorders,
  restateOpsCycleTimes,
  restateOpsOverview,
  restateOpsWarehouse,
  restateOpsWriters,
  restatePurchasingLate,
  restatePurchasingOpenPos,
  restatePurchasingOverview,
  restatePurchasingReceipts,
  restatePurchasingVendors,
  restateReturnsCustomers,
  restateReturnsDrilldown,
  restateReturnsLines,
  restateReturnsOverview,
  restateReturnsProducts,
};

export function restateDrilldown(data: any, scales: WhatIfScales) {
  if (!data) return data;
  if (data.dash === "orders" || data.dash === "quotes") return restateOpenOrderDrilldown(data, scales);
  if (data.dash === "returns") return restateReturnsDrilldown(data, scales);
  if (data.dash !== "invoice") return data;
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

function scaleUnitPrice(price: number, scales: WhatIfScales) {
  if (unitFactorFor(scales.scenario) !== 1) return Number(price) || 0;
  return scaleMoney(Number(price) || 0, scales.window.salesFactor);
}

function restateOpenOrderDrilldown(data: any, scales: WhatIfScales) {
  if (restatesOpenOrderBook(scales.scenario)) {
    const sales = Number(data && data.totals && data.totals.revenue) || 0;
    const gp = Number(data && data.totals && data.totals.gp) || 0;
    const houseGpPct = sales ? gp / sales : 0;
    const mix = scales.openOrder || null;
    const rows = Array.isArray(data.rows)
      ? data.rows.map(function (row: any) {
          return applyOpenOrderDrillRow(row, scales.scenario, mix, houseGpPct);
        })
      : data.rows;
    const totals = data.totals ? Object.assign({}, data.totals) : data.totals;
    if (totals && scales.scenario.kind === "cost-pct") {
      const keepRow = applyOpenOrderDrillRow({ openMdse: sales, gp: gp }, scales.scenario, mix, houseGpPct);
      if (totals.revenue != null) totals.revenue = keepRow.openMdse;
      if (totals.gp != null) totals.gp = keepRow.gp;
    }
    return Object.assign({}, data, {
      totals: totals,
      rows: rows,
      note: whatIfLabel(scales.scenario) + ". These amounts are the what-if, not the original open order.",
    });
  }
  const slice = scales.window;
  const rows = Array.isArray(data.rows)
    ? data.rows.map(function (row: any) {
        return restateOpenOrderDrillRow(row, scales);
      })
    : data.rows;
  const totals = data.totals ? Object.assign({}, data.totals) : data.totals;
  if (totals && totals.revenue != null) {
    const actualRevenue = Number(data.totals.revenue) || 0;
    totals.revenue = scaleMoney(actualRevenue, slice.salesFactor);
    if (totals.gp != null) totals.gp = scaleGp(actualRevenue, Number(data.totals.gp) || 0, slice);
  }
  return Object.assign({}, data, {
    totals: totals,
    rows: rows,
    note: whatIfLabel(scales.scenario) + ". These amounts are the what-if, not the original open order.",
  });
}

function restateOpenOrderDrillRow(row: any, scales: WhatIfScales) {
  if (!row) return row;
  const slice = scales.window;
  const next = Object.assign({}, row);
  if (row.openMdse != null) next.openMdse = scaleMoney(row.openMdse, slice.salesFactor);
  if (row.orderAmt != null) next.orderAmt = scaleMoney(row.orderAmt, slice.salesFactor);
  if (row.sales != null) next.sales = scaleMoney(row.sales, slice.salesFactor);
  const salesForGp = Number(row.openMdse != null ? row.openMdse : row.orderAmt != null ? row.orderAmt : row.sales) || 0;
  if (row.gp != null) next.gp = scaleGp(salesForGp, Number(row.gp) || 0, slice);
  if (row.netPrice != null) next.netPrice = scaleUnitPrice(row.netPrice, scales);
  if (row.price != null) next.price = scaleUnitPrice(row.price, scales);
  if (row.qty != null) next.qty = restateUnits(row.qty, scales);
  if (row.qtyOpen != null) next.qtyOpen = restateUnits(row.qtyOpen, scales);
  if (row.qtyBo != null) next.qtyBo = restateUnits(row.qtyBo, scales);
  if (row.qtyOrd != null) next.qtyOrd = restateUnits(row.qtyOrd, scales);
  return next;
}

/** Open Orders overview: dollars move, order counts stay. */
export function restateOpenOrders(data: any, scales: WhatIfScales) {
  if (!data || !data.kpis) return data;
  if (restatesOpenOrderBook(scales.scenario)) {
    return applyOpenOrderWhatIf(data, scales.scenario, scales.openOrder);
  }
  const slice = scales.window;
  const sales = Number(data.kpis.sales) || 0;
  const orderAmt = Number(data.kpis.orderAmt) || 0;
  const gp = Number(data.kpis.gp) || 0;
  const kpis = Object.assign({}, data.kpis, {
    sales: scaleMoney(sales, slice.salesFactor),
    orderAmt: scaleMoney(orderAmt, slice.salesFactor),
    gp: scaleGp(sales || orderAmt, gp, slice),
  });
  const map = Array.isArray(data.map)
    ? data.map.map(function (row: any) {
        const total = scaleMoney(Number(row.total) || 0, slice.salesFactor);
        const count = Number(row.count) || 0;
        return Object.assign({}, row, { total: total, avg: count ? total / count : 0 });
      })
    : data.map;
  return Object.assign({}, data, { kpis: kpis, map: map });
}

/** Backorder $ follows the sales factor; qty follows volume / sales-pct only. */
export function restateBackorders(data: any, scales: WhatIfScales) {
  if (!data || !data.kpis) return data;
  if (isOpenOrderWhatIfKind(scales.scenario.kind)) {
    return applyOpenOrderBackorders(data, scales.scenario);
  }
  const slice = scales.window;
  function scaleRow(row: any) {
    if (!row) return row;
    return Object.assign({}, row, {
      dollars: scaleMoney(Number(row.dollars) || 0, slice.salesFactor),
      qty: restateUnits(Number(row.qty) || 0, scales),
    });
  }
  const kpis = Object.assign({}, data.kpis, {
    dollars: scaleMoney(Number(data.kpis.dollars) || 0, slice.salesFactor),
    qty: restateUnits(Number(data.kpis.qty) || 0, scales),
    notOnPoDollars: scaleMoney(Number(data.kpis.notOnPoDollars) || 0, slice.salesFactor),
    notOnPoQty: restateUnits(Number(data.kpis.notOnPoQty) || 0, scales),
  });
  return Object.assign({}, data, {
    kpis: kpis,
    salesmen: Array.isArray(data.salesmen) ? data.salesmen.map(scaleRow) : data.salesmen,
    linesByWriter: Array.isArray(data.linesByWriter) ? data.linesByWriter.map(scaleRow) : data.linesByWriter,
  });
}

export function restateQuotes(data: any, scales: WhatIfScales) {
  if (!data || !data.kpis) return data;
  if (restatesOpenOrderBook(scales.scenario)) {
    return applyOpenOrderQuotes(data, scales.scenario, scales.openOrder);
  }
  const slice = scales.window;
  const quoted = Number(data.kpis.quoted) || 0;
  const gp = Number(data.kpis.gp) || 0;
  const openQuoted = Number(data.kpis.openQuoted) || 0;
  const openGp = Number(data.kpis.openGp) || 0;
  const nextQuoted = scaleMoney(quoted, slice.salesFactor);
  const nextGp = scaleGp(quoted, gp, slice);
  const kpis = Object.assign({}, data.kpis, {
    quoted: nextQuoted,
    gp: nextGp,
    gpPct: moneyPct(nextGp, nextQuoted),
    openQuoted: scaleMoney(openQuoted, slice.salesFactor),
    openGp: scaleGp(openQuoted, openGp, slice),
  });
  return Object.assign({}, data, { kpis: kpis });
}

export function restateQuoteCustomers(data: any, scales: WhatIfScales) {
  if (!data) return data;
  if (restatesOpenOrderBook(scales.scenario)) {
    return applyOpenOrderQuoteCustomers(data, scales.scenario);
  }
  const slice = scales.window;
  function scaleRow(row: any) {
    if (!row) return row;
    const sales = scaleMoney(Number(row.sales) || 0, slice.salesFactor);
    const quotes = Number(row.quotes) || 0;
    return Object.assign({}, row, {
      sales: sales,
      avgQuote: quotes ? sales / quotes : scaleMoney(Number(row.avgQuote) || 0, slice.salesFactor),
    });
  }
  const kpis = data.kpis
    ? Object.assign({}, data.kpis, {
        avgQuote: scaleMoney(Number(data.kpis.avgQuote) || 0, slice.salesFactor),
      })
    : data.kpis;
  return Object.assign({}, data, {
    kpis: kpis,
    topSales: Array.isArray(data.topSales) ? data.topSales.map(scaleRow) : data.topSales,
    topFulfillment: Array.isArray(data.topFulfillment) ? data.topFulfillment.map(scaleRow) : data.topFulfillment,
    bottomFulfillment: Array.isArray(data.bottomFulfillment) ? data.bottomFulfillment.map(scaleRow) : data.bottomFulfillment,
    topAvg: Array.isArray(data.topAvg) ? data.topAvg.map(scaleRow) : data.topAvg,
    bottomAvg: Array.isArray(data.bottomAvg) ? data.bottomAvg.map(scaleRow) : data.bottomAvg,
  });
}
