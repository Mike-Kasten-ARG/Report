import { dashHref } from "../dashHref";
import { canAccessTab } from "../nav/tabs";
import { loadInventoryBundle, type InventoryBundle } from "../inventoryLib";
import { loadOpenArPosition, sidebarArFilters, type OpenArPosition } from "../openArOverdue";
import { resolveScopedTenantTags, scopeTagOpts } from "../tenantScopeQuery";
import { companyCollectionsFromPosition, predictCollections } from "./cash";
import {
  predictLocationImbalance,
  predictOverstock,
  predictSlowMovers,
  predictStockouts,
} from "./inventory";
import { loadPurchasingPredictBundle } from "./purchasing";
import { predictLatePos, predictSupplierReliability } from "./purchasing";
import { emptyGroup, flattenGroups } from "./rules";
import { predictBuyGaps, predictChurn, predictMarginErosion } from "./sales";
import type { PredictContext, PredictorGroup, PredictorId, PredictResult } from "./types";
import { PREDICT_DISCLAIMER, PREDICTORS } from "./types";

function tabAllowed(ctx: PredictContext, tabId: string) {
  return canAccessTab(
    { isMaster: !!ctx.isMaster, allowedTabs: ctx.allowedTabs },
    tabId
  );
}

function groupOf(
  type: PredictorId,
  items: PredictorGroup["items"],
  skipReason: string | null
): PredictorGroup {
  const base = emptyGroup(type, skipReason);
  base.items = items;
  base.skipped = !!skipReason;
  base.skipReason = skipReason;
  return base;
}

async function safe<T>(label: string, run: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await run();
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "failed";
    if (typeof fallback === "object" && fallback && "skipReason" in (fallback as object)) {
      return fallback;
    }
    throw new Error(label + ": " + msg);
  }
}

export async function runPredictions(
  ctx: PredictContext,
  preloaded?: { inventoryBundle?: InventoryBundle | null; openArPosition?: OpenArPosition | null }
): Promise<PredictResult> {
  const groups: PredictorGroup[] = [];
  const byId: Record<string, PredictorGroup> = {};
  resolveScopedTenantTags(scopeTagOpts(ctx));

  const needInventory = tabAllowed(ctx, "inventory-dash");
  const needPurchasing = tabAllowed(ctx, "purchasing-dash");
  const needSales = tabAllowed(ctx, "invoice-dash") || tabAllowed(ctx, "executive-scorecards");
  const needCash = tabAllowed(ctx, "ar-ap-dash");
  const hasPreloadedBundle = !!(preloaded && Object.prototype.hasOwnProperty.call(preloaded, "inventoryBundle"));

  const inventoryP = !needInventory
    ? Promise.resolve(null)
    : hasPreloadedBundle
      ? Promise.resolve(preloaded && preloaded.inventoryBundle ? preloaded.inventoryBundle : null)
      : loadInventoryBundle(ctx.companyTag, {
          tenantScope: ctx.tenantScope,
          tenantTags: ctx.tenantTags,
        }).catch(function () {
          return null;
        });
  const purchasingP = needPurchasing || needInventory
    ? loadPurchasingPredictBundle(ctx).catch(function () {
        return null;
      })
    : Promise.resolve(null);
  const openArP =
    needCash && !(preloaded && preloaded.openArPosition && preloaded.openArPosition.ready)
      ? loadOpenArPosition(
          sidebarArFilters({
            companyTag: ctx.companyTag,
            salesman: ctx.salesman,
            branch: ctx.branch,
            tenantScope: ctx.tenantScope,
            tenantTags: ctx.tenantTags,
          })
        ).catch(function () {
          return null;
        })
      : Promise.resolve(preloaded && preloaded.openArPosition ? preloaded.openArPosition : null);

  const [bundle, purchasing, loadedPosition] = await Promise.all([inventoryP, purchasingP, openArP]);
  const leadByVendor = purchasing && purchasing.leadByVendor ? purchasing.leadByVendor : {};

  if (!needInventory) {
    groups.push(groupOf("stockout", [], "Tab not granted: Inventory Dash"));
    groups.push(groupOf("slow_mover", [], "Tab not granted: Inventory Dash"));
    groups.push(groupOf("overstock", [], "Tab not granted: Inventory Dash"));
    groups.push(groupOf("location_imbalance", [], "Tab not granted: Inventory Dash"));
  } else if (!bundle) {
    groups.push(groupOf("stockout", [], "Inventory extract unavailable"));
    groups.push(groupOf("slow_mover", [], "Inventory extract unavailable"));
    groups.push(groupOf("overstock", [], "Inventory extract unavailable"));
    groups.push(groupOf("location_imbalance", [], "Inventory extract unavailable"));
  } else {
    groups.push(groupOf("stockout", predictStockouts(ctx, bundle, leadByVendor), null));
    groups.push(groupOf("slow_mover", predictSlowMovers(ctx, bundle), null));
    groups.push(groupOf("overstock", predictOverstock(ctx, bundle), null));
    const loc = predictLocationImbalance(ctx, bundle);
    groups.push(groupOf("location_imbalance", loc.items, loc.skipReason));
  }

  if (!needSales) {
    groups.push(groupOf("churn", [], "Tab not granted: Invoice Dash"));
    groups.push(groupOf("buy_gap", [], "Tab not granted: Invoice Dash"));
    groups.push(groupOf("margin_erosion", [], "Tab not granted: Invoice Dash"));
  } else {
    const [churn, gaps, margin] = await Promise.all([
      safe("churn", function () {
        return predictChurn(ctx);
      }, [] as PredictorGroup["items"]).catch(function () {
        return [] as PredictorGroup["items"];
      }),
      safe("buy_gap", function () {
        return predictBuyGaps(ctx);
      }, [] as PredictorGroup["items"]).catch(function () {
        return [] as PredictorGroup["items"];
      }),
      safe("margin", function () {
        return predictMarginErosion(ctx);
      }, [] as PredictorGroup["items"]).catch(function () {
        return [] as PredictorGroup["items"];
      }),
    ]);
    groups.push(groupOf("churn", churn, null));
    groups.push(groupOf("buy_gap", gaps, null));
    groups.push(groupOf("margin_erosion", margin, null));
  }

  if (!needPurchasing) {
    groups.push(groupOf("late_po", [], "Tab not granted: Purchasing Dash"));
    groups.push(groupOf("supplier_reliability", [], "Tab not granted: Purchasing Dash"));
  } else if (!purchasing) {
    groups.push(groupOf("late_po", [], "Purchasing extract unavailable"));
    groups.push(groupOf("supplier_reliability", [], "Purchasing extract unavailable"));
  } else {
    groups.push(groupOf("late_po", predictLatePos(ctx, purchasing), null));
    groups.push(groupOf("supplier_reliability", predictSupplierReliability(ctx, purchasing), null));
  }

  if (!needCash) {
    groups.push(groupOf("collections", [], "Tab not granted: AR/AP Dash"));
  } else {
    const position = loadedPosition && loadedPosition.ready ? loadedPosition : null;
    try {
      const collections = await predictCollections(ctx, { position: position });
      groups.push(groupOf("collections", collections, null));
    } catch (_e) {
      const fallbackHref = dashHref(
        "/ar-ap-dash/open",
        { year: ctx.year, month: ctx.month, salesman: ctx.salesman, branch: ctx.branch },
        { overdue: "1" }
      );
      const company = position ? companyCollectionsFromPosition(position, fallbackHref) : null;
      if (company) {
        groups.push(groupOf("collections", [company], null));
      } else {
        groups.push(groupOf("collections", [], "Collections overdue data unavailable"));
      }
    }
  }

  for (let i = 0; i < groups.length; i++) byId[groups[i].type] = groups[i];
  const ordered: PredictorGroup[] = [];
  for (let i = 0; i < PREDICTORS.length; i++) {
    ordered.push(byId[PREDICTORS[i].id] || emptyGroup(PREDICTORS[i].id, "Unavailable"));
  }

  const asOf = new Date().toISOString();
  return {
    asOf: asOf,
    labeled: true,
    disclaimer: PREDICT_DISCLAIMER,
    groups: ordered,
    predictions: flattenGroups(ordered),
  };
}

export function predictContextFromAsk(opts: {
  request: Request;
  companyTag: string | null;
  tenantId?: string | null;
  year: string;
  month: string;
  salesman: string;
  branch: string;
  productLine?: string;
  priceGroup?: string;
  allowedTabs?: string[] | null;
  isMaster?: boolean;
  surface?: string;
}): PredictContext {
  return {
    request: opts.request,
    companyTag: opts.companyTag,
    tenantId: opts.tenantId,
    year: opts.year || "all",
    month: opts.month || "all",
    salesman: opts.salesman || "all",
    branch: opts.branch || "all",
    productLine: opts.productLine || "all",
    priceGroup: opts.priceGroup || "all",
    allowedTabs: opts.allowedTabs,
    isMaster: opts.isMaster,
    surface: opts.surface,
  };
}
