import { clampRate } from "../opsQuery";
import { isOpsWhatIfKind, roundMoney, roundPct, type WhatIfScenario } from "./apply";
import { whatIfLabel } from "./scenario";

function noteFor(scenario: WhatIfScenario) {
  return whatIfLabel(scenario) + ". These amounts are the what-if, not the original operations numbers.";
}

function num(value: unknown) {
  return Number(value) || 0;
}

function scaleRank(rows: any[], factor: number) {
  if (!Array.isArray(rows)) return rows;
  return rows.map(function (row) {
    if (!row || row.value == null) return row;
    return Object.assign({}, row, { value: roundPct(num(row.value) * factor) });
  });
}

function scaleWarehouseQty(rows: any[], factor: number) {
  if (!Array.isArray(rows)) return rows;
  return rows.map(function (row) {
    if (!row) return row;
    return Object.assign({}, row, { qtyBo: roundPct(num(row.qtyBo) * factor) });
  });
}

function scaleBoMonth(rows: any[], factor: number) {
  if (!Array.isArray(rows)) return rows;
  return rows.map(function (row) {
    if (!row) return row;
    return Object.assign({}, row, { bo: roundPct(num(row.bo) * factor) });
  });
}

function prodMatches(label: string, prod: string) {
  const a = String(label || "").trim().toLowerCase();
  const b = String(prod || "").trim().toLowerCase();
  if (!a || !b) return false;
  return a === b || b.indexOf(a) === 0 || a.indexOf(b) === 0;
}

function recountOpen(orders: any[]) {
  const seen: Record<string, boolean> = {};
  let lines = 0;
  let qtyBo = 0;
  let openAmt = 0;
  let ageSum = 0;
  let ageN = 0;
  for (let i = 0; i < orders.length; i++) {
    const row = orders[i];
    const bo = num(row && row.qtyBo);
    if (!(bo > 0)) continue;
    lines += 1;
    qtyBo += bo;
    openAmt += num(row && row.openAmt);
    const age = num(row && row.orderAge);
    if (age > 0) {
      ageSum += age;
      ageN += 1;
    }
    const orderNum = String((row && row.orderNum) || "");
    if (orderNum) seen[orderNum] = true;
  }
  let ordersN = 0;
  for (const key in seen) {
    if (Object.prototype.hasOwnProperty.call(seen, key)) ordersN += 1;
  }
  return {
    orders: ordersN,
    lines: lines,
    previewLines: orders.length,
    matchingLines: lines,
    orderAge: ageN ? roundPct(ageSum / ageN) : 0,
    openAmt: roundMoney(openAmt),
    qtyBo: roundPct(qtyBo),
  };
}

function finishKpis(kpis: any, ordered: number, shipped: number, boQty: number) {
  const next = Object.assign({}, kpis, {
    ordered: roundPct(ordered),
    shipped: roundPct(shipped),
    boQty: roundPct(boQty),
    fillRate: clampRate(shipped, ordered),
    backorderRate: clampRate(boQty, ordered),
  });
  return next;
}

function finishOverview(data: any, scenario: WhatIfScenario, kpis: any, extra?: Record<string, unknown>) {
  return Object.assign({}, data, extra || {}, { kpis: kpis, whatIfNote: noteFor(scenario) });
}

export function restateOpsOverview(data: any, scenario: WhatIfScenario) {
  if (!data || !data.kpis || !isOpsWhatIfKind(scenario.kind)) return data;
  const kpis = data.kpis;
  const ordered = num(kpis.ordered);
  const shipped = num(kpis.shipped);
  const boQty = num(kpis.boQty);
  const amount = num(scenario.amount);

  if (scenario.kind === "ops-fill-target") {
    const target = Math.max(0, Math.min(1, amount / 100));
    const nextShipped = ordered * target;
    const nextBo = Math.max(0, ordered - nextShipped);
    const nextKpis = finishKpis(kpis, ordered, nextShipped, nextBo);
    const rates = Array.isArray(data.rates)
      ? data.rates.map(function (row: any) {
          if (!row) return row;
          return Object.assign({}, row, {
            fillPct: roundPct(target * 100),
            bo: roundPct((1 - target) * 100),
          });
        })
      : data.rates;
    return finishOverview(data, scenario, nextKpis, { rates: rates });
  }

  if (scenario.kind === "ops-bo-pct") {
    const factor = Math.max(0, 1 - amount / 100);
    const take = boQty * (amount / 100);
    const nextBo = boQty * factor;
    const nextShipped = shipped + take;
    const nextKpis = finishKpis(kpis, ordered, nextShipped, nextBo);
    const rates = Array.isArray(data.rates)
      ? data.rates.map(function (row: any) {
          if (!row) return row;
          return Object.assign({}, row, { bo: roundPct(num(row.bo) * factor) });
        })
      : data.rates;
    return finishOverview(data, scenario, nextKpis, { rates: rates });
  }

  return data;
}

export function restateOpsBackorders(data: any, scenario: WhatIfScenario) {
  if (!data || !isOpsWhatIfKind(scenario.kind)) return data;
  const amount = num(scenario.amount);

  if (scenario.kind === "ops-bo-pct") {
    const factor = Math.max(0, 1 - amount / 100);
    const openOrders = Array.isArray(data.openOrders)
      ? data.openOrders.map(function (row: any) {
          if (!row) return row;
          return Object.assign({}, row, {
            qtyBo: roundPct(num(row.qtyBo) * factor),
            openAmt: roundMoney(num(row.openAmt) * factor),
          });
        })
      : data.openOrders;
    const totals = data.totals
      ? Object.assign({}, data.totals, {
          qtyBo: roundPct(num(data.totals.qtyBo) * factor),
          openAmt: roundMoney(num(data.totals.openAmt) * factor),
        })
      : data.totals;
    return Object.assign({}, data, {
      byWarehouse: scaleWarehouseQty(data.byWarehouse, factor),
      byProd: scaleRank(data.byProd, factor),
      boByMonth: scaleBoMonth(data.boByMonth, factor),
      openOrders: openOrders,
      totals: totals,
      whatIfNote: noteFor(scenario),
    });
  }

  if (scenario.kind === "ops-bo-older") {
    const cutoff = amount;
    const openOrders = Array.isArray(data.openOrders)
      ? data.openOrders.map(function (row: any) {
          if (!row) return row;
          if (!(num(row.orderAge) > cutoff)) return row;
          return Object.assign({}, row, { qtyBo: 0, openAmt: 0 });
        })
      : data.openOrders;
    const remaining = Array.isArray(openOrders)
      ? openOrders.filter(function (row: any) {
          return num(row && row.qtyBo) > 0;
        })
      : [];
    const byWarehouse: { warehouse: string; qtyBo: number }[] = [];
    const whseMap: Record<string, number> = {};
    const prodMap: Record<string, number> = {};
    for (let i = 0; i < remaining.length; i++) {
      const row = remaining[i];
      const warehouse = String(row.warehouse || "Unknown");
      const prod = String(row.prod || "Unknown");
      whseMap[warehouse] = (whseMap[warehouse] || 0) + num(row.qtyBo);
      prodMap[prod] = (prodMap[prod] || 0) + num(row.qtyBo);
    }
    for (const warehouse in whseMap) {
      if (Object.prototype.hasOwnProperty.call(whseMap, warehouse)) {
        byWarehouse.push({ warehouse: warehouse, qtyBo: roundPct(whseMap[warehouse]) });
      }
    }
    const byProd: { label: string; value: number }[] = [];
    for (const prod in prodMap) {
      if (Object.prototype.hasOwnProperty.call(prodMap, prod)) {
        byProd.push({ label: prod, value: roundPct(prodMap[prod]) });
      }
    }
    byProd.sort(function (a, b) {
      return b.value - a.value;
    });
    return Object.assign({}, data, {
      byWarehouse: byWarehouse,
      byProd: byProd.slice(0, Array.isArray(data.byProd) ? data.byProd.length : 12),
      openOrders: openOrders,
      totals: Object.assign({}, data.totals || {}, recountOpen(Array.isArray(openOrders) ? openOrders : [])),
      whatIfNote: noteFor(scenario),
    });
  }

  if (scenario.kind === "ops-bo-top") {
    const n = Math.max(1, Math.round(amount));
    const ranked = Array.isArray(data.byProd)
      ? data.byProd.slice().sort(function (a: any, b: any) {
          return num(b && b.value) - num(a && a.value);
        })
      : [];
    const cut = ranked.slice(0, n);
    const byProd = Array.isArray(data.byProd)
      ? data.byProd.map(function (row: any) {
          if (!row) return row;
          for (let i = 0; i < cut.length; i++) {
            if (prodMatches(cut[i].label, row.label)) {
              return Object.assign({}, row, { value: 0 });
            }
          }
          return row;
        })
      : data.byProd;
    const openOrders = Array.isArray(data.openOrders)
      ? data.openOrders.map(function (row: any) {
          if (!row) return row;
          for (let i = 0; i < cut.length; i++) {
            if (prodMatches(cut[i].label, row.prod)) {
              return Object.assign({}, row, { qtyBo: 0, openAmt: 0 });
            }
          }
          return row;
        })
      : data.openOrders;
    const remaining = Array.isArray(openOrders)
      ? openOrders.filter(function (row: any) {
          return num(row && row.qtyBo) > 0;
        })
      : [];
    const byWarehouse: { warehouse: string; qtyBo: number }[] = [];
    const whseMap: Record<string, number> = {};
    for (let i = 0; i < remaining.length; i++) {
      const warehouse = String(remaining[i].warehouse || "Unknown");
      whseMap[warehouse] = (whseMap[warehouse] || 0) + num(remaining[i].qtyBo);
    }
    for (const warehouse in whseMap) {
      if (Object.prototype.hasOwnProperty.call(whseMap, warehouse)) {
        byWarehouse.push({ warehouse: warehouse, qtyBo: roundPct(whseMap[warehouse]) });
      }
    }
    return Object.assign({}, data, {
      byWarehouse: byWarehouse.length ? byWarehouse : data.byWarehouse,
      byProd: byProd,
      openOrders: openOrders,
      totals: Object.assign({}, data.totals || {}, recountOpen(Array.isArray(openOrders) ? openOrders : [])),
      whatIfNote: noteFor(scenario),
    });
  }

  return data;
}

export function restateOpsWriters(data: any, scenario: WhatIfScenario) {
  if (!data || !isOpsWhatIfKind(scenario.kind)) return data;
  if (scenario.kind !== "ops-writer-pct") return data;
  const factor = 1 + num(scenario.amount) / 100;
  const monthly = Array.isArray(data.monthly)
    ? data.monthly.map(function (row: any) {
        if (!row) return row;
        return Object.assign({}, row, {
          orders: roundPct(num(row.orders) * factor),
          lines: roundPct(num(row.lines) * factor),
        });
      })
    : data.monthly;
  return Object.assign({}, data, {
    ordersByWriter: scaleRank(data.ordersByWriter, factor),
    linesByWriter: scaleRank(data.linesByWriter, factor),
    monthly: monthly,
    whatIfNote: noteFor(scenario),
  });
}

function binStartsAfterThree(label: string) {
  const start = Number(String(label || "").split("-")[0]);
  return Number.isFinite(start) && start >= 3;
}

function shrinkDelayDays(days: number, factor: number) {
  if (!(days > 3)) return days;
  return roundPct(3 + (days - 3) * factor);
}

export function restateOpsCycleTimes(data: any, scenario: WhatIfScenario) {
  if (!data || !data.kpis || !isOpsWhatIfKind(scenario.kind)) return data;
  if (scenario.kind !== "ops-cycle-delay") return data;
  const factor = Math.max(0, 1 - num(scenario.amount) / 100);
  const kpis = data.kpis;
  const d4to7 = num(kpis.d4to7);
  const d8to30 = num(kpis.d8to30);
  const moved = (d4to7 + d8to30) * (1 - factor);
  const nextKpis = Object.assign({}, kpis, {
    typicalAvg: shrinkDelayDays(num(kpis.typicalAvg), factor),
    outlierN: roundPct(num(kpis.outlierN) * factor),
    d1to3: roundPct(num(kpis.d1to3) + moved),
    d4to7: roundPct(d4to7 * factor),
    d8to30: roundPct(d8to30 * factor),
  });
  let movedHist = 0;
  const histogram = Array.isArray(data.histogram)
    ? data.histogram.map(function (row: any) {
        if (!row) return row;
        if (!binStartsAfterThree(String(row.label || ""))) return row;
        const next = roundPct(num(row.value) * factor);
        movedHist += num(row.value) - next;
        return Object.assign({}, row, { value: next });
      })
    : data.histogram;
  const nextHistogram = Array.isArray(histogram)
    ? histogram.map(function (row: any) {
        if (!row || String(row.label || "") !== "0-3") return row;
        return Object.assign({}, row, { value: roundPct(num(row.value) + movedHist) });
      })
    : histogram;
  function shrinkRows(rows: any[]) {
    if (!Array.isArray(rows)) return rows;
    return rows.map(function (row) {
      if (!row) return row;
      return Object.assign({}, row, { days: shrinkDelayDays(num(row.days), factor) });
    });
  }
  return Object.assign({}, data, {
    kpis: nextKpis,
    histogram: nextHistogram,
    largest: shrinkRows(data.largest),
    outliers: shrinkRows(data.outliers),
    whatIfNote: noteFor(scenario),
  });
}

export function restateOpsWarehouse(data: any, scenario: WhatIfScenario) {
  if (!data || !data.kpis || !isOpsWhatIfKind(scenario.kind)) return data;

  if (scenario.kind === "ops-whse-ex") {
    return Object.assign({}, data, {
      kpis: Object.assign({}, data.kpis, {
        exceptionSkus: 0,
        fillFromStock: 1,
        agedShort: 0,
      }),
      exceptions: [],
      totalExceptions: 0,
      aging: Array.isArray(data.aging) ? [] : data.aging,
      whatIfNote: noteFor(scenario),
    });
  }

  if (scenario.kind === "ops-fill-stock") {
    const exceptions = Array.isArray(data.exceptions)
      ? data.exceptions
          .map(function (row: any) {
            if (!row) return row;
            const avail = Math.max(0, num(row.avail));
            const shortQty = Math.max(0, num(row.shortQty));
            const bo = Math.max(0, num(row.bo));
            const cover = Math.min(shortQty || bo, avail);
            const nextShort = Math.max(0, shortQty - cover);
            const nextBo = Math.max(0, bo - cover);
            return Object.assign({}, row, {
              avail: roundPct(avail - cover),
              shortQty: roundPct(nextShort),
              bo: roundPct(nextBo),
            });
          })
          .filter(function (row: any) {
            return num(row && row.shortQty) > 0 || num(row && row.bo) > num(row && row.avail);
          })
      : data.exceptions;
    const remaining = Array.isArray(exceptions) ? exceptions.length : 0;
    return Object.assign({}, data, {
      kpis: Object.assign({}, data.kpis, {
        exceptionSkus: remaining,
        fillFromStock: remaining ? data.kpis.fillFromStock : 1,
      }),
      exceptions: exceptions,
      totalExceptions: remaining,
      whatIfNote: noteFor(scenario),
    });
  }

  return data;
}

export function restatesOpsBook(scenario: WhatIfScenario) {
  return isOpsWhatIfKind(scenario.kind);
}
