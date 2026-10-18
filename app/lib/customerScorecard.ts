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

export const CUSTOMER_SCORE_METRIC_IDS: CustomerScoreMetricId[] = [];
for (let i = 0; i < CUSTOMER_SCORE_METRICS.length; i++) {
  CUSTOMER_SCORE_METRIC_IDS.push(CUSTOMER_SCORE_METRICS[i].id);
}

const METRIC_IDS = CUSTOMER_SCORE_METRIC_IDS;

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

export type CustomerScoreMetricResult = {
  id: CustomerScoreMetricId;
  raw: number | null;
  percentile: number | null;
  weight: number;
  effectiveWeight: number;
  contribution: number;
  missing: boolean;
  peers: number;
};

export function percentileRank(values: number[], value: number): number {
  const n = values.length;
  if (n <= 0) return 0;
  if (n === 1) return 100;
  let less = 0;
  let equal = 0;
  for (let i = 0; i < n; i++) {
    if (values[i] < value) less += 1;
    else if (values[i] === value) equal += 1;
  }
  const mid = less + (equal > 0 ? (equal - 1) / 2 : 0);
  const raw = (mid / (n - 1)) * 100;
  return Math.max(0, Math.min(100, Math.round(raw * 10) / 10));
}

export function buildCustomerScore(options: {
  percentiles: Record<CustomerScoreMetricId, number | null>;
  weights: CustomerScoreWeights;
  peers: Record<CustomerScoreMetricId, number>;
  raw: Record<CustomerScoreMetricId, number | null>;
}): { score: number; usableWeight: number; metrics: Record<CustomerScoreMetricId, CustomerScoreMetricResult> } {
  const percentiles = options.percentiles;
  const weights = options.weights;
  const peers = options.peers;
  const raw = options.raw;
  let usable = 0;
  for (let i = 0; i < METRIC_IDS.length; i++) {
    const id = METRIC_IDS[i];
    if (percentiles[id] != null && weights[id] > 0) usable += weights[id];
  }

  const metrics = {
    sales: emptyMetric("sales"),
    gpPct: emptyMetric("gpPct"),
    growth: emptyMetric("growth"),
    onTime: emptyMetric("onTime"),
    conversion: emptyMetric("conversion"),
  } as Record<CustomerScoreMetricId, CustomerScoreMetricResult>;

  let score = 0;
  for (let i = 0; i < METRIC_IDS.length; i++) {
    const id = METRIC_IDS[i];
    const missing = percentiles[id] == null;
    const effectiveWeight = !missing && weights[id] > 0 && usable > 0 ? (weights[id] / usable) * 100 : 0;
    const percentile = percentiles[id];
    const contribution =
      !missing && percentile != null && effectiveWeight > 0 ? (percentile * effectiveWeight) / 100 : 0;
    score += contribution;
    metrics[id] = {
      id: id,
      raw: raw[id],
      percentile: percentile,
      weight: weights[id],
      effectiveWeight: Math.round(effectiveWeight * 10) / 10,
      contribution: Math.round(contribution * 10) / 10,
      missing: missing,
      peers: peers[id] || 0,
    };
  }

  return {
    score: Math.round(score * 10) / 10,
    usableWeight: usable,
    metrics: metrics,
  };
}

/** Facts the customer scorecard and Customer 360 both rank against. */
export type CustomerPeerScoreFacts = {
  cust: string;
  name: string;
  sales: number;
  gpPct: number | null;
  ytd: number;
  lytd: number;
  growth: number;
  growthPct: number | null;
  onTimePct: number | null;
  paid: number;
  conversionPct: number | null;
  quotes: number;
};

export type ScoredCustomerPeer = {
  cust: string;
  name: string;
  sales: number;
  score: number;
  usableWeight: number;
  metrics: Record<CustomerScoreMetricId, CustomerScoreMetricResult>;
};

export type CustomerPeerMetricValues = {
  sales: number[];
  gpPct: number[];
  growth: number[];
  onTime: number[];
  conversion: number[];
};

export type CustomerPeerBook = {
  scored: ScoredCustomerPeer[];
  byScore: ScoredCustomerPeer[];
  peerCounts: Record<CustomerScoreMetricId, number>;
  metricValues: CustomerPeerMetricValues;
  peers: number;
};

function collectSorted(values: number[]) {
  return values.slice().sort(function (a, b) {
    return a - b;
  });
}

/** Percentiles versus the full peer book — never a one-row subset. */
export function customerPeerPercentiles(
  row: CustomerPeerScoreFacts,
  metricValues: CustomerPeerMetricValues
): Record<CustomerScoreMetricId, number | null> {
  return {
    sales: row.sales > 0 && metricValues.sales.length ? percentileRank(metricValues.sales, row.sales) : null,
    gpPct: row.gpPct != null && metricValues.gpPct.length ? percentileRank(metricValues.gpPct, row.gpPct) : null,
    growth:
      (row.ytd !== 0 || row.lytd !== 0) && metricValues.growth.length
        ? percentileRank(metricValues.growth, row.growth)
        : null,
    onTime:
      row.onTimePct != null && metricValues.onTime.length ? percentileRank(metricValues.onTime, row.onTimePct) : null,
    conversion:
      row.conversionPct != null && metricValues.conversion.length
        ? percentileRank(metricValues.conversion, row.conversionPct)
        : null,
  };
}

function peerMetricValues(peers: CustomerPeerScoreFacts[]): CustomerPeerMetricValues {
  const salesVals: number[] = [];
  const gpVals: number[] = [];
  const growthVals: number[] = [];
  const onTimeVals: number[] = [];
  const conversionVals: number[] = [];
  for (let i = 0; i < peers.length; i++) {
    const row = peers[i];
    if (row.sales > 0) salesVals.push(row.sales);
    if (row.gpPct != null && row.sales >= 1000) gpVals.push(row.gpPct);
    if (row.ytd !== 0 || row.lytd !== 0) growthVals.push(row.growth);
    if (row.onTimePct != null && row.paid >= 3) onTimeVals.push(row.onTimePct);
    if (row.conversionPct != null && row.quotes >= 3) conversionVals.push(row.conversionPct);
  }
  return {
    sales: collectSorted(salesVals),
    gpPct: collectSorted(gpVals),
    growth: collectSorted(growthVals),
    onTime: collectSorted(onTimeVals),
    conversion: collectSorted(conversionVals),
  };
}

/**
 * Score every customer against the same peer population the scorecard uses.
 * Callers must pass the full filter-matched book, then pick the selected row.
 */
export function scoreCustomerPeerBook(
  peers: CustomerPeerScoreFacts[],
  weights: CustomerScoreWeights
): CustomerPeerBook {
  const metricValues = peerMetricValues(peers);
  const peerCounts: Record<CustomerScoreMetricId, number> = {
    sales: metricValues.sales.length,
    gpPct: metricValues.gpPct.length,
    growth: metricValues.growth.length,
    onTime: metricValues.onTime.length,
    conversion: metricValues.conversion.length,
  };

  const scored: ScoredCustomerPeer[] = [];
  for (let i = 0; i < peers.length; i++) {
    const row = peers[i];
    const built = buildCustomerScore({
      percentiles: customerPeerPercentiles(row, metricValues),
      weights: weights,
      peers: peerCounts,
      raw: {
        sales: row.sales,
        gpPct: row.gpPct,
        growth: row.growthPct != null ? row.growthPct : row.growth,
        onTime: row.onTimePct,
        conversion: row.conversionPct,
      },
    });
    scored.push({
      cust: row.cust,
      name: row.name,
      sales: row.sales,
      score: built.score,
      usableWeight: built.usableWeight,
      metrics: built.metrics,
    });
  }

  scored.sort(function (a, b) {
    if (b.sales !== a.sales) return b.sales - a.sales;
    return a.name < b.name ? -1 : 1;
  });

  const byScore = scored.slice().sort(function (a, b) {
    if (b.score !== a.score) return b.score - a.score;
    return b.sales - a.sales;
  });

  return {
    scored: scored,
    byScore: byScore,
    peerCounts: peerCounts,
    metricValues: metricValues,
    peers: peers.length,
  };
}

/** Trim + lower-case, matching the old LOWER(cust_num)=LOWER(customer) SQL. */
export function customerScorecardKey(value: unknown) {
  return String(value == null ? "" : value).trim().toLowerCase();
}

/**
 * Customer 360 may only use a scorecard `selected` row whose cust matches the
 * opened account. A missing or mismatched row is null — never another customer.
 */
export function customer360ScorecardSelected<T extends { cust?: unknown }>(
  selected: T | null | undefined,
  requestedCustomer: string
): T | null {
  if (!selected) return null;
  if (String(selected.cust).trim().toLowerCase() !== String(requestedCustomer || "").trim().toLowerCase()) {
    return null;
  }
  return selected;
}

/** Selected customer's row in the already-ranked full book. Rank M is the peer count. */
export function pickSelectedCustomerScorecard(
  book: CustomerPeerBook,
  selectedKey: string | null | undefined
): { selected: ScoredCustomerPeer; rank: number; peers: number } | null {
  const key = selectedKey ? String(selectedKey).trim() : "";
  let selected: ScoredCustomerPeer | null = null;
  if (key) {
    const needle = key.toLowerCase();
    for (let i = 0; i < book.byScore.length; i++) {
      if (String(book.byScore[i].cust).trim().toLowerCase() === needle) {
        selected = book.byScore[i];
        break;
      }
    }
  }
  if (!selected && !key) selected = book.scored[0] ?? null;
  if (!selected) return null;
  let rank = 0;
  for (let i = 0; i < book.byScore.length; i++) {
    if (book.byScore[i].cust === selected.cust) {
      rank = i + 1;
      break;
    }
  }
  return { selected: selected, rank: rank, peers: book.peers };
}

function emptyMetric(id: CustomerScoreMetricId): CustomerScoreMetricResult {
  return {
    id: id,
    raw: null,
    percentile: null,
    weight: 0,
    effectiveWeight: 0,
    contribution: 0,
    missing: true,
    peers: 0,
  };
}

export function parseCustomerScoreWeightsFromSearch(searchParams: URLSearchParams): CustomerScoreWeights {
  return normalizeCustomerScoreWeights({
    sales: Number(searchParams.get("wSales")),
    gpPct: Number(searchParams.get("wGpPct")),
    growth: Number(searchParams.get("wGrowth")),
    onTime: Number(searchParams.get("wOnTime")),
    conversion: Number(searchParams.get("wConversion")),
  });
}

export function customerScoreWeightsQuery(weights: CustomerScoreWeights): string {
  const params = new URLSearchParams();
  params.set("wSales", String(weights.sales));
  params.set("wGpPct", String(weights.gpPct));
  params.set("wGrowth", String(weights.growth));
  params.set("wOnTime", String(weights.onTime));
  params.set("wConversion", String(weights.conversion));
  return params.toString();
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
