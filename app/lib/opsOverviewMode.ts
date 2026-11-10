export type OpsOverviewLoadMode = "core" | "slices" | "full";
export type OpsOverviewChartState = "loading" | "ready" | "empty" | "error";

export const OPS_SLICES_START_DELAY_MS = 250;
export const OPS_FILTERS_DEFER_MS = 800;
export const OPS_SLICES_ERROR = "Couldn't load this chart. Retry";

/** Client-facing 500 copy for Fill & Rates core / slices / full. Log the real error server-side. */
export const OPS_OVERVIEW_ERROR = "Couldn't load this chart. Retry";

export function opsOverviewErrorJson() {
  return { error: OPS_OVERVIEW_ERROR };
}

/** First-paint KPI keys that slices must not overwrite. */
export const OPS_CORE_KPI_KEYS = ["fillRate", "backorderRate", "ordered", "shipped", "boQty"];
const OPS_CORE_SERIES_KEYS = ["rates", "invoices", "orderAge"] as const;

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

/** Slice JSON error, HTTP failure, or fetch throw — never AbortError. */
export function opsOverviewSliceErrorMessage(
  d: any,
  err?: { name?: string; message?: string } | null,
  status?: number
) {
  if (err && err.name === "AbortError") return null;
  if (d && d.error) return OPS_SLICES_ERROR;
  if (typeof status === "number" && status >= 400) return OPS_SLICES_ERROR;
  if (err) return OPS_SLICES_ERROR;
  return null;
}

/** 500 JSON for /api/ops/overview?slices=1 — never the raw exception text. */
export function opsOverviewSlicesErrorJson() {
  return { error: OPS_SLICES_ERROR };
}

/** Empty rows after a failed/timed-out slice are an error, not "No …". */
export function opsOverviewChartState(opts: {
  filling?: boolean;
  failed?: boolean;
  rows?: unknown[] | null;
}): OpsOverviewChartState {
  const rows = opts.rows || [];
  if (rows.length) return "ready";
  if (opts.filling) return "loading";
  if (opts.failed) return "error";
  return "empty";
}

function keepCoreSeries(coreArr: any, sliceArr: any) {
  if (Array.isArray(sliceArr) && sliceArr.length) return sliceArr;
  if (Array.isArray(coreArr) && coreArr.length) return coreArr;
  return Array.isArray(sliceArr) ? sliceArr : coreArr || [];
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
 * Overlay slices (catalogs, LMTD trend, avg order age, extra chart months)
 * onto core MTD fill/BO and KPI-window series. Core qty KPIs win. Empty
 * slice series do not wipe core charts.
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
    for (let i = 0; i < OPS_CORE_SERIES_KEYS.length; i++) {
      const key = OPS_CORE_SERIES_KEYS[i];
      merged[key] = keepCoreSeries(core[key], slices[key]);
    }
    return merged;
  }
  return next;
}
