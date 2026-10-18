import { dashHref } from "../dashHref";
import { COVER_WEEKS, productEntityKey, productRollup, type InventoryBundle, type WarehouseCell } from "../inventoryLib";
import { makePrediction } from "./format";
import {
  coverWeeksFromLead,
  excessVsCover,
  hasLocationSplit,
  isLocationImbalance,
  limitPredictions,
  moneyLabel,
  qtyLabel,
  shortVsCover,
} from "./rules";
import type { Prediction, PredictContext } from "./types";
import { combinedTenantParams, isCombinedScope, masterKey, tenantTagOf } from "../tenantScopeQuery";

function href(ctx: PredictContext, path: string, extra?: Record<string, string>) {
  return dashHref(
    path,
    { year: ctx.year, month: ctx.month, salesman: ctx.salesman, branch: ctx.branch, productLine: ctx.productLine, priceGroup: ctx.priceGroup },
    extra
  );
}

function rankBoost(rank: string) {
  const r = String(rank || "").toUpperCase();
  if (r === "A") return 18;
  if (r === "B") return 8;
  return 0;
}

function locationWarehouses(cells: WarehouseCell[]) {
  const out: string[] = [];
  for (let i = 0; i < cells.length; i++) {
    const w = String(cells[i].warehouse || "").trim();
    if (!w || w.toLowerCase() === "unknown") continue;
    if (out.indexOf(w) < 0) out.push(w);
  }
  return out;
}

export function locationSkipReason(cells: WarehouseCell[]) {
  const warehouses = locationWarehouses(cells);
  if (warehouses.length <= 1) {
    return "No location data — inventory is in one warehouse (or none), so imbalance is skipped.";
  }
  return null;
}

export const COMPANY_DEMAND_TRANSFER_NOTE =
  "Based on company-wide demand; per-warehouse demand unavailable";

export const TRANSFER_ACTION = "Open Inventory Overview and consider a warehouse transfer.";
export const NO_LOCATION_DEMAND_ACTION = "Open Inventory Overview to review on-hand by warehouse.";

/** True when warehouse cells carry their own demand, not only company rollup. */
export function hasPerWarehouseDemand(cells: WarehouseCell[]) {
  for (let i = 0; i < cells.length; i++) {
    const n = Number(cells[i].avgWeekly);
    if (Number.isFinite(n) && n > 0) return true;
  }
  return false;
}

export function predictStockouts(
  ctx: PredictContext,
  bundle: InventoryBundle,
  leadByVendor: Record<string, number>
): Prediction[] {
  const rows = productRollup(bundle.cells, bundle.products);
  const out: Prediction[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!(row.avgWeekly > 0)) continue;
    const vendorKey = String(row.vendor || "").trim().toLowerCase();
    const leadDays = vendorKey && leadByVendor[vendorKey] != null ? leadByVendor[vendorKey] : null;
    const coverWeeks = coverWeeksFromLead(leadDays, COVER_WEEKS);
    const incoming = row.onPo + row.inbound;
    const shortLead = shortVsCover(row.oh, incoming, row.avgWeekly, coverWeeks);
    const weeksCover = row.avgWeekly > 0 ? row.oh / row.avgWeekly : null;
    if (!row.atRisk && !(shortLead > 0)) continue;
    if (!(row.shortValue > 0 || shortLead > 0 || row.oh <= 0)) continue;

    let score = 48 + rankBoost(row.overallRank);
    if (row.oh <= 0) score += 18;
    if (row.avail <= 0 && row.oh > 0) score += 10;
    if (row.demandType === "Uniform Demand") score += 12;
    if (row.demandType === "Variable Demand") score -= 8;
    if (leadDays != null && leadDays > 0) score += 10;
    if (incoming > 0) score -= 8;
    if (weeksCover != null && weeksCover < 2) score += 10;

    const leadBit =
      leadDays != null && leadDays > 0
        ? "vendor lead ~" + Math.round(leadDays) + " days"
        : "4-week cover target (no SKU lead time on the extract)";
    out.push(
      makePrediction({
        type: "stockout",
        typeLabel: "Stockout / reorder risk",
        subjectKey: isCombinedScope(ctx) ? masterKey(row.tenant || "", row.prod) : row.prod,
        title: "Forecast stockout risk · " + row.prod,
        forecast:
          row.prod +
          " is likely to stock out before replenishment if the last 12 weeks of shipments hold.",
        confidencePct: score,
        drivers: [
          "12-week avg " + qtyLabel(row.avgWeekly) + "/wk · peak " + qtyLabel(row.peakWeekly) + "/wk",
          "On hand " + qtyLabel(row.oh, 0) + (incoming ? " · inbound/PO " + qtyLabel(incoming, 0) : ""),
          leadBit,
          weeksCover != null ? "Weeks of cover " + qtyLabel(weeksCover) : "No cover (zero OH)",
        ],
        action: "Cover this SKU on Inventory Shorts — A items first.",
        href: href(ctx, "/inventory-dash/shorts", Object.assign({ product: row.prod }, combinedTenantParams(ctx, row))),
        subject: { kind: "sku", key: row.prod, name: row.prod },
        tenant: isCombinedScope(ctx) ? tenantTagOf(row) : undefined,
        metrics: {
          oh: row.oh,
          avgWeekly: row.avgWeekly,
          peakWeekly: row.peakWeekly,
          shortQty: row.shortQty,
          shortValue: Math.round(row.shortValue),
          leadDays: leadDays,
          coverWeeks: Math.round(coverWeeks * 10) / 10,
        },
      })
    );
  }
  return limitPredictions(out);
}

export function predictSlowMovers(ctx: PredictContext, bundle: InventoryBundle): Prediction[] {
  const rows = productRollup(bundle.cells, bundle.products);
  const out: Prediction[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!(row.value > 250)) continue;
    const noDemand = !(row.avgWeekly > 0);
    const slow =
      !noDemand && row.weeksSold <= 2 && row.weeksCover != null && row.weeksCover >= 13;
    if (!noDemand && !slow) continue;

    let score = noDemand ? 70 : 55;
    if (row.value >= 2000) score += 12;
    if (row.value >= 10000) score += 8;
    if (row.weeksSold === 0) score += 8;

    out.push(
      makePrediction({
        type: "slow_mover",
        typeLabel: "Dead / slow-movers",
        subjectKey: isCombinedScope(ctx) ? masterKey(row.tenant || "", row.prod) : row.prod,
        title: (noDemand ? "Forecast dead stock · " : "Forecast slow-mover · ") + row.prod,
        forecast: noDemand
          ? row.prod + " looks like dead stock if the last 12 weeks of zero shipments continue."
          : row.prod + " looks like a slow-mover if the thin 12-week demand pattern holds.",
        confidencePct: score,
        drivers: [
          noDemand
            ? "No shipments in the last 12 weeks"
            : "Sold in " + String(row.weeksSold) + " of 12 weeks",
          "On-hand value " + moneyLabel(row.value),
          row.weeksCover != null ? "Weeks of cover " + qtyLabel(row.weeksCover) : "No demand cover",
          row.overallRank ? "Rank " + row.overallRank : "Unranked",
        ],
        action: "Review Inventory Value — consider return-to-vendor or transfer.",
        href: href(ctx, "/inventory-dash/value", Object.assign({ product: row.prod }, combinedTenantParams(ctx, row))),
        subject: { kind: "sku", key: row.prod, name: row.prod },
        tenant: isCombinedScope(ctx) ? tenantTagOf(row) : undefined,
        metrics: {
          value: Math.round(row.value),
          oh: row.oh,
          weeksSold: row.weeksSold,
          weeksCover: row.weeksCover,
          avgWeekly: row.avgWeekly,
        },
      })
    );
  }
  return limitPredictions(out);
}

export function predictOverstock(ctx: PredictContext, bundle: InventoryBundle): Prediction[] {
  const rows = productRollup(bundle.cells, bundle.products);
  const out: Prediction[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!(row.oh > 0) || !(row.value > 250)) continue;
    const excessQty = excessVsCover(row.oh, row.need);
    const excessValue = excessQty * (row.unitCost || 0);
    const fatCover = row.weeksCover != null && row.weeksCover >= 13 && row.avgWeekly > 0;
    if (!(excessValue > 500 && (fatCover || excessQty > row.need))) continue;

    let score = 52;
    if (row.weeksCover != null && row.weeksCover >= 20) score += 14;
    if (row.demandType === "Uniform Demand") score += 10;
    if (row.demandType === "No Demand") score += 8;
    if (excessValue >= 5000) score += 10;

    out.push(
      makePrediction({
        type: "overstock",
        typeLabel: "Excess / overstock",
        subjectKey: isCombinedScope(ctx) ? masterKey(row.tenant || "", row.prod) : row.prod,
        title: "Forecast overstock · " + row.prod,
        forecast:
          row.prod +
          " looks overstocked versus a 4-week peak-cover target if recent velocity holds.",
        confidencePct: score,
        drivers: [
          "On hand " + qtyLabel(row.oh, 0) + " vs 4-week need " + qtyLabel(row.need, 0),
          "Forecast excess " + qtyLabel(excessQty, 0) + " · " + moneyLabel(excessValue),
          row.weeksCover != null ? "Weeks of cover " + qtyLabel(row.weeksCover) : "No demand",
          "12-week avg " + qtyLabel(row.avgWeekly) + "/wk",
        ],
        action: "Open Inventory Value and trim buys or transfer surplus.",
        href: href(ctx, "/inventory-dash/value", Object.assign({ product: row.prod }, combinedTenantParams(ctx, row))),
        subject: { kind: "sku", key: row.prod, name: row.prod },
        tenant: isCombinedScope(ctx) ? tenantTagOf(row) : undefined,
        metrics: {
          oh: row.oh,
          need: row.need,
          excessQty: excessQty,
          excessValue: Math.round(excessValue),
          weeksCover: row.weeksCover,
        },
      })
    );
  }
  return limitPredictions(out);
}

export function predictLocationImbalance(
  ctx: PredictContext,
  bundle: InventoryBundle
): { skipReason: string | null; items: Prediction[] } {
  const skip = locationSkipReason(bundle.cells);
  if (skip) return { skipReason: skip, items: [] };

  const byProd: Record<string, WarehouseCell[]> = {};
  for (let i = 0; i < bundle.cells.length; i++) {
    const cell = bundle.cells[i];
    const w = String(cell.warehouse || "").trim();
    if (!w || w.toLowerCase() === "unknown") continue;
    const entity = productEntityKey(cell);
    if (!byProd[entity]) byProd[entity] = [];
    byProd[entity].push(cell);
  }

  const meta: Record<string, { avgWeekly: number; value: number; prod: string; tenant?: string }> = {};
  const rolled = productRollup(bundle.cells, bundle.products);
  for (let i = 0; i < rolled.length; i++) {
    meta[productEntityKey(rolled[i])] = {
      avgWeekly: rolled[i].avgWeekly,
      value: rolled[i].value,
      prod: rolled[i].prod,
      tenant: rolled[i].tenant,
    };
  }

  const out: Prediction[] = [];
  const keys = Object.keys(byProd);
  let splitCount = 0;
  for (let i = 0; i < keys.length; i++) {
    const cells = byProd[keys[i]];
    const warehouses: string[] = [];
    let surplus = cells[0];
    let deficit = cells[0];
    let totalOh = 0;
    for (let c = 0; c < cells.length; c++) {
      const cell = cells[c];
      const w = String(cell.warehouse || "").trim();
      if (w && warehouses.indexOf(w) < 0) warehouses.push(w);
      totalOh += cell.oh;
      if (cell.oh > surplus.oh) surplus = cell;
      if (cell.oh < deficit.oh) deficit = cell;
    }
    if (!hasLocationSplit(warehouses)) continue;
    splitCount += 1;
    const info = meta[keys[i]] || {
      avgWeekly: 0,
      value: 0,
      prod: cells[0] ? cells[0].prod : keys[i],
      tenant: cells[0] ? cells[0].tenant : undefined,
    };
    const prod = info.prod || (cells[0] && cells[0].prod) || keys[i];
    if (!(info.avgWeekly > 0 || info.value > 250)) continue;
    if (
      !isLocationImbalance({
        surplusWh: surplus.warehouse,
        surplusOh: surplus.oh,
        deficitWh: deficit.warehouse,
        deficitOh: deficit.oh,
        totalOh: totalOh,
      })
    ) {
      continue;
    }

    const share = totalOh > 0 ? surplus.oh / totalOh : 0;
    let score = 58;
    if (deficit.oh <= 0) score += 12;
    if (deficit.avail <= 0) score += 6;
    if (share >= 0.85) score += 10;
    if (info.avgWeekly > 0) score += 8;
    const locDemand = hasPerWarehouseDemand(cells);

    out.push(
      makePrediction({
        type: "location_imbalance",
        typeLabel: "Multi-location imbalance",
        subjectKey: isCombinedScope(ctx) ? masterKey(info.tenant || tenantTagOf(cells[0]), prod) : prod,
        title: "Forecast location imbalance · " + prod,
        forecast: locDemand
          ? prod +
            " looks imbalanced — warehouse " +
            surplus.warehouse +
            " holds most stock while " +
            deficit.warehouse +
            " is thin."
          : prod +
            " looks imbalanced on on-hand — warehouse " +
            surplus.warehouse +
            " holds most stock while " +
            deficit.warehouse +
            " is thin. " +
            COMPANY_DEMAND_TRANSFER_NOTE +
            ".",
        confidencePct: score,
        drivers: [
          "WH " + surplus.warehouse + " on hand " + qtyLabel(surplus.oh, 0),
          "WH " + deficit.warehouse + " on hand " + qtyLabel(deficit.oh, 0),
          "Surplus share " + Math.round(share * 100) + "% of company OH",
          locDemand
            ? "Warehouse 12-week demand is on the extract"
            : COMPANY_DEMAND_TRANSFER_NOTE,
        ],
        action: locDemand ? TRANSFER_ACTION : NO_LOCATION_DEMAND_ACTION,
        href: href(ctx, "/inventory-dash/overview", Object.assign({ product: prod }, combinedTenantParams(ctx, cells[0]))),
        subject: { kind: "sku", key: prod, name: prod },
        tenant: isCombinedScope(ctx) ? tenantTagOf(cells[0]) : undefined,
        metrics: {
          surplusOh: surplus.oh,
          deficitOh: deficit.oh,
          surplusWh: surplus.warehouse,
          deficitWh: deficit.warehouse,
          share: Math.round(share * 1000) / 1000,
        },
      })
    );
  }

  if (!splitCount) {
    return {
      skipReason: "No multi-location SKUs — items are stocked in a single warehouse.",
      items: [],
    };
  }
  return { skipReason: null, items: limitPredictions(out) };
}
