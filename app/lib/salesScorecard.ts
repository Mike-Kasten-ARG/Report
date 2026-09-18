export const SALES_SCORE_STORAGE_KEY = "mcubed.salesScorecard.weights.v1";

export type SalesScoreMetricId = "sales" | "gp" | "gpPct" | "customers" | "avgInvoice";

export type SalesScoreWeights = Record<SalesScoreMetricId, number>;

export type SalesScoreMetric = {
  id: SalesScoreMetricId;
  name: string;
  short: string;
  why: string;
  source: string;
  color: string;
};

export const SALES_SCORE_METRICS: SalesScoreMetric[] = [
  {
    id: "sales",
    name: "Sales dollars",
    short: "Sales $",
    why: "Top-line merchandise billed versus the same span last year. The first thing a CEO asks: did we sell more?",
    source: "Invoice header mdse_amt, YTD vs LYTD",
    color: "#c2185b",
  },
  {
    id: "gp",
    name: "Gross profit dollars",
    short: "GP $",
    why: "Profit in the till, not just volume. Growing sales on thinner margin is a different story than growing GP$.",
    source: "Invoice inv_net_gp_dollar, YTD vs LYTD",
    color: "#7c4dff",
  },
  {
    id: "gpPct",
    name: "Gross profit %",
    short: "GP%",
    why: "Margin quality. Holding or expanding GP% while growing sales is a healthy book; volume with collapsing margin is not.",
    source: "GP$ / sales this year vs last year",
    color: "#42a5f5",
  },
  {
    id: "customers",
    name: "Active customers",
    short: "Customers",
    why: "Breadth of the book. Fewer accounts doing more of the volume is a concentration risk even if sales are up.",
    source: "Distinct invoice cust_num, YTD vs LYTD",
    color: "#26a69a",
  },
  {
    id: "avgInvoice",
    name: "Average invoice",
    short: "Avg inv",
    why: "Ticket size. Tells whether growth is bigger orders or just more paper.",
    source: "Sales $ / invoice count, YTD vs LYTD",
    color: "#ffa726",
  },
];

export const DEFAULT_SALES_SCORE_WEIGHTS: SalesScoreWeights = {
  sales: 20,
  gp: 20,
  gpPct: 20,
  customers: 20,
  avgInvoice: 20,
};

export const SALES_SCORE_METRIC_IDS: SalesScoreMetricId[] = [];
for (let i = 0; i < SALES_SCORE_METRICS.length; i++) {
  SALES_SCORE_METRIC_IDS.push(SALES_SCORE_METRICS[i].id);
}

const METRIC_IDS = SALES_SCORE_METRIC_IDS;

function isMetricId(value: string): value is SalesScoreMetricId {
  return METRIC_IDS.indexOf(value as SalesScoreMetricId) >= 0;
}

export function emptySalesScoreLocks(): Record<SalesScoreMetricId, boolean> {
  return {
    sales: false,
    gp: false,
    gpPct: false,
    customers: false,
    avgInvoice: false,
  };
}

function allocateIntegers(
  ids: SalesScoreMetricId[],
  current: SalesScoreWeights,
  total: number
): Partial<SalesScoreWeights> {
  const out: Partial<SalesScoreWeights> = {};
  if (!ids.length) return out;
  if (total <= 0) {
    for (let i = 0; i < ids.length; i++) out[ids[i]] = 0;
    return out;
  }

  let rawSum = 0;
  for (let i = 0; i < ids.length; i++) rawSum += current[ids[i]] || 0;

  const floors: { id: SalesScoreMetricId; n: number; frac: number }[] = [];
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

export function sumSalesWeights(weights: SalesScoreWeights): number {
  let sum = 0;
  for (let i = 0; i < METRIC_IDS.length; i++) sum += weights[METRIC_IDS[i]] || 0;
  return sum;
}

export function normalizeSalesScoreWeights(input: Partial<SalesScoreWeights> | null): SalesScoreWeights {
  const next: SalesScoreWeights = {
    sales: Math.max(0, Math.round(Number(input && input.sales) || 0)),
    gp: Math.max(0, Math.round(Number(input && input.gp) || 0)),
    gpPct: Math.max(0, Math.round(Number(input && input.gpPct) || 0)),
    customers: Math.max(0, Math.round(Number(input && input.customers) || 0)),
    avgInvoice: Math.max(0, Math.round(Number(input && input.avgInvoice) || 0)),
  };
  const total = sumSalesWeights(next);
  if (total === 100) return next;
  if (total <= 0) {
    return {
      sales: DEFAULT_SALES_SCORE_WEIGHTS.sales,
      gp: DEFAULT_SALES_SCORE_WEIGHTS.gp,
      gpPct: DEFAULT_SALES_SCORE_WEIGHTS.gpPct,
      customers: DEFAULT_SALES_SCORE_WEIGHTS.customers,
      avgInvoice: DEFAULT_SALES_SCORE_WEIGHTS.avgInvoice,
    };
  }
  const allocated = allocateIntegers(METRIC_IDS, next, 100);
  return {
    sales: allocated.sales || 0,
    gp: allocated.gp || 0,
    gpPct: allocated.gpPct || 0,
    customers: allocated.customers || 0,
    avgInvoice: allocated.avgInvoice || 0,
  };
}

export function setSalesScoreWeight(
  current: SalesScoreWeights,
  id: SalesScoreMetricId,
  nextValue: number,
  locked: Record<SalesScoreMetricId, boolean>
): SalesScoreWeights {
  const lockedOthers: SalesScoreMetricId[] = [];
  const unlockedOthers: SalesScoreMetricId[] = [];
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
  const next: SalesScoreWeights = {
    sales: current.sales,
    gp: current.gp,
    gpPct: current.gpPct,
    customers: current.customers,
    avgInvoice: current.avgInvoice,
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

/** Map YoY % to 0–100. Flat = 50. ±20% is the full swing to 0 or 100. */
export function yoyPctToScore(current: number, previous: number): number | null {
  if (previous > 0) {
    const pct = ((current - previous) / previous) * 100;
    return clampScore(50 + (pct / 20) * 50);
  }
  if (current > 0) return 100;
  return null;
}

/** Map GP% change in percentage points. Flat = 50. ±2 points is the full swing. */
export function gpPctDeltaToScore(currentPct: number | null, previousPct: number | null): number | null {
  if (currentPct == null || previousPct == null) return null;
  return clampScore(50 + ((currentPct - previousPct) / 2) * 50);
}

function clampScore(value: number) {
  return Math.max(0, Math.min(100, Math.round(value * 10) / 10));
}

export function salesLetterGrade(score: number | null | undefined): { letter: string; label: string } {
  if (score == null || !Number.isFinite(Number(score))) {
    return { letter: "—", label: "Unscored vs last year" };
  }
  if (score >= 90) return { letter: "A", label: "Well ahead of last year" };
  if (score >= 80) return { letter: "B+", label: "Ahead of last year" };
  if (score >= 70) return { letter: "B", label: "Modestly ahead" };
  if (score >= 60) return { letter: "C+", label: "Slightly ahead" };
  if (score >= 50) return { letter: "C", label: "In line with last year" };
  if (score >= 40) return { letter: "D", label: "Behind last year" };
  return { letter: "F", label: "Well behind last year" };
}

export type SalesScoreMetricResult = {
  id: SalesScoreMetricId;
  current: number | null;
  previous: number | null;
  yoyPct: number | null;
  score: number | null;
  weight: number;
  effectiveWeight: number;
  contribution: number;
  missing: boolean;
};

export type SalesScoreTotals = {
  sales: number;
  salesLy: number;
  gp: number;
  gpLy: number;
  invoices: number;
  invoicesLy: number;
  customers: number;
  customersLy: number;
};

function ratioPct(part: number, whole: number): number | null {
  if (whole <= 0) return null;
  return Math.round((part / whole) * 1000) / 10;
}

/** Same 5-metric YoY grade used by the Sales Scorecard, from a pair of windows. */
export function salesScoreFromTotals(totals: SalesScoreTotals, weights: SalesScoreWeights) {
  const sales = totals.sales || 0;
  const salesLy = totals.salesLy || 0;
  const gp = totals.gp || 0;
  const gpLy = totals.gpLy || 0;
  const invoices = totals.invoices || 0;
  const invoicesLy = totals.invoicesLy || 0;
  const customers = totals.customers || 0;
  const customersLy = totals.customersLy || 0;
  const gpPctNow = ratioPct(gp, sales);
  const gpPctLy = ratioPct(gpLy, salesLy);
  const avgInvoice = invoices > 0 ? sales / invoices : 0;
  const avgInvoiceLy = invoicesLy > 0 ? salesLy / invoicesLy : 0;

  const current: Record<SalesScoreMetricId, number | null> = {
    sales: sales,
    gp: gp,
    gpPct: gpPctNow,
    customers: customers,
    avgInvoice: invoices > 0 ? avgInvoice : null,
  };
  const previous: Record<SalesScoreMetricId, number | null> = {
    sales: salesLy,
    gp: gpLy,
    gpPct: gpPctLy,
    customers: customersLy,
    avgInvoice: invoicesLy > 0 ? avgInvoiceLy : null,
  };
  const yoy: Record<SalesScoreMetricId, number | null> = {
    sales: yoyPct(sales, salesLy),
    gp: yoyPct(gp, gpLy),
    gpPct: gpPctNow != null && gpPctLy != null ? Math.round((gpPctNow - gpPctLy) * 10) / 10 : null,
    customers: yoyPct(customers, customersLy),
    avgInvoice: invoices > 0 && invoicesLy > 0 ? yoyPct(avgInvoice, avgInvoiceLy) : null,
  };
  const scores: Record<SalesScoreMetricId, number | null> = {
    sales: yoyPctToScore(sales, salesLy),
    gp: yoyPctToScore(gp, gpLy),
    gpPct: gpPctDeltaToScore(gpPctNow, gpPctLy),
    customers: yoyPctToScore(customers, customersLy),
    avgInvoice: invoices > 0 && invoicesLy > 0 ? yoyPctToScore(avgInvoice, avgInvoiceLy) : null,
  };
  return buildSalesScore(scores, weights, current, previous, yoy);
}

export function buildSalesScore(
  scores: Record<SalesScoreMetricId, number | null>,
  weights: SalesScoreWeights,
  current: Record<SalesScoreMetricId, number | null>,
  previous: Record<SalesScoreMetricId, number | null>,
  yoyPct: Record<SalesScoreMetricId, number | null>
): { score: number; usableWeight: number; metrics: Record<SalesScoreMetricId, SalesScoreMetricResult> } {
  let usable = 0;
  for (let i = 0; i < METRIC_IDS.length; i++) {
    const id = METRIC_IDS[i];
    if (scores[id] != null && weights[id] > 0) usable += weights[id];
  }

  const metrics = {
    sales: emptyMetric("sales"),
    gp: emptyMetric("gp"),
    gpPct: emptyMetric("gpPct"),
    customers: emptyMetric("customers"),
    avgInvoice: emptyMetric("avgInvoice"),
  } as Record<SalesScoreMetricId, SalesScoreMetricResult>;

  let total = 0;
  for (let i = 0; i < METRIC_IDS.length; i++) {
    const id = METRIC_IDS[i];
    const missing = scores[id] == null;
    const effectiveWeight = !missing && weights[id] > 0 && usable > 0 ? (weights[id] / usable) * 100 : 0;
    const metricScore = scores[id];
    const contribution =
      !missing && metricScore != null && effectiveWeight > 0 ? (metricScore * effectiveWeight) / 100 : 0;
    total += contribution;
    metrics[id] = {
      id: id,
      current: current[id],
      previous: previous[id],
      yoyPct: yoyPct[id],
      score: metricScore,
      weight: weights[id],
      effectiveWeight: Math.round(effectiveWeight * 10) / 10,
      contribution: Math.round(contribution * 10) / 10,
      missing: missing,
    };
  }

  return {
    score: Math.round(total * 10) / 10,
    usableWeight: usable,
    metrics: metrics,
  };
}

function emptyMetric(id: SalesScoreMetricId): SalesScoreMetricResult {
  return {
    id: id,
    current: null,
    previous: null,
    yoyPct: null,
    score: null,
    weight: 0,
    effectiveWeight: 0,
    contribution: 0,
    missing: true,
  };
}

export function yoyPct(current: number, previous: number): number | null {
  if (previous > 0) return Math.round(((current - previous) / previous) * 1000) / 10;
  return null;
}

export function salesCompositeScore(scores: SalesScoreWeights, weights: SalesScoreWeights): number {
  let total = 0;
  for (let i = 0; i < METRIC_IDS.length; i++) {
    const id = METRIC_IDS[i];
    total += (scores[id] || 0) * ((weights[id] || 0) / 100);
  }
  return Math.round(total * 10) / 10;
}

export function parseSalesScoreWeightsFromSearch(searchParams: URLSearchParams): SalesScoreWeights {
  return normalizeSalesScoreWeights({
    sales: Number(searchParams.get("wSales")),
    gp: Number(searchParams.get("wGp")),
    gpPct: Number(searchParams.get("wGpPct")),
    customers: Number(searchParams.get("wCustomers")),
    avgInvoice: Number(searchParams.get("wAvgInvoice")),
  });
}

export function salesScoreWeightsQuery(weights: SalesScoreWeights): string {
  const params = new URLSearchParams();
  params.set("wSales", String(weights.sales));
  params.set("wGp", String(weights.gp));
  params.set("wGpPct", String(weights.gpPct));
  params.set("wCustomers", String(weights.customers));
  params.set("wAvgInvoice", String(weights.avgInvoice));
  return params.toString();
}

export function loadSalesScoreWeights(): SalesScoreWeights {
  if (typeof window === "undefined") {
    return copyDefaults();
  }
  try {
    const raw = window.localStorage.getItem(SALES_SCORE_STORAGE_KEY);
    if (!raw) return copyDefaults();
    const parsed = JSON.parse(raw);
    const partial: Partial<SalesScoreWeights> = {};
    if (parsed && typeof parsed === "object") {
      const keys = Object.keys(parsed);
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        if (isMetricId(key)) partial[key] = Number(parsed[key]);
      }
    }
    return normalizeSalesScoreWeights(partial);
  } catch {
    return copyDefaults();
  }
}

export function saveSalesScoreWeights(weights: SalesScoreWeights) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SALES_SCORE_STORAGE_KEY, JSON.stringify(weights));
  } catch {
    /* ignore */
  }
}

function copyDefaults(): SalesScoreWeights {
  return {
    sales: DEFAULT_SALES_SCORE_WEIGHTS.sales,
    gp: DEFAULT_SALES_SCORE_WEIGHTS.gp,
    gpPct: DEFAULT_SALES_SCORE_WEIGHTS.gpPct,
    customers: DEFAULT_SALES_SCORE_WEIGHTS.customers,
    avgInvoice: DEFAULT_SALES_SCORE_WEIGHTS.avgInvoice,
  };
}
