export const VENDOR_SCORE_STORAGE_KEY = "mcubed.vendorScorecard.weights.v1";

export type VendorScoreMetricId = "sales" | "gpPct" | "growth" | "fill" | "returns";

export type VendorScoreWeights = Record<VendorScoreMetricId, number>;

export type VendorScoreMetric = {
  id: VendorScoreMetricId;
  name: string;
  short: string;
  why: string;
  source: string;
  color: string;
};

export const VENDOR_SCORE_METRICS: VendorScoreMetric[] = [
  {
    id: "sales",
    name: "Sales volume",
    short: "Sales",
    why: "How much we sell of this vendor's product. Large suppliers should not disappear behind a thin specialist.",
    source: "Invoice line LINE.EXT where QTY.SHP > 0, by MAIN.VNAME",
    color: "#c2185b",
  },
  {
    id: "gpPct",
    name: "Gross profit %",
    short: "GP%",
    why: "Quality of the vendor's mix. A smaller high-margin line can outrank a large low-margin one.",
    source: "Invoice LINE.NET.GP$ / LINE.EXT on positive-qty lines",
    color: "#7c4dff",
  },
  {
    id: "growth",
    name: "Year-over-year growth",
    short: "Growth",
    why: "Trajectory. Expanding vendor lines are more valuable than shrinking ones at the same current volume.",
    source: "Invoice YTD vs last-year YTD LINE.EXT",
    color: "#42a5f5",
  },
  {
    id: "fill",
    name: "Fill rate",
    short: "Fill",
    why: "Service reliability. Filling original order qty (low backorder) is a better vendor than high sales that short the warehouse.",
    source: "Invoice 1 − QTY.BO / ORIG.ORD.QTY",
    color: "#26a69a",
  },
  {
    id: "returns",
    name: "Return health",
    short: "Returns",
    why: "Product and credit risk. Low returns versus own sales is a better relationship than volume that comes back.",
    source: "100 − (return LINE.EXT / positive QTY.SHP LINE.EXT)",
    color: "#ffa726",
  },
];

export const DEFAULT_VENDOR_SCORE_WEIGHTS: VendorScoreWeights = {
  sales: 20,
  gpPct: 20,
  growth: 20,
  fill: 20,
  returns: 20,
};

export const VENDOR_SCORE_METRIC_IDS: VendorScoreMetricId[] = [];
for (let i = 0; i < VENDOR_SCORE_METRICS.length; i++) {
  VENDOR_SCORE_METRIC_IDS.push(VENDOR_SCORE_METRICS[i].id);
}

const METRIC_IDS = VENDOR_SCORE_METRIC_IDS;

function isMetricId(value: string): value is VendorScoreMetricId {
  return METRIC_IDS.indexOf(value as VendorScoreMetricId) >= 0;
}

export function emptyVendorScoreLocks(): Record<VendorScoreMetricId, boolean> {
  return {
    sales: false,
    gpPct: false,
    growth: false,
    fill: false,
    returns: false,
  };
}

function allocateIntegers(
  ids: VendorScoreMetricId[],
  current: VendorScoreWeights,
  total: number
): Partial<VendorScoreWeights> {
  const out: Partial<VendorScoreWeights> = {};
  if (!ids.length) return out;
  if (total <= 0) {
    for (let i = 0; i < ids.length; i++) out[ids[i]] = 0;
    return out;
  }

  let rawSum = 0;
  for (let i = 0; i < ids.length; i++) rawSum += current[ids[i]] || 0;

  const floors: { id: VendorScoreMetricId; n: number; frac: number }[] = [];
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

export function sumVendorWeights(weights: VendorScoreWeights): number {
  let sum = 0;
  for (let i = 0; i < METRIC_IDS.length; i++) sum += weights[METRIC_IDS[i]] || 0;
  return sum;
}

export function normalizeVendorScoreWeights(input: Partial<VendorScoreWeights> | null): VendorScoreWeights {
  const next: VendorScoreWeights = {
    sales: Math.max(0, Math.round(Number(input && input.sales) || 0)),
    gpPct: Math.max(0, Math.round(Number(input && input.gpPct) || 0)),
    growth: Math.max(0, Math.round(Number(input && input.growth) || 0)),
    fill: Math.max(0, Math.round(Number(input && input.fill) || 0)),
    returns: Math.max(0, Math.round(Number(input && input.returns) || 0)),
  };
  const total = sumVendorWeights(next);
  if (total === 100) return next;
  if (total <= 0) {
    return {
      sales: DEFAULT_VENDOR_SCORE_WEIGHTS.sales,
      gpPct: DEFAULT_VENDOR_SCORE_WEIGHTS.gpPct,
      growth: DEFAULT_VENDOR_SCORE_WEIGHTS.growth,
      fill: DEFAULT_VENDOR_SCORE_WEIGHTS.fill,
      returns: DEFAULT_VENDOR_SCORE_WEIGHTS.returns,
    };
  }
  const allocated = allocateIntegers(METRIC_IDS, next, 100);
  return {
    sales: allocated.sales || 0,
    gpPct: allocated.gpPct || 0,
    growth: allocated.growth || 0,
    fill: allocated.fill || 0,
    returns: allocated.returns || 0,
  };
}

export function setVendorScoreWeight(
  current: VendorScoreWeights,
  id: VendorScoreMetricId,
  nextValue: number,
  locked: Record<VendorScoreMetricId, boolean>
): VendorScoreWeights {
  const lockedOthers: VendorScoreMetricId[] = [];
  const unlockedOthers: VendorScoreMetricId[] = [];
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
  const next: VendorScoreWeights = {
    sales: current.sales,
    gpPct: current.gpPct,
    growth: current.growth,
    fill: current.fill,
    returns: current.returns,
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

export function vendorCompositeScore(percentiles: VendorScoreWeights, weights: VendorScoreWeights): number {
  let score = 0;
  for (let i = 0; i < METRIC_IDS.length; i++) {
    const id = METRIC_IDS[i];
    score += (percentiles[id] || 0) * ((weights[id] || 0) / 100);
  }
  return Math.round(score * 10) / 10;
}

export type VendorScoreMetricResult = {
  id: VendorScoreMetricId;
  raw: number | null;
  percentile: number | null;
  weight: number;
  effectiveWeight: number;
  contribution: number;
  missing: boolean;
  peers: number;
};

export function buildVendorScore(options: {
  percentiles: Record<VendorScoreMetricId, number | null>;
  weights: VendorScoreWeights;
  peers: Record<VendorScoreMetricId, number>;
  raw: Record<VendorScoreMetricId, number | null>;
}): { score: number; usableWeight: number; metrics: Record<VendorScoreMetricId, VendorScoreMetricResult> } {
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
    fill: emptyMetric("fill"),
    returns: emptyMetric("returns"),
  } as Record<VendorScoreMetricId, VendorScoreMetricResult>;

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

function emptyMetric(id: VendorScoreMetricId): VendorScoreMetricResult {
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

export function parseVendorScoreWeightsFromSearch(searchParams: URLSearchParams): VendorScoreWeights {
  return normalizeVendorScoreWeights({
    sales: Number(searchParams.get("wSales")),
    gpPct: Number(searchParams.get("wGpPct")),
    growth: Number(searchParams.get("wGrowth")),
    fill: Number(searchParams.get("wFill")),
    returns: Number(searchParams.get("wReturns")),
  });
}

export function vendorScoreWeightsQuery(weights: VendorScoreWeights): string {
  const params = new URLSearchParams();
  params.set("wSales", String(weights.sales));
  params.set("wGpPct", String(weights.gpPct));
  params.set("wGrowth", String(weights.growth));
  params.set("wFill", String(weights.fill));
  params.set("wReturns", String(weights.returns));
  return params.toString();
}

export function loadVendorScoreWeights(): VendorScoreWeights {
  if (typeof window === "undefined") {
    return {
      sales: DEFAULT_VENDOR_SCORE_WEIGHTS.sales,
      gpPct: DEFAULT_VENDOR_SCORE_WEIGHTS.gpPct,
      growth: DEFAULT_VENDOR_SCORE_WEIGHTS.growth,
      fill: DEFAULT_VENDOR_SCORE_WEIGHTS.fill,
      returns: DEFAULT_VENDOR_SCORE_WEIGHTS.returns,
    };
  }
  try {
    const raw = window.localStorage.getItem(VENDOR_SCORE_STORAGE_KEY);
    if (!raw) {
      return {
        sales: DEFAULT_VENDOR_SCORE_WEIGHTS.sales,
        gpPct: DEFAULT_VENDOR_SCORE_WEIGHTS.gpPct,
        growth: DEFAULT_VENDOR_SCORE_WEIGHTS.growth,
        fill: DEFAULT_VENDOR_SCORE_WEIGHTS.fill,
        returns: DEFAULT_VENDOR_SCORE_WEIGHTS.returns,
      };
    }
    const parsed = JSON.parse(raw);
    const partial: Partial<VendorScoreWeights> = {};
    if (parsed && typeof parsed === "object") {
      const keys = Object.keys(parsed);
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        if (isMetricId(key)) partial[key] = Number(parsed[key]);
      }
    }
    return normalizeVendorScoreWeights(partial);
  } catch {
    return {
      sales: DEFAULT_VENDOR_SCORE_WEIGHTS.sales,
      gpPct: DEFAULT_VENDOR_SCORE_WEIGHTS.gpPct,
      growth: DEFAULT_VENDOR_SCORE_WEIGHTS.growth,
      fill: DEFAULT_VENDOR_SCORE_WEIGHTS.fill,
      returns: DEFAULT_VENDOR_SCORE_WEIGHTS.returns,
    };
  }
}

export function saveVendorScoreWeights(weights: VendorScoreWeights) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(VENDOR_SCORE_STORAGE_KEY, JSON.stringify(weights));
  } catch {
    /* ignore quota / private mode */
  }
}
