import { num } from "./arQuery";

export type ArPaidKpiSlice = {
  invoices: number;
  paid: number;
  onTime: number;
  discount: number;
  dpoSum: number;
  dpoN: number;
};

export type ArPaidTimelineRaw = {
  month: string;
  disc_flag: string;
  invoices: number;
  on_time: number;
};

export type ArPaidRankedRow = {
  cust: string;
  name: string;
  invoices: number;
  pct: number;
  tenant?: string;
};

export type ArPaidSlice = {
  tag: string;
  kpis: ArPaidKpiSlice;
  timeline: ArPaidTimelineRaw[];
  discounts: { period: string; value: number }[];
  adjustments: { label: string; value: number }[];
  ranked: ArPaidRankedRow[];
  customers: string[];
  selectedCustomer: string;
};

export type ArPaidJson = {
  kpis: {
    invoices: number;
    paid: number;
    onTimePct: number;
    discount: number;
    dpo: number;
  };
  timeline: { month: string; discounted: number; nonDiscounted: number }[];
  discounts: { period: string; value: number }[];
  adjustments: { label: string; value: number }[];
  topOnTime: ArPaidRankedRow[];
  bottomOnTime: ArPaidRankedRow[];
  customers: string[];
  selectedCustomer: string;
};

export function kpiSliceFromRow(row: Record<string, unknown>): ArPaidKpiSlice {
  return {
    invoices: num(row.invoices),
    paid: num(row.paid),
    onTime: num(row.on_time),
    discount: num(row.discount),
    dpoSum: num(row.dpo_sum),
    dpoN: num(row.dpo_n),
  };
}

export function mergeArPaidSlices(parts: ArPaidSlice[]): ArPaidSlice {
  const kpis: ArPaidKpiSlice = { invoices: 0, paid: 0, onTime: 0, discount: 0, dpoSum: 0, dpoN: 0 };
  const timelineMap: Record<string, ArPaidTimelineRaw> = {};
  const discountMap: Record<string, number> = {};
  const adjMap: Record<string, number> = {};
  const ranked: ArPaidRankedRow[] = [];
  const customerSeen: Record<string, boolean> = {};
  const customers: string[] = [];
  let selectedCustomer = "";
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    kpis.invoices += part.kpis.invoices;
    kpis.paid += part.kpis.paid;
    kpis.onTime += part.kpis.onTime;
    kpis.discount += part.kpis.discount;
    kpis.dpoSum += part.kpis.dpoSum;
    kpis.dpoN += part.kpis.dpoN;
    if (!selectedCustomer && part.selectedCustomer) selectedCustomer = part.selectedCustomer;
    for (let t = 0; t < part.timeline.length; t++) {
      const row = part.timeline[t];
      const key = row.month + "\0" + row.disc_flag;
      if (!timelineMap[key]) {
        timelineMap[key] = { month: row.month, disc_flag: row.disc_flag, invoices: 0, on_time: 0 };
      }
      timelineMap[key].invoices += row.invoices;
      timelineMap[key].on_time += row.on_time;
    }
    for (let d = 0; d < part.discounts.length; d++) {
      const row = part.discounts[d];
      discountMap[row.period] = (discountMap[row.period] || 0) + row.value;
    }
    for (let a = 0; a < part.adjustments.length; a++) {
      const row = part.adjustments[a];
      adjMap[row.label] = (adjMap[row.label] || 0) + row.value;
    }
    for (let r = 0; r < part.ranked.length; r++) {
      ranked.push(Object.assign({}, part.ranked[r], { tenant: part.tag }));
    }
    for (let c = 0; c < part.customers.length; c++) {
      const label = part.customers[c];
      if (!label || customerSeen[label]) continue;
      customerSeen[label] = true;
      customers.push(label);
    }
  }
  customers.sort();
  const timeline = Object.keys(timelineMap)
    .sort()
    .map(function (key) {
      return timelineMap[key];
    });
  const discounts = Object.keys(discountMap)
    .sort()
    .map(function (period) {
      return { period: period, value: discountMap[period] };
    });
  const adjustments = Object.keys(adjMap)
    .map(function (label) {
      return { label: label, value: adjMap[label] };
    })
    .filter(function (row) {
      return Math.abs(row.value) > 0;
    })
    .sort(function (a, b) {
      return Math.abs(b.value) - Math.abs(a.value);
    })
    .slice(0, 12);
  return {
    tag: "all",
    kpis: kpis,
    timeline: timeline,
    discounts: discounts,
    adjustments: adjustments,
    ranked: ranked,
    customers: customers,
    selectedCustomer: selectedCustomer,
  };
}

function roundCents(value: number) {
  return Math.round(value * 100) / 100;
}

function presentAdjustments(rows: { label: string; value: number }[]) {
  return rows
    .map(function (row) {
      return { label: row.label, value: Math.abs(roundCents(row.value)) };
    })
    .filter(function (row) {
      return row.value > 0;
    });
}

export function presentArPaid(slice: ArPaidSlice, combined: boolean): ArPaidJson {
  const invoices = slice.kpis.invoices;
  const monthMap: Record<string, { discounted: number; nonDiscounted: number }> = {};
  for (let i = 0; i < slice.timeline.length; i++) {
    const row = slice.timeline[i];
    const month = String(row.month || "");
    if (!month) continue;
    if (!monthMap[month]) monthMap[month] = { discounted: 0, nonDiscounted: 0 };
    const invoicesN = num(row.invoices);
    const pct = invoicesN ? (num(row.on_time) / invoicesN) * 100 : 0;
    if (String(row.disc_flag || "") === "Discounted Customer") monthMap[month].discounted = pct;
    else monthMap[month].nonDiscounted = pct;
  }
  const timeline = Object.keys(monthMap)
    .sort()
    .map(function (month) {
      return {
        month: month,
        discounted: monthMap[month].discounted,
        nonDiscounted: monthMap[month].nonDiscounted,
      };
    });
  const ranked = slice.ranked.map(function (row) {
    const base = {
      cust: row.cust,
      name: row.name,
      invoices: row.invoices,
      pct: row.pct,
    };
    if (combined && row.tenant) return Object.assign(base, { tenant: row.tenant });
    return base;
  });
  const byPct = ranked.slice().sort(function (a, b) {
    return b.pct - a.pct;
  });
  return {
    kpis: {
      invoices: invoices,
      paid: slice.kpis.paid,
      onTimePct: invoices ? (slice.kpis.onTime / invoices) * 100 : 0,
      discount: slice.kpis.discount,
      dpo: slice.kpis.dpoN ? slice.kpis.dpoSum / slice.kpis.dpoN : 0,
    },
    timeline: timeline,
    discounts: slice.discounts,
    adjustments: presentAdjustments(slice.adjustments),
    topOnTime: byPct.slice(0, 5),
    bottomOnTime: byPct.slice(-5).reverse(),
    customers: slice.customers,
    selectedCustomer: slice.selectedCustomer,
  };
}
