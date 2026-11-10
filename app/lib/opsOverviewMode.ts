export type OpsOverviewLoadMode = "core" | "slices" | "full";

export const OPS_SLICES_START_DELAY_MS = 250;
export const OPS_FILTERS_DEFER_MS = 800;

/** Client-facing 500 copy for Fill & Rates core / slices / full. Log the real error server-side. */
export const OPS_OVERVIEW_ERROR = "Couldn't load this chart. Retry";

export function opsOverviewErrorJson() {
  return { error: OPS_OVERVIEW_ERROR };
}

/** First-paint KPI keys that slices must not overwrite. */
export const OPS_CORE_KPI_KEYS = ["fillRate", "backorderRate", "ordered", "shipped", "boQty"];

export function opsOverviewLoadMode(searchParams: URLSearchParams): OpsOverviewLoadMode {
  if (searchParams.get("core") === "1") return "core";
  if (searchParams.get("slices") === "1") return "slices";
  return "full";
}

export function progressiveOpsOverviewUrls(suffix: string) {
  const qs = suffix || "";
  const join = qs.indexOf("?") >= 0 ? "&" : "?";
  return {
    core: "/api/ops/overview/core" + qs,
    slices: "/api/ops/overview" + qs + join + "slices=1",
  };
}

function layer(row: any, partial: string) {
  return row && row.partial === partial ? row : null;
}

function trendLabel(current: number | null, previous: number | null, vsLabel: string) {
  if (current == null || previous == null || !(previous > 0)) {
    return { text: undefined as string | undefined, up: undefined as boolean | undefined };
  }
  const pct = ((current - previous) / previous) * 100;
  const rounded = Math.round(pct * 10) / 10;
  return {
    text: (rounded >= 0 ? "+" : "") + rounded + "% vs " + vsLabel,
    up: rounded >= 0,
  };
}

function emptyCatalogs() {
  return { warehouses: [] as string[], writers: [] as string[], yearMonths: [] as string[] };
}

export function emptyOpsOverviewChrome(extra?: Record<string, unknown>) {
  return Object.assign(
    {
      partial: "core",
      catalogs: emptyCatalogs(),
      rates: [],
      invoices: [],
      orderAge: [],
      kpis: {},
    },
    extra || {}
  );
}

/**
 * Overlay slices (charts, catalogs, LMTD trend, avg order age) onto core MTD
 * fill/BO. Core qty KPIs win so a 3-year chart scan cannot replace MTD.
 */
export function mergeOpsOverview(prev: any, next: any) {
  if (!next) return prev;
  if (!prev) return next;
  if (prev.partial === "full" && next.partial === "slices") return prev;
  const core = layer(next, "core") || layer(prev, "core");
  const slices = layer(next, "slices") || layer(prev, "slices");
  if (core && slices) {
    const merged = Object.assign({}, core, slices, { partial: "full" });
    merged.kpis = Object.assign({}, core.kpis || {}, slices.kpis || {});
    const ck = core.kpis || {};
    for (let i = 0; i < OPS_CORE_KPI_KEYS.length; i++) {
      const key = OPS_CORE_KPI_KEYS[i];
      if (ck[key] !== undefined) merged.kpis[key] = ck[key];
    }
    if (core.kpiLabel) merged.kpiLabel = core.kpiLabel;
    if (core.vsLabel) merged.vsLabel = core.vsLabel;
    if (core.ruleNote) merged.ruleNote = core.ruleNote;
    const vsLabel = merged.vsLabel || "LMTD";
    const fillTrend = trendLabel(merged.kpis.fillRate, slices.kpis && slices.kpis.prevFill, vsLabel);
    const boTrend = trendLabel(merged.kpis.backorderRate, slices.kpis && slices.kpis.prevBo, vsLabel);
    merged.kpis.fillTrend = fillTrend.text;
    merged.kpis.fillTrendUp = fillTrend.up;
    merged.kpis.boTrend = boTrend.text;
    merged.kpis.boTrendUp = boTrend.up === false;
    return merged;
  }
  return next;
}
