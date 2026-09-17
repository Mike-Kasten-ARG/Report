import { loadWarehouseCore } from "./opsWarehouseCore";
import { loadWarehouseSlices } from "./opsWarehouseSlices";
import type { OpsQuery } from "./opsQuery";

export type WarehouseLoadMode = "core" | "slices" | "full";

export const WAREHOUSE_CORE_KPI_KEYS = ["totalOh", "totalCommitted", "totalOnPo", "totalAvail"];

export function warehouseLoadMode(searchParams: URLSearchParams): WarehouseLoadMode {
  if (searchParams.get("core") === "1") return "core";
  if (searchParams.get("slices") === "1") return "slices";
  return "full";
}

export function progressiveWarehouseUrls(suffix: string) {
  const qs = suffix || "";
  const join = qs.indexOf("?") >= 0 ? "&" : "?";
  return {
    core: "/api/ops/warehouse/core" + qs,
    slices: "/api/ops/warehouse" + qs + join + "slices=1",
  };
}

function layer(row: any, partial: string) {
  return row && row.partial === partial ? row : null;
}

/**
 * Overlay exception SKUs / aging / catalogs onto first-paint stock KPIs + heat.
 * Core warehouse totals and heat win so the SKU scan cannot blank first paint.
 */
export function mergeWarehouse(prev: any, next: any) {
  if (!next) return prev;
  if (!prev) return next;
  if (prev.partial === "full" && next.partial === "slices") return prev;
  const core = layer(next, "core") || layer(prev, "core");
  const slices = layer(next, "slices") || layer(prev, "slices");
  if (core && slices) {
    const merged = Object.assign({}, core, slices, { partial: "full" });
    merged.kpis = Object.assign({}, core.kpis || {}, slices.kpis || {});
    const ck = core.kpis || {};
    for (let i = 0; i < WAREHOUSE_CORE_KPI_KEYS.length; i++) {
      const key = WAREHOUSE_CORE_KPI_KEYS[i];
      if (ck[key] !== undefined) merged.kpis[key] = ck[key];
    }
    if (core.heat && core.heat.length) merged.heat = core.heat;
    if (core.ruleNote) merged.ruleNote = slices.ruleNote || core.ruleNote;
    if (core.coverDays) merged.coverDays = core.coverDays;
    const coreCats = core.catalogs || {};
    const sliceCats = slices.catalogs || {};
    merged.catalogs = {
      warehouses: (sliceCats.warehouses && sliceCats.warehouses.length ? sliceCats.warehouses : coreCats.warehouses) || [],
      writers: sliceCats.writers || [],
      yearMonths: sliceCats.yearMonths || [],
    };
    return merged;
  }
  return next;
}

/** Full payload for Ask Mike / export / non-progressive clients. */
export async function loadWarehouse(q: OpsQuery, options?: { limit?: number }) {
  const [core, slices] = await Promise.all([loadWarehouseCore(q), loadWarehouseSlices(q, options)]);
  return mergeWarehouse(core, slices);
}
