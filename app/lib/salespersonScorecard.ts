export const SALESPERSON_SCORE_STORAGE_KEY = "mcubed.salespersonScorecard.weights.v1";

export type SalespersonScoreMetricId = "sales" | "gp" | "growth" | "invoices" | "gpPct";

export type SalespersonScoreWeights = Record<SalespersonScoreMetricId, number>;

export type SalespersonScoreMetric = {
  id: SalespersonScoreMetricId;
  name: string;
  short: string;
  why: string;
  source: string;
  color: string;
};

export const SALESPERSON_SCORE_METRICS: SalespersonScoreMetric[] = [
  {
    id: "sales",
    name: "Sales dollars",
    short: "Sales $",
    why: "How much merchandise this salesperson billed. Large books should not disappear behind a thin-margin specialist.",
    source: "Invoice header mdse_amt in the filtered window",
    color: "#c2185b",
  },
  {
    id: "gp",
    name: "Gross profit dollars",
    short: "GP $",
    why: "Profit in the till, not just volume. Growing sales on thinner margin is a different story than growing GP$.",
    source: "Invoice inv_net_gp_dollar in the filtered window",
    color: "#7c4dff",
  },
  {
    id: "growth",
    name: "Year-over-year growth",
    short: "Growth",
    why: "Trajectory. Expanding books are more valuable than shrinking ones at the same current volume.",
    source: "Invoice YTD vs last-year YTD mdse_amt",
    color: "#42a5f5",
  },
  {
    id: "invoices",
    name: "Invoice activity",
    short: "Invoices",
    why: "How much paper they are writing. Ticket count shows whether the book is active, not only large.",
    source: "Invoice header count in the filtered window",
    color: "#26a69a",
  },
  {
    id: "gpPct",
    name: "Gross profit %",
    short: "GP%",
    why: "Margin quality. Holding or expanding GP% while growing sales is a healthy book; volume with collapsing margin is not.",
    source: "GP$ / sales this window vs peers",
    color: "#ffa726",
  },
];

export const DEFAULT_SALESPERSON_SCORE_WEIGHTS: SalespersonScoreWeights = {
  sales: 20,
  gp: 20,
  growth: 20,
  invoices: 20,
  gpPct: 20,
};

export const SALESPERSON_SCORE_METRIC_IDS: SalespersonScoreMetricId[] = [];
for (let i = 0; i < SALESPERSON_SCORE_METRICS.length; i++) {
  SALESPERSON_SCORE_METRIC_IDS.push(SALESPERSON_SCORE_METRICS[i].id);
}

const METRIC_IDS = SALESPERSON_SCORE_METRIC_IDS;

function isMetricId(value: string): value is SalespersonScoreMetricId {
  return METRIC_IDS.indexOf(value as SalespersonScoreMetricId) >= 0;
}

export function emptySalespersonScoreLocks(): Record<SalespersonScoreMetricId, boolean> {
  return {
    sales: false,
    gp: false,
    growth: false,
    invoices: false,
    gpPct: false,
  };
}

function allocateIntegers(
  ids: SalespersonScoreMetricId[],
  current: SalespersonScoreWeights,
  total: number
): Partial<SalespersonScoreWeights> {
  const out: Partial<SalespersonScoreWeights> = {};
  if (!ids.length) return out;
  if (total <= 0) {
    for (let i = 0; i < ids.length; i++) out[ids[i]] = 0;
    return out;
  }

  let rawSum = 0;
  for (let i = 0; i < ids.length; i++) rawSum += current[ids[i]] || 0;

  const floors: { id: SalespersonScoreMetricId; n: number; frac: number }[] = [];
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

export function sumSalespersonWeights(weights: SalespersonScoreWeights): number {
  let sum = 0;
  for (let i = 0; i < METRIC_IDS.length; i++) sum += weights[METRIC_IDS[i]] || 0;
  return sum;
}

function copyDefaults(): SalespersonScoreWeights {
  return {
    sales: DEFAULT_SALESPERSON_SCORE_WEIGHTS.sales,
    gp: DEFAULT_SALESPERSON_SCORE_WEIGHTS.gp,
    growth: DEFAULT_SALESPERSON_SCORE_WEIGHTS.growth,
    invoices: DEFAULT_SALESPERSON_SCORE_WEIGHTS.invoices,
    gpPct: DEFAULT_SALESPERSON_SCORE_WEIGHTS.gpPct,
  };
}

export function normalizeSalespersonScoreWeights(
  input: Partial<SalespersonScoreWeights> | null
): SalespersonScoreWeights {
  const next: SalespersonScoreWeights = {
    sales: Math.max(0, Math.round(Number(input && input.sales) || 0)),
    gp: Math.max(0, Math.round(Number(input && input.gp) || 0)),
    growth: Math.max(0, Math.round(Number(input && input.growth) || 0)),
    invoices: Math.max(0, Math.round(Number(input && input.invoices) || 0)),
    gpPct: Math.max(0, Math.round(Number(input && input.gpPct) || 0)),
  };
  const total = sumSalespersonWeights(next);
  if (total === 100) return next;
  if (total <= 0) return copyDefaults();
  const allocated = allocateIntegers(METRIC_IDS, next, 100);
  return {
    sales: allocated.sales || 0,
    gp: allocated.gp || 0,
    growth: allocated.growth || 0,
    invoices: allocated.invoices || 0,
    gpPct: allocated.gpPct || 0,
  };
}

export function setSalespersonScoreWeight(
  current: SalespersonScoreWeights,
  id: SalespersonScoreMetricId,
  nextValue: number,
  locked: Record<SalespersonScoreMetricId, boolean>
): SalespersonScoreWeights {
  const lockedOthers: SalespersonScoreMetricId[] = [];
  const unlockedOthers: SalespersonScoreMetricId[] = [];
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
  const next: SalespersonScoreWeights = {
    sales: current.sales,
    gp: current.gp,
    growth: current.growth,
    invoices: current.invoices,
    gpPct: current.gpPct,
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

export function salespersonCompositeScore(
  percentiles: SalespersonScoreWeights,
  weights: SalespersonScoreWeights
): number {
  let score = 0;
  for (let i = 0; i < METRIC_IDS.length; i++) {
    const id = METRIC_IDS[i];
    score += (percentiles[id] || 0) * ((weights[id] || 0) / 100);
  }
  return Math.round(score * 10) / 10;
}

export type SalespersonScoreMetricResult = {
  id: SalespersonScoreMetricId;
  raw: number | null;
  percentile: number | null;
  weight: number;
  effectiveWeight: number;
  contribution: number;
  missing: boolean;
  peers: number;
};

export function buildSalespersonScore(options: {
  percentiles: Record<SalespersonScoreMetricId, number | null>;
  weights: SalespersonScoreWeights;
  peers: Record<SalespersonScoreMetricId, number>;
  raw: Record<SalespersonScoreMetricId, number | null>;
}): {
  score: number;
  usableWeight: number;
  metrics: Record<SalespersonScoreMetricId, SalespersonScoreMetricResult>;
} {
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
    gp: emptyMetric("gp"),
    growth: emptyMetric("growth"),
    invoices: emptyMetric("invoices"),
    gpPct: emptyMetric("gpPct"),
  } as Record<SalespersonScoreMetricId, SalespersonScoreMetricResult>;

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

function emptyMetric(id: SalespersonScoreMetricId): SalespersonScoreMetricResult {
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

export function parseSalespersonScoreWeightsFromSearch(searchParams: URLSearchParams): SalespersonScoreWeights {
  return normalizeSalespersonScoreWeights({
    sales: Number(searchParams.get("wSales")),
    gp: Number(searchParams.get("wGp")),
    growth: Number(searchParams.get("wGrowth")),
    invoices: Number(searchParams.get("wInvoices")),
    gpPct: Number(searchParams.get("wGpPct")),
  });
}

export function salespersonScoreWeightsQuery(weights: SalespersonScoreWeights): string {
  const params = new URLSearchParams();
  params.set("wSales", String(weights.sales));
  params.set("wGp", String(weights.gp));
  params.set("wGrowth", String(weights.growth));
  params.set("wInvoices", String(weights.invoices));
  params.set("wGpPct", String(weights.gpPct));
  return params.toString();
}

export function loadSalespersonScoreWeights(): SalespersonScoreWeights {
  if (typeof window === "undefined") return copyDefaults();
  try {
    const raw = window.localStorage.getItem(SALESPERSON_SCORE_STORAGE_KEY);
    if (!raw) return copyDefaults();
    const parsed = JSON.parse(raw);
    const partial: Partial<SalespersonScoreWeights> = {};
    if (parsed && typeof parsed === "object") {
      const keys = Object.keys(parsed);
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        if (isMetricId(key)) partial[key] = Number(parsed[key]);
      }
    }
    return normalizeSalespersonScoreWeights(partial);
  } catch {
    return copyDefaults();
  }
}

export function saveSalespersonScoreWeights(weights: SalespersonScoreWeights) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SALESPERSON_SCORE_STORAGE_KEY, JSON.stringify(weights));
  } catch {
    /* ignore quota / private mode */
  }
}
