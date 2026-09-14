export const CUSTOMER_SCORE_STORAGE_KEY = "mcubed.customerScorecard.weights.v1";

export type CustomerScoreMetricId =
  | "sales"
  | "gpPct"
  | "growth"
  | "onTime"
  | "conversion";

export type CustomerScoreWeights = Record<CustomerScoreMetricId, number>;

export type CustomerScoreMetric = {
  id: CustomerScoreMetricId;
  name: string;
  short: string;
  why: string;
  source: string;
  color: string;
};

export const CUSTOMER_SCORE_METRICS: CustomerScoreMetric[] = [
  {
    id: "sales",
    name: "Sales volume",
    short: "Sales",
    why: "How much merchandise the customer buys. Large accounts should not disappear behind a thin-margin specialist.",
    source: "Invoice header mdse_amt",
    color: "#c2185b",
  },
  {
    id: "gpPct",
    name: "Gross profit %",
    short: "GP%",
    why: "Quality of the revenue. A smaller high-margin account can outrank a large low-margin one.",
    source: "Invoice inv_net_gp_dollar / mdse_amt",
    color: "#7c4dff",
  },
  {
    id: "growth",
    name: "Year-over-year growth",
    short: "Growth",
    why: "Trajectory. Expanding accounts are more valuable than shrinking ones at the same current volume.",
    source: "Invoice YTD vs last-year YTD mdse_amt",
    color: "#42a5f5",
  },
  {
    id: "onTime",
    name: "On-time payment",
    short: "Pay",
    why: "Cash and credit risk. Paying by due date is a better relationship than high sales that sit in overdue AR.",
    source: "Paid AR paid_date vs invoice due_date",
    color: "#26a69a",
  },
  {
    id: "conversion",
    name: "Quote conversion",
    short: "Quotes",
    why: "Win rate. Quotes that become orders show engagement; a quote-heavy account that rarely converts is weaker.",
    source: "Quotes converted / quotes written",
    color: "#ffa726",
  },
];

export const DEFAULT_CUSTOMER_SCORE_WEIGHTS: CustomerScoreWeights = {
  sales: 20,
  gpPct: 20,
  growth: 20,
  onTime: 20,
  conversion: 20,
};

const METRIC_IDS: CustomerScoreMetricId[] = [];
for (let i = 0; i < CUSTOMER_SCORE_METRICS.length; i++) {
  METRIC_IDS.push(CUSTOMER_SCORE_METRICS[i].id);
}

function isMetricId(value: string): value is CustomerScoreMetricId {
  return METRIC_IDS.indexOf(value as CustomerScoreMetricId) >= 0;
}

export function emptyCustomerScoreLocks(): Record<CustomerScoreMetricId, boolean> {
  return {
    sales: false,
    gpPct: false,
    growth: false,
    onTime: false,
    conversion: false,
  };
}

function allocateIntegers(
  ids: CustomerScoreMetricId[],
  current: CustomerScoreWeights,
  total: number
): Partial<CustomerScoreWeights> {
  const out: Partial<CustomerScoreWeights> = {};
  if (!ids.length) return out;
  if (total <= 0) {
    for (let i = 0; i < ids.length; i++) out[ids[i]] = 0;
    return out;
  }

  let rawSum = 0;
  for (let i = 0; i < ids.length; i++) rawSum += current[ids[i]] || 0;

  const floors: { id: CustomerScoreMetricId; n: number; frac: number }[] = [];
  let used = 0;
  for (let i = 0; i < ids.length; i++) {
    const raw = rawSum > 0 ? (total * (current[ids[i]] || 0)) / rawSum : total / ids.length;
    const n = Math.floor(raw);
    floors.push({ id: ids[i], n: n, frac: raw - n });
    used += n;
  }

  floors.sort(function (a, b) {
    if (b.frac !== a.frac) return b.frac - a.frac;
    return a.id < b.id ? -1 : 1;
  });

  let leftover = total - used;
  for (let i = 0; leftover > 0 && i < floors.length; i++) {
    floors[i].n += 1;
    leftover -= 1;
  }

  for (let i = 0; i < floors.length; i++) out[floors[i].id] = floors[i].n;
  return out;
}

export function sumWeights(weights: CustomerScoreWeights): number {
  let sum = 0;
  for (let i = 0; i < METRIC_IDS.length; i++) sum += weights[METRIC_IDS[i]] || 0;
  return sum;
}

export function normalizeCustomerScoreWeights(input: Partial<CustomerScoreWeights> | null): CustomerScoreWeights {
  const next: CustomerScoreWeights = {
    sales: Math.max(0, Math.round(Number(input && input.sales) || 0)),
    gpPct: Math.max(0, Math.round(Number(input && input.gpPct) || 0)),
    growth: Math.max(0, Math.round(Number(input && input.growth) || 0)),
    onTime: Math.max(0, Math.round(Number(input && input.onTime) || 0)),
    conversion: Math.max(0, Math.round(Number(input && input.conversion) || 0)),
  };
  const total = sumWeights(next);
  if (total === 100) return next;
  if (total <= 0) {
    return {
      sales: DEFAULT_CUSTOMER_SCORE_WEIGHTS.sales,
      gpPct: DEFAULT_CUSTOMER_SCORE_WEIGHTS.gpPct,
      growth: DEFAULT_CUSTOMER_SCORE_WEIGHTS.growth,
      onTime: DEFAULT_CUSTOMER_SCORE_WEIGHTS.onTime,
      conversion: DEFAULT_CUSTOMER_SCORE_WEIGHTS.conversion,
    };
  }
  const allocated = allocateIntegers(METRIC_IDS, next, 100);
  return {
    sales: allocated.sales || 0,
    gpPct: allocated.gpPct || 0,
    growth: allocated.growth || 0,
    onTime: allocated.onTime || 0,
    conversion: allocated.conversion || 0,
  };
}

export function setCustomerScoreWeight(
  current: CustomerScoreWeights,
  id: CustomerScoreMetricId,
  nextValue: number,
  locked: Record<CustomerScoreMetricId, boolean>
): CustomerScoreWeights {
  const lockedOthers: CustomerScoreMetricId[] = [];
  const unlockedOthers: CustomerScoreMetricId[] = [];
  let lockedSum = 0;
  for (let i = 0; i < METRIC_IDS.length; i++) {
    const other = METRIC_IDS[i];
    if (other === id) continue;
    if (locked[other]) {
      lockedOthers.push(other);
      lockedSum += current[other] || 0;
    } else {
      unlockedOthers.push(other);
    }
  }

  const maxAllowed = Math.max(0, 100 - lockedSum);
  let clamped = Math.max(0, Math.min(maxAllowed, Math.round(nextValue)));
  if (locked[id]) clamped = Math.max(0, Math.min(maxAllowed, current[id] || 0));

  const remaining = 100 - lockedSum - clamped;
  const next: CustomerScoreWeights = {
    sales: current.sales,
    gpPct: current.gpPct,
    growth: current.growth,
    onTime: current.onTime,
    conversion: current.conversion,
  };
  next[id] = clamped;

  if (!unlockedOthers.length) {
    next[id] = 100 - lockedSum;
    for (let i = 0; i < lockedOthers.length; i++) next[lockedOthers[i]] = current[lockedOthers[i]];
    return next;
  }

  const allocated = allocateIntegers(unlockedOthers, current, remaining);
  for (let i = 0; i < unlockedOthers.length; i++) {
    const other = unlockedOthers[i];
    next[other] = allocated[other] || 0;
  }
  for (let i = 0; i < lockedOthers.length; i++) {
    next[lockedOthers[i]] = current[lockedOthers[i]];
  }
  return next;
}

export function customerCompositeScore(
  percentiles: CustomerScoreWeights,
  weights: CustomerScoreWeights
): number {
  let score = 0;
  for (let i = 0; i < METRIC_IDS.length; i++) {
    const id = METRIC_IDS[i];
    score += (percentiles[id] || 0) * ((weights[id] || 0) / 100);
  }
  return Math.round(score * 10) / 10;
}

export function loadCustomerScoreWeights(): CustomerScoreWeights {
  if (typeof window === "undefined") {
    return {
      sales: DEFAULT_CUSTOMER_SCORE_WEIGHTS.sales,
      gpPct: DEFAULT_CUSTOMER_SCORE_WEIGHTS.gpPct,
      growth: DEFAULT_CUSTOMER_SCORE_WEIGHTS.growth,
      onTime: DEFAULT_CUSTOMER_SCORE_WEIGHTS.onTime,
      conversion: DEFAULT_CUSTOMER_SCORE_WEIGHTS.conversion,
    };
  }
  try {
    const raw = window.localStorage.getItem(CUSTOMER_SCORE_STORAGE_KEY);
    if (!raw) {
      return {
        sales: DEFAULT_CUSTOMER_SCORE_WEIGHTS.sales,
        gpPct: DEFAULT_CUSTOMER_SCORE_WEIGHTS.gpPct,
        growth: DEFAULT_CUSTOMER_SCORE_WEIGHTS.growth,
        onTime: DEFAULT_CUSTOMER_SCORE_WEIGHTS.onTime,
        conversion: DEFAULT_CUSTOMER_SCORE_WEIGHTS.conversion,
      };
    }
    const parsed = JSON.parse(raw);
    const partial: Partial<CustomerScoreWeights> = {};
    if (parsed && typeof parsed === "object") {
      const keys = Object.keys(parsed);
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        if (isMetricId(key)) partial[key] = Number(parsed[key]);
      }
    }
    return normalizeCustomerScoreWeights(partial);
  } catch {
    return {
      sales: DEFAULT_CUSTOMER_SCORE_WEIGHTS.sales,
      gpPct: DEFAULT_CUSTOMER_SCORE_WEIGHTS.gpPct,
      growth: DEFAULT_CUSTOMER_SCORE_WEIGHTS.growth,
      onTime: DEFAULT_CUSTOMER_SCORE_WEIGHTS.onTime,
      conversion: DEFAULT_CUSTOMER_SCORE_WEIGHTS.conversion,
    };
  }
}

export function saveCustomerScoreWeights(weights: CustomerScoreWeights) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CUSTOMER_SCORE_STORAGE_KEY, JSON.stringify(weights));
  } catch {
    /* ignore quota / private mode */
  }
}
