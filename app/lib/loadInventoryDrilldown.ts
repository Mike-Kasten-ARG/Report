// @ts-nocheck
import { COVER_WEEKS, DONUT_SLICE_MAX, coverBucketOf, filterCells, loadInventoryBundle, productRollup } from "./inventoryLib";
import { DEMAND_RULE, DEMAND_TYPE_NOTE, GMROI_RULE, groupTopN, namedDonutLabels, parseInventoryQuery, type InventoryQuery } from "./inventoryQuery";
import { skuInventoryRatios } from "./inventoryRatios";
import { compareNullableNumber, inventorySkuKey, normalizeWeekIso } from "./inventoryPresent";
import { DRILLDOWN_METRICS, EXPORT_ROW_MAX, emptyToNull } from "./drilldown";
import { displayFilterLabel } from "./demo/incomingFilterLabel";
import { resolveDemoInventoryQuery } from "./demo/resolveIdentityFilter";
import { inventoryCostBasisNote, loadInventoryUomMap, uomForProduct, type InventoryUom } from "./inventoryUom";
import { formatAsOf } from "./format/display";
import { attachDrillTenant, withTenantColumn } from "./tenantScopeQuery";
import { requireScopeForRequest } from "./tenantScopeRequest";

const PAGE_SIZE_MAX = 100;

type Grain = "cells" | "products" | "shorts" | "weekly";
type RollupRow = ReturnType<typeof productRollup>[number];

function metricTitle(metric: string) {
  return DRILLDOWN_METRICS[metric as keyof typeof DRILLDOWN_METRICS] || "Raw data";
}

function flagOn(value: string | null) {
  return value === "1" || value === "true";
}

function cloneQuery(q: InventoryQuery): InventoryQuery {
  return {
    products: q.products.slice(),
    ranks: q.ranks.slice(),
    warehouses: q.warehouses.slice(),
    lines: q.lines.slice(),
    vendors: q.vendors.slice(),
    demand: q.demand,
    valueAnalysis: q.valueAnalysis,
  };
}

function grainFor(metric: string, week: string | null): Grain {
  if (metric === "demandWindow" || metric === "demandWeek" || week) return "weekly";
  if (
    metric === "atRiskSkus" ||
    metric === "shortValue" ||
    metric === "shortQty" ||
    metric === "aItemWeeksCover" ||
    metric === "zeroOh" ||
    metric === "belowCover"
  ) {
    return "shorts";
  }
  if (
    metric === "invProducts" ||
    metric === "avgWeeklyDemand" ||
    metric === "peakWeeklyDemand" ||
    metric === "invRevenue" ||
    metric === "invValue" ||
    metric === "invTurns" ||
    metric === "gmroi" ||
    metric === "periodGmroi" ||
    metric === "invGmPct" ||
    metric === "invDio" ||
    metric === "invCogsTurns" ||
    metric === "cover"
  ) {
    return "products";
  }
  return "cells";
}

function topLabels(rolled: RollupRow[], key: "productLine" | "vendor", valueKey: "value" | "shortValue") {
  const map: Record<string, number> = {};
  const labels: string[] = [];
  for (let i = 0; i < rolled.length; i++) {
    const label = rolled[i][key] || "Unknown";
    if (!map[label]) {
      map[label] = 0;
      labels.push(label);
    }
    map[label] += rolled[i][valueKey];
  }
  const slices: { label: string; value: number }[] = [];
  for (let i = 0; i < labels.length; i++) {
    if (map[labels[i]] > 0) slices.push({ label: labels[i], value: map[labels[i]] });
  }
  const grouped = groupTopN(slices, DONUT_SLICE_MAX);
  const top: string[] = [];
  for (let i = 0; i < grouped.length; i++) {
    if (grouped[i].label !== "Other") top.push(grouped[i].label);
  }
  return top;
}

function demandFields(product: { demandType: string; avgWeekly: number; peakWeekly: number; weeksSold: number } | undefined) {
  return {
    demandType: product ? product.demandType : "No Demand",
    avgWeekly: product ? product.avgWeekly : 0,
    peakWeekly: product ? product.peakWeekly : 0,
    weeksSold: product ? product.weeksSold : 0,
    demandRule: DEMAND_RULE,
  };
}

function pricedUnitCostByProd(cells: { tenant?: string; prod: string; warehouse: string; unitCost: number }[]) {
  const map: Record<string, number> = {};
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    if (!(cell.unitCost > 0)) continue;
    const key = inventorySkuKey(cell.tenant, cell.prod);
    const prev = map[key];
    if (cell.warehouse === "1" || prev == null) map[key] = cell.unitCost;
  }
  return map;
}

function withUom<T extends { prod: string }>(
  row: T,
  uoms: Record<string, InventoryUom>,
  numbers?: { oh?: number; value?: number; unitCost?: number },
  tenant?: string
) {
  const uom = uomForProduct(uoms, row.prod, numbers, tenant);
  return Object.assign({}, row, {
    stockUom: uom.stockUom,
    pricingUom: uom.pricingUom,
    costBasis: inventoryCostBasisNote(uom.pricingUom, uom.stockUom),
  });
}

function productView(row: RollupRow, pricedUnitCost?: number) {
  const demand = demandFields(row);
  const ratios = skuInventoryRatios({ sales12w: row.revenue12w, gp12w: row.gp12w, inventoryValue: row.value });
  return {
    prod: row.prod,
    warehouses: row.warehouses.join(", ") || "none",
    rank: row.overallRank,
    vendor: row.vendor,
    productLine: row.productLine,
    demandType: demand.demandType,
    avgWeekly: demand.avgWeekly,
    peakWeekly: demand.peakWeekly,
    weeksSold: demand.weeksSold,
    demandRule: demand.demandRule,
    oh: row.oh,
    value: row.value,
    unitCost: pricedUnitCost != null && pricedUnitCost > 0 ? pricedUnitCost : row.unitCost,
    onPo: row.onPo,
    inbound: row.inbound,
    avail: row.avail,
    committed: row.committed,
    revenue12w: row.revenue12w,
    gp12w: ratios.gp12w,
    cogs12w: ratios.cogs12w,
    gmPct: ratios.gmPct,
    turns: ratios.turns,
    turnsInfinite: ratios.turnsInfinite,
    gmroi: ratios.gmroi,
    gmroiInfinite: ratios.gmroiInfinite,
    periodGmroi: ratios.periodGmroi,
    cogsTurns: ratios.cogsTurns,
    dio: ratios.dio,
    need: row.need,
    shortQty: row.shortQty,
    shortValue: row.shortValue,
    weeksCover: row.weeksCover,
    atRisk: row.atRisk,
  };
}

function cellView(cell: {
  prod: string;
  warehouse: string;
  oh: number;
  value: number;
  unitCost: number;
  onPo: number;
  inbound: number;
  outbound: number;
  committed: number;
  avail: number;
  whseRank: string;
  overallRank: string;
}, product: { productLine: string; vendor: string; overallRank: string; demandType: string; avgWeekly: number; peakWeekly: number; weeksSold: number } | undefined) {
  const demand = demandFields(product);
  return {
    prod: cell.prod,
    warehouse: cell.warehouse,
    rank: product && product.overallRank ? product.overallRank : cell.overallRank || cell.whseRank || "Unranked",
    whseRank: cell.whseRank || "",
    productLine: product ? product.productLine : "Unknown",
    vendor: product ? product.vendor : "Unknown",
    demandType: demand.demandType,
    avgWeekly: demand.avgWeekly,
    peakWeekly: demand.peakWeekly,
    weeksSold: demand.weeksSold,
    demandRule: demand.demandRule,
    oh: cell.oh,
    value: cell.value,
    unitCost: cell.unitCost,
    onPo: cell.onPo,
    inbound: cell.inbound,
    outbound: cell.outbound,
    committed: cell.committed,
    avail: cell.avail,
    weeksCover: demand.avgWeekly > 0 ? cell.oh / demand.avgWeekly : null,
  };
}

type DrillColumn = { key: string; label: string; format?: string; uomKey?: string; hintKey?: string; total?: boolean };

const DEMAND_COLUMNS: DrillColumn[] = [
  { key: "demandType", label: "Demand type" },
  { key: "avgWeekly", label: "Avg weekly demand", format: "number" },
  { key: "peakWeekly", label: "Peak weekly demand", format: "number" },
  { key: "weeksSold", label: "Weeks sold (of 12)", format: "number" },
  { key: "demandRule", label: "Demand rule" },
];

const CELL_COLUMNS: DrillColumn[] = [
  { key: "prod", label: "Product" },
  { key: "warehouse", label: "Warehouse" },
  { key: "rank", label: "Overall rank" },
  { key: "whseRank", label: "Warehouse rank" },
  { key: "productLine", label: "Product line" },
  { key: "vendor", label: "Primary vendor" },
  ...DEMAND_COLUMNS,
  { key: "oh", label: "On hand", format: "number", uomKey: "stockUom" },
  { key: "value", label: "Stock value", format: "money", hintKey: "costBasis" },
  { key: "unitCost", label: "Unit cost", format: "money", uomKey: "pricingUom", total: false },
  { key: "onPo", label: "On PO", format: "number" },
  { key: "inbound", label: "Inbound transfer", format: "number" },
  { key: "outbound", label: "Outbound transfer", format: "number" },
  { key: "committed", label: "Committed", format: "number" },
  { key: "avail", label: "Available", format: "number" },
  { key: "weeksCover", label: "Weeks of cover", format: "number" },
];

const PRODUCT_COLUMNS: DrillColumn[] = [
  { key: "prod", label: "Product" },
  { key: "warehouses", label: "Warehouse" },
  { key: "rank", label: "Overall rank" },
  { key: "vendor", label: "Primary vendor" },
  { key: "productLine", label: "Product line" },
  ...DEMAND_COLUMNS,
  { key: "oh", label: "On hand", format: "number", uomKey: "stockUom" },
  { key: "value", label: "Stock value", format: "money", hintKey: "costBasis" },
  { key: "unitCost", label: "Unit cost", format: "money", uomKey: "pricingUom", total: false },
  { key: "onPo", label: "On PO", format: "number" },
  { key: "inbound", label: "Inbound transfer", format: "number" },
  { key: "avail", label: "Available", format: "number" },
  { key: "revenue12w", label: "12-week sales $", format: "money" },
  { key: "gp12w", label: "12-week GP $", format: "money" },
  { key: "cogs12w", label: "12-week COGS $", format: "money" },
  { key: "gmPct", label: "GM %", format: "number" },
  { key: "turns", label: "Turns (annualized)", format: "number", total: false },
  { key: "gmroi", label: "GMROI (annualized)", format: "number", total: false },
  { key: "periodGmroi", label: "12-week GMROI", format: "number", total: false },
  { key: "cogsTurns", label: "COGS turns (annualized)", format: "number", total: false },
  { key: "dio", label: "Days inventory", format: "number", total: false },
  { key: "need", label: "Need (peak × 4)", format: "number" },
  { key: "shortQty", label: "Short qty", format: "number" },
  { key: "shortValue", label: "Short $", format: "money" },
  { key: "weeksCover", label: "Weeks of cover", format: "number" },
];

const WEEKLY_COLUMNS: DrillColumn[] = [
  { key: "prod", label: "Product" },
  { key: "week", label: "Week", format: "date" },
  { key: "units", label: "Units shipped", format: "number" },
  { key: "sales", label: "Sales $", format: "money" },
  { key: "rank", label: "Overall rank" },
  { key: "productLine", label: "Product line" },
  { key: "vendor", label: "Primary vendor" },
  ...DEMAND_COLUMNS,
];

export async function loadInventoryDrilldown(
  request: Request,
  options?: { allRows?: boolean; scope?: Parameters<typeof requireScopeForRequest>[1] }
) {
  const scope = await requireScopeForRequest(request, options && options.scope);
  const companyTag =
    scope.mode === "combined" ? null : String((scope.primary && scope.primary.tag) || "").trim() || null;
  const { searchParams } = new URL(request.url);
  const metric = emptyToNull(searchParams.get("metric")) || "invTotalValue";
  const cover = emptyToNull(searchParams.get("cover"));
  const week = emptyToNull(searchParams.get("week"));
  const atRiskFlag = flagOn(searchParams.get("atRisk")) || metric === "atRiskSkus" || metric === "shortValue" || metric === "shortQty" || metric === "aItemWeeksCover";
  const zeroOhFlag = flagOn(searchParams.get("zeroOh")) || metric === "zeroOh";
  const belowCoverFlag = flagOn(searchParams.get("belowCover")) || metric === "belowCover";
  const grain = grainFor(metric, week);
  const incomingQ = parseInventoryQuery(request);
  const q = cloneQuery(
    await resolveDemoInventoryQuery(Object.assign({}, incomingQ, { companyTag: companyTag }))
  );

  if (metric === "aItemWeeksCover") {
    if (!q.ranks.length) q.ranks.push("A");
    else {
      const next: string[] = [];
      for (let i = 0; i < q.ranks.length; i++) {
        if (q.ranks[i] === "A") next.push("A");
      }
      q.ranks = next;
    }
  }

  const linesOther = q.lines.length === 1 && q.lines[0] === "Other";
  const vendorsOther = q.vendors.length === 1 && q.vendors[0] === "Other";
  const exceptVendors = (searchParams.get("exceptVendors") || "")
    .split("|")
    .map(function (label) { return label.trim(); })
    .filter(Boolean);
  if (linesOther) q.lines = [];
  if (vendorsOther) q.vendors = [];

  const rawPage = parseInt(searchParams.get("page") || "0", 10);
  const rawSize = parseInt(searchParams.get("pageSize") || "50", 10);
  const page = options?.allRows ? 0 : Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 0;
  const pageSize = options?.allRows
    ? EXPORT_ROW_MAX
    : Math.max(1, Math.min(Number.isNaN(rawSize) ? 50 : rawSize, PAGE_SIZE_MAX));
  const offset = page * pageSize;

  const scopeOpts = { companyTag: companyTag, tenantScope: scope };
  const [bundle, uoms] = await Promise.all([
    loadInventoryBundle(companyTag, scopeOpts),
    loadInventoryUomMap(companyTag, scopeOpts),
  ]);
  const pricedCosts = pricedUnitCostByProd(bundle.cells);
  const demandOnly = grain === "shorts";
  const filtered = filterCells(bundle, q, demandOnly ? { demandOnly: true } : undefined);
  let rolled = productRollup(filtered.cells, filtered.products);

  if (linesOther) {
    const keep = topLabels(rolled, "productLine", "value");
    rolled = rolled.filter((row) => keep.indexOf(row.productLine) < 0);
  }
  if (vendorsOther && grain !== "shorts") {
    const keep = topLabels(rolled, "vendor", "value");
    rolled = rolled.filter((row) => keep.indexOf(row.vendor) < 0);
  }

  if (cover) {
    rolled = rolled.filter((row) => coverBucketOf(row) === cover);
  }
  if (atRiskFlag) {
    rolled = rolled.filter((row) => row.atRisk);
  }
  if (vendorsOther && grain === "shorts") {
    const named = exceptVendors.length
      ? exceptVendors
      : namedDonutLabels(rolled.map(function (row) {
          return { label: row.vendor || "Unknown", value: row.shortValue };
        }));
    rolled = rolled.filter((row) => named.indexOf(row.vendor || "Unknown") < 0);
  }
  if (zeroOhFlag) {
    rolled = rolled.filter((row) => row.oh <= 0 && row.avgWeekly > 0);
  }
  if (belowCoverFlag) {
    rolled = rolled.filter((row) => row.avgWeekly > 0 && (row.weeksCover == null || row.weeksCover < COVER_WEEKS));
  }
  if (metric === "aItemWeeksCover") {
    rolled = rolled.filter((row) => row.overallRank === "A" && row.atRisk);
  }

  const prodSet: Record<string, boolean> = {};
  for (let i = 0; i < rolled.length; i++) prodSet[inventorySkuKey(rolled[i].tenant, rolled[i].prod)] = true;

  const filters: string[] = [];
  if (q.products.length) {
    filters.push("Product: " + (displayFilterLabel(incomingQ.products.join(", "), q.products.join(", ")) || q.products.join(", ")));
  }
  if (q.ranks.length) filters.push("Overall Rank: " + q.ranks.join(", "));
  if (q.warehouses.length) filters.push("Warehouse: " + q.warehouses.join(", "));
  if (linesOther) filters.push("Product line: Other");
  else if (q.lines.length) {
    filters.push("Product line: " + (displayFilterLabel(incomingQ.lines.join(", "), q.lines.join(", ")) || q.lines.join(", ")));
  }
  if (vendorsOther) filters.push("Vendor: Other");
  else if (q.vendors.length) {
    filters.push("Vendor: " + (displayFilterLabel(incomingQ.vendors.join(", "), q.vendors.join(", ")) || q.vendors.join(", ")));
  }
  if (q.demand) filters.push("Demand: " + q.demand);
  if (q.valueAnalysis) filters.push("Value analysis: " + q.valueAnalysis);
  if (cover) filters.push("Cover: " + cover);
  if (week) filters.push("Week of " + week);
  if (atRiskFlag) filters.push("At-risk SKUs");
  if (zeroOhFlag) filters.push("Zero on-hand with demand");
  if (belowCoverFlag) filters.push("Below " + COVER_WEEKS + " weeks of cover");
  if (bundle.asOf) {
    const stamp = String(bundle.asOf);
    filters.push(formatAsOf(stamp, stamp));
  }

  const subtitle = filters.length ? filters.join(" · ") : "All inventory";

  if (grain === "weekly") {
    const meta = filtered.meta;
    const weeklyRows: any[] = [];
    let units = 0;
    let sales = 0;
    for (let i = 0; i < bundle.weekly.length; i++) {
      const point = bundle.weekly[i];
      if (!prodSet[inventorySkuKey(point.tenant, point.prod)]) continue;
      if (week && normalizeWeekIso(point.week) !== normalizeWeekIso(week)) continue;
      const product = meta[inventorySkuKey(point.tenant, point.prod)];
      const demand = demandFields(product);
      weeklyRows.push(attachDrillTenant(scope, {
        prod: point.prod,
        week: point.week,
        units: point.units,
        sales: point.sales,
        rank: product ? product.overallRank : "Unranked",
        productLine: product ? product.productLine : "Unknown",
        vendor: product ? product.vendor : "Unknown",
        demandType: demand.demandType,
        avgWeekly: demand.avgWeekly,
        peakWeekly: demand.peakWeekly,
        weeksSold: demand.weeksSold,
        demandRule: demand.demandRule,
      }, point.tenant || ""));
      units += point.units;
      sales += point.sales;
    }
    weeklyRows.sort((a, b) => String(b.week).localeCompare(String(a.week)) || b.units - a.units || String(a.prod).localeCompare(String(b.prod)) || String(a.tenant || "").localeCompare(String(b.tenant || "")));
    const totalRows = weeklyRows.length;
    const rows = weeklyRows.slice(offset, offset + pageSize);
    return {
      title: metricTitle(metric),
      subtitle: subtitle,
      grain: grain,
      dash: "inventory",
      note: DEMAND_TYPE_NOTE,
      amountLabel: "Sales $",
      gpLabel: "Units shipped",
      amountFormat: "money",
      gpFormat: "number",
      totals: { rows: totalRows, revenue: sales, gp: units },
      columns: withTenantColumn(scope, WEEKLY_COLUMNS),
      rows: rows,
      page: page,
      pageSize: pageSize,
      totalRows: totalRows,
    };
  }

  if (grain === "cells") {
    const meta = filtered.meta;
    const cellRows: any[] = [];
    let value = 0;
    let oh = 0;
    for (let i = 0; i < filtered.cells.length; i++) {
      const cell = filtered.cells[i];
      if (!prodSet[inventorySkuKey(cell.tenant, cell.prod)]) continue;
      const view = attachDrillTenant(
        scope,
        withUom(
          cellView(cell, meta[inventorySkuKey(cell.tenant, cell.prod)]),
          uoms,
          {
            oh: cell.oh,
            value: cell.value,
            unitCost: cell.unitCost,
          },
          cell.tenant
        ),
        cell.tenant || ""
      );
      cellRows.push(view);
      value += view.value;
      oh += view.oh;
    }
    cellRows.sort((a, b) => b.value - a.value || b.oh - a.oh || String(a.prod).localeCompare(String(b.prod)) || String(a.tenant || "").localeCompare(String(b.tenant || "")) || String(a.warehouse).localeCompare(String(b.warehouse)));
    const totalRows = cellRows.length;
    return {
      title: metricTitle(metric),
      subtitle: subtitle,
      grain: grain,
      dash: "inventory",
      note: DEMAND_TYPE_NOTE,
      amountLabel: "Stock value",
      gpLabel: "On hand",
      amountFormat: "money",
      gpFormat: "number",
      totals: { rows: totalRows, revenue: value, gp: oh },
      columns: withTenantColumn(scope, CELL_COLUMNS),
      rows: cellRows.slice(offset, offset + pageSize),
      page: page,
      pageSize: pageSize,
      totalRows: totalRows,
    };
  }

  const views = rolled.map(function (row) {
    const unitCost = pricedCosts[inventorySkuKey(row.tenant, row.prod)];
    return attachDrillTenant(
      scope,
      withUom(
        productView(row, unitCost),
        uoms,
        {
          oh: row.oh,
          value: row.value,
          unitCost: unitCost != null && unitCost > 0 ? unitCost : row.unitCost,
        },
        row.tenant
      ),
      row.tenant || ""
    );
  });
  const gmroiMetric =
    metric === "gmroi" ||
    metric === "periodGmroi" ||
    metric === "invGmPct" ||
    metric === "invDio" ||
    metric === "invCogsTurns" ||
    metric === "invTurns";
  if (grain === "shorts") {
    views.sort((a, b) => b.shortValue - a.shortValue || b.shortQty - a.shortQty || String(a.prod).localeCompare(String(b.prod)) || String(a.tenant || "").localeCompare(String(b.tenant || "")));
  } else if (metric === "gmroi" || metric === "periodGmroi") {
    views.sort((a, b) => compareNullableNumber(a.gmroi, b.gmroi, "desc") || b.value - a.value || String(a.prod).localeCompare(String(b.prod)) || String(a.tenant || "").localeCompare(String(b.tenant || "")));
  } else if (metric === "invTurns" || metric === "invCogsTurns") {
    views.sort((a, b) => compareNullableNumber(a.turns, b.turns, "desc") || b.value - a.value || String(a.prod).localeCompare(String(b.prod)) || String(a.tenant || "").localeCompare(String(b.tenant || "")));
  } else {
    views.sort((a, b) => b.value - a.value || String(a.prod).localeCompare(String(b.prod)) || String(a.tenant || "").localeCompare(String(b.tenant || "")));
  }

  let amount = 0;
  let qty = 0;
  for (let i = 0; i < views.length; i++) {
    if (grain === "shorts") {
      amount += views[i].shortValue;
      qty += views[i].shortQty;
    } else if (gmroiMetric) {
      amount += views[i].gp12w;
      qty += views[i].value;
    } else {
      amount += views[i].value;
      qty += views[i].oh;
    }
  }

  const totalRows = views.length;
  return {
    title: metricTitle(metric),
    subtitle: subtitle,
    grain: grain,
    dash: "inventory",
    note: gmroiMetric ? GMROI_RULE : DEMAND_TYPE_NOTE,
    amountLabel: grain === "shorts" ? "Short $" : gmroiMetric ? "12-week GP $" : "Stock value",
    gpLabel: grain === "shorts" ? "Short qty" : gmroiMetric ? "Stock value" : "On hand",
    amountFormat: "money",
    gpFormat: gmroiMetric ? "money" : "number",
    totals: { rows: totalRows, revenue: amount, gp: qty },
    columns: withTenantColumn(scope, PRODUCT_COLUMNS),
    rows: views.slice(offset, offset + pageSize),
    page: page,
    pageSize: pageSize,
    totalRows: totalRows,
  };
}
