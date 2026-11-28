import { isPoWhatIfKind, roundMoney, roundPct, type WhatIfScenario } from "./apply";
import { whatIfLabel } from "./scenario";

function noteFor(scenario: WhatIfScenario) {
  return whatIfLabel(scenario) + ". These amounts are the what-if, not the original purchasing numbers.";
}

function num(value: unknown) {
  return Number(value) || 0;
}

function moneyOrNull(value: unknown, factor: number) {
  if (value == null || value === "") return value;
  return roundMoney(num(value) * factor);
}

function addDays(iso: unknown, days: number) {
  const raw = String(iso || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return iso;
  const dt = new Date(raw + "T00:00:00Z");
  if (Number.isNaN(dt.getTime())) return iso;
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function isNoPromise(row: any) {
  const why = String((row && row.whyLate) || "").toLowerCase();
  return why.indexOf("no promise") >= 0 || why.indexOf("aged") >= 0 || String((row && row.dueDate) || "") === "";
}

function largestVendor(rows: any[]) {
  if (!Array.isArray(rows) || !rows.length) return "";
  let best = "";
  let bestVal = -1;
  for (let i = 0; i < rows.length; i++) {
    const vendor = String((rows[i] && rows[i].vendor) || (rows[i] && rows[i].label) || "");
    const value = num(rows[i] && (rows[i].openValue != null ? rows[i].openValue : rows[i].value));
    if (vendor && value > bestVal) {
      best = vendor;
      bestVal = value;
    }
  }
  return best;
}

function topVendorNames(rows: any[], n: number) {
  const ranked = Array.isArray(rows)
    ? rows.slice().sort(function (a, b) {
        return num(b && (b.openValue != null ? b.openValue : b.value)) - num(a && (a.openValue != null ? a.openValue : a.value));
      })
    : [];
  const names: string[] = [];
  for (let i = 0; i < ranked.length && names.length < n; i++) {
    const name = String((ranked[i] && (ranked[i].vendor || ranked[i].label)) || "");
    if (name && names.indexOf(name) < 0) names.push(name);
  }
  return names;
}

function vendorHit(names: string[], vendor: string) {
  const v = String(vendor || "").trim().toLowerCase();
  for (let i = 0; i < names.length; i++) {
    if (String(names[i] || "").trim().toLowerCase() === v) return true;
  }
  return false;
}

function recountOpen(rows: any[]) {
  let openValue = 0;
  let poCount = 0;
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < rows.length; i++) {
    const open = num(rows[i] && rows[i].openValue);
    if (!(open > 0)) continue;
    openValue += open;
    const poNum = String((rows[i] && rows[i].poNum) || "");
    if (poNum) {
      if (!seen[poNum]) {
        seen[poNum] = true;
        poCount += 1;
      }
    } else {
      poCount += 1;
    }
  }
  return { openValue: roundMoney(openValue), poCount: poCount, matching: poCount, loaded: rows.length };
}

function takeDollarsFromLargest(rows: any[], dollars: number) {
  let left = Math.max(0, dollars);
  const ranked = rows
    .map(function (row, index) {
      return { row: row, index: index, open: num(row && row.openValue) };
    })
    .sort(function (a, b) {
      return b.open - a.open;
    });
  const next = rows.slice();
  for (let i = 0; i < ranked.length && left > 0; i++) {
    const take = Math.min(ranked[i].open, left);
    const row = next[ranked[i].index];
    next[ranked[i].index] = Object.assign({}, row, {
      openValue: roundMoney(ranked[i].open - take),
    });
    left -= take;
  }
  return next;
}

export function restatePurchasingOverview(data: any, scenario: WhatIfScenario) {
  if (!data || !data.kpis || !isPoWhatIfKind(scenario.kind)) return data;
  const amount = num(scenario.amount);
  const kpis = data.kpis;
  const openValue = num(kpis.openPoValue);
  const ordered = num(kpis.orderedValueYtd);
  const received = num(kpis.receivedValueYtd);

  if (scenario.kind === "po-open-pct") {
    const factor = Math.max(0, 1 - amount / 100);
    return Object.assign({}, data, {
      kpis: Object.assign({}, kpis, {
        openPoValue: roundMoney(openValue * factor),
        openPoCount: kpis.openPoCount == null ? kpis.openPoCount : roundPct(num(kpis.openPoCount) * factor),
      }),
      topVendors: Array.isArray(data.topVendors)
        ? data.topVendors.map(function (row: any) {
            if (!row) return row;
            return Object.assign({}, row, {
              value: roundMoney(num(row.value) * factor),
              count: roundPct(num(row.count) * factor),
            });
          })
        : data.topVendors,
      whatIfNote: noteFor(scenario),
    });
  }

  if (scenario.kind === "po-commit-amt") {
    const take = Math.min(openValue, Math.max(0, amount));
    const factor = openValue > 0 ? (openValue - take) / openValue : 1;
    return Object.assign({}, data, {
      kpis: Object.assign({}, kpis, { openPoValue: roundMoney(openValue - take) }),
      topVendors: Array.isArray(data.topVendors)
        ? data.topVendors.map(function (row: any) {
            if (!row) return row;
            return Object.assign({}, row, { value: roundMoney(num(row.value) * factor) });
          })
        : data.topVendors,
      whatIfNote: noteFor(scenario),
    });
  }

  if (scenario.kind === "po-activity-pct") {
    const factor = 1 + amount / 100;
    return Object.assign({}, data, {
      kpis: Object.assign({}, kpis, { orderedValueYtd: roundMoney(ordered * factor) }),
      monthly: Array.isArray(data.monthly)
        ? data.monthly.map(function (row: any) {
            if (!row) return row;
            return Object.assign({}, row, { ordered: roundMoney(num(row.ordered) * factor) });
          })
        : data.monthly,
      whatIfNote: noteFor(scenario),
    });
  }

  if (scenario.kind === "po-receive-pct") {
    const take = openValue * (amount / 100);
    return Object.assign({}, data, {
      kpis: Object.assign({}, kpis, {
        openPoValue: roundMoney(Math.max(0, openValue - take)),
        receivedValueYtd: kpis.receivedValueYtd == null ? kpis.receivedValueYtd : roundMoney(received + take),
      }),
      whatIfNote: noteFor(scenario),
    });
  }

  if (scenario.kind === "po-top-price") {
    const factor = Math.max(0, 1 - amount / 100);
    const names = topVendorNames(data.topVendors || [], 5);
    let nextOpen = openValue;
    const topVendors = Array.isArray(data.topVendors)
      ? data.topVendors.map(function (row: any) {
          if (!row || !vendorHit(names, row.label)) return row;
          const before = num(row.value);
          const after = roundMoney(before * factor);
          nextOpen -= before - after;
          return Object.assign({}, row, { value: after });
        })
      : data.topVendors;
    return Object.assign({}, data, {
      kpis: Object.assign({}, kpis, { openPoValue: roundMoney(Math.max(0, nextOpen)) }),
      topVendors: topVendors,
      whatIfNote: noteFor(scenario),
    });
  }

  return data;
}

export function restatePurchasingOpenPos(data: any, scenario: WhatIfScenario) {
  if (!data || !isPoWhatIfKind(scenario.kind)) return data;
  const amount = num(scenario.amount);
  const rows = Array.isArray(data.rows) ? data.rows : [];

  if (scenario.kind === "po-open-pct") {
    const factor = Math.max(0, 1 - amount / 100);
    const next = rows.map(function (row: any) {
      if (!row) return row;
      return Object.assign({}, row, { openValue: moneyOrNull(row.openValue, factor) });
    });
    return Object.assign({}, data, {
      rows: next,
      totals: Object.assign({}, data.totals || {}, recountOpen(next)),
      whatIfNote: noteFor(scenario),
    });
  }

  if (scenario.kind === "po-commit-amt") {
    const next = takeDollarsFromLargest(rows, amount);
    return Object.assign({}, data, {
      rows: next,
      totals: Object.assign({}, data.totals || {}, recountOpen(next)),
      whatIfNote: noteFor(scenario),
    });
  }

  if (scenario.kind === "po-older") {
    const next = rows.map(function (row: any) {
      if (!row || !(num(row.ageDays) > amount)) return row;
      return Object.assign({}, row, { openValue: 0 });
    });
    return Object.assign({}, data, {
      rows: next,
      totals: Object.assign({}, data.totals || {}, recountOpen(next)),
      whatIfNote: noteFor(scenario),
    });
  }

  if (scenario.kind === "po-receive-pct") {
    const factor = Math.max(0, 1 - amount / 100);
    const next = rows.map(function (row: any) {
      if (!row) return row;
      return Object.assign({}, row, { openValue: moneyOrNull(row.openValue, factor) });
    });
    return Object.assign({}, data, {
      rows: next,
      totals: Object.assign({}, data.totals || {}, recountOpen(next)),
      whatIfNote: noteFor(scenario),
    });
  }

  if (scenario.kind === "po-top-price") {
    const factor = Math.max(0, 1 - amount / 100);
    const names = topVendorNames(rows, 5);
    const next = rows.map(function (row: any) {
      if (!row || !vendorHit(names, row.vendor)) return row;
      return Object.assign({}, row, { openValue: moneyOrNull(row.openValue, factor), totalValue: moneyOrNull(row.totalValue, factor) });
    });
    return Object.assign({}, data, {
      rows: next,
      totals: Object.assign({}, data.totals || {}, recountOpen(next)),
      whatIfNote: noteFor(scenario),
    });
  }

  if (scenario.kind === "po-delay-days") {
    const vendor = largestVendor(rows);
    const next = rows.map(function (row: any) {
      if (!row || !vendorHit([vendor], row.vendor)) return row;
      return Object.assign({}, row, {
        ageDays: row.ageDays == null ? row.ageDays : roundPct(num(row.ageDays) + amount),
        dueDate: addDays(row.dueDate, amount),
      });
    });
    return Object.assign({}, data, { rows: next, whatIfNote: noteFor(scenario) });
  }

  return data;
}

export function restatePurchasingVendors(data: any, scenario: WhatIfScenario) {
  if (!data || !isPoWhatIfKind(scenario.kind)) return data;
  const amount = num(scenario.amount);
  const rows = Array.isArray(data.rows) ? data.rows : [];

  if (scenario.kind === "po-open-pct" || scenario.kind === "po-receive-pct") {
    const factor = Math.max(0, 1 - amount / 100);
    return Object.assign({}, data, {
      rows: rows.map(function (row: any) {
        if (!row) return row;
        return Object.assign({}, row, { openValue: moneyOrNull(row.openValue, factor) });
      }),
      whatIfNote: noteFor(scenario),
    });
  }

  if (scenario.kind === "po-top-price") {
    const factor = Math.max(0, 1 - amount / 100);
    const names = topVendorNames(rows, 5);
    return Object.assign({}, data, {
      rows: rows.map(function (row: any) {
        if (!row || !vendorHit(names, row.vendor)) return row;
        return Object.assign({}, row, {
          openValue: moneyOrNull(row.openValue, factor),
          orderedYtd: moneyOrNull(row.orderedYtd, factor),
        });
      }),
      whatIfNote: noteFor(scenario),
    });
  }

  if (scenario.kind === "po-activity-pct") {
    const factor = 1 + amount / 100;
    return Object.assign({}, data, {
      rows: rows.map(function (row: any) {
        if (!row) return row;
        return Object.assign({}, row, { orderedYtd: moneyOrNull(row.orderedYtd, factor) });
      }),
      whatIfNote: noteFor(scenario),
    });
  }

  if (scenario.kind === "po-delay-days") {
    const vendor = largestVendor(rows);
    return Object.assign({}, data, {
      rows: rows.map(function (row: any) {
        if (!row || !vendorHit([vendor], row.vendor)) return row;
        return Object.assign({}, row, {
          avgLeadDays: row.avgLeadDays == null ? row.avgLeadDays : roundPct(num(row.avgLeadDays) + amount),
          overdueOpens: row.overdueOpens == null ? row.overdueOpens : num(row.overdueOpens) + num(row.openCount),
        });
      }),
      whatIfNote: noteFor(scenario),
    });
  }

  if (scenario.kind === "po-commit-amt") {
    const next = takeDollarsFromLargest(
      rows.map(function (row: any) {
        return Object.assign({}, row, { openValue: row.openValue });
      }),
      amount
    );
    return Object.assign({}, data, { rows: next, whatIfNote: noteFor(scenario) });
  }

  return data;
}

export function restatePurchasingReceipts(data: any, scenario: WhatIfScenario) {
  if (!data || !data.kpis || !isPoWhatIfKind(scenario.kind)) return data;
  if (scenario.kind !== "po-activity-pct") return data;
  const factor = 1 + num(scenario.amount) / 100;
  return Object.assign({}, data, {
    kpis: Object.assign({}, data.kpis, {
      ytdValue: moneyOrNull(data.kpis.ytdValue, factor),
      mtdValue: moneyOrNull(data.kpis.mtdValue, factor),
    }),
    monthly: Array.isArray(data.monthly)
      ? data.monthly.map(function (row: any) {
          if (!row) return row;
          return Object.assign({}, row, { received: roundMoney(num(row.received) * factor) });
        })
      : data.monthly,
    whatIfNote: noteFor(scenario),
  });
}

export function restatePurchasingLate(data: any, scenario: WhatIfScenario) {
  if (!data || !isPoWhatIfKind(scenario.kind)) return data;
  const amount = num(scenario.amount);
  const rows = Array.isArray(data.rows) ? data.rows : [];

  if (scenario.kind === "po-older") {
    const next = rows.filter(function (row: any) {
      return !(num(row && row.ageDays) > amount);
    });
    return Object.assign({}, data, {
      rows: next,
      totals: Object.assign({}, data.totals || {}, recountOpen(next), { poCount: recountOpen(next).poCount }),
      whatIfNote: noteFor(scenario),
    });
  }

  if (scenario.kind === "po-no-promise") {
    const next = rows.filter(function (row: any) {
      return !isNoPromise(row);
    });
    const dropped = rows.length - next.length;
    const totals = data.totals || {};
    return Object.assign({}, data, {
      rows: next,
      totals: Object.assign({}, totals, recountOpen(next), {
        agedNoDue: 0,
        agedNoDueValue: 0,
        pastPromise: totals.pastPromise,
      }),
      whatIfNote: noteFor(scenario),
      droppedNoPromise: dropped,
    });
  }

  if (scenario.kind === "po-delay-days") {
    const vendor = largestVendor(rows);
    const next = rows.map(function (row: any) {
      if (!row || !vendorHit([vendor], row.vendor)) return row;
      return Object.assign({}, row, {
        ageDays: row.ageDays == null ? row.ageDays : roundPct(num(row.ageDays) + amount),
        dueDate: addDays(row.dueDate, amount),
        whyLate: "Past promise",
      });
    });
    return Object.assign({}, data, { rows: next, whatIfNote: noteFor(scenario) });
  }

  if (scenario.kind === "po-open-pct" || scenario.kind === "po-receive-pct") {
    const factor = Math.max(0, 1 - amount / 100);
    const next = rows.map(function (row: any) {
      if (!row) return row;
      return Object.assign({}, row, { openValue: moneyOrNull(row.openValue, factor) });
    });
    return Object.assign({}, data, {
      rows: next,
      totals: Object.assign({}, data.totals || {}, { openValue: recountOpen(next).openValue }),
      whatIfNote: noteFor(scenario),
    });
  }

  return data;
}

export function restatesPurchasingBook(scenario: WhatIfScenario) {
  return isPoWhatIfKind(scenario.kind);
}
