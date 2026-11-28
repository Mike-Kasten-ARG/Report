"use client";

import { useSearchParams } from "next/navigation";
import { querySuffix } from "./auth/tenantFilter";
import { mergeCsvLists, parseCsvList } from "./dimensionFilters";
import { listLabel, mergeProductParams } from "./inventoryQuery";
import { useSelectedTenantId } from "./useTenantScope";

export function useInventoryQuery() {
  const searchParams = useSearchParams();
  const tenantId = useSelectedTenantId();
  const products = mergeProductParams(parseCsvList(searchParams, "product"), searchParams.get("prod"));
  const ranks = parseCsvList(searchParams, "rank");
  const warehouses = parseCsvList(searchParams, "warehouse");
  const lines = mergeCsvLists(searchParams, ["productLine", "line"]);
  const priceGroups = parseCsvList(searchParams, "priceGroup");
  const vendors = parseCsvList(searchParams, "vendor");
  const demand = searchParams.get("demand") || "";
  const valueAnalysis = searchParams.get("valueAnalysis") || "";
  const whatIf = searchParams.get("whatIf") || "";

  const params = new URLSearchParams();
  if (products.length) params.set("product", products.join(","));
  if (ranks.length) params.set("rank", ranks.join(","));
  if (warehouses.length) params.set("warehouse", warehouses.join(","));
  if (lines.length) params.set("productLine", lines.join(","));
  if (priceGroups.length) params.set("priceGroup", priceGroups.join(","));
  if (vendors.length) params.set("vendor", vendors.join(","));
  if (demand && demand !== "all") params.set("demand", demand);
  if (valueAnalysis && valueAnalysis !== "all") params.set("valueAnalysis", valueAnalysis);
  if (whatIf) params.set("whatIf", whatIf);
  return {
    products: products,
    ranks: ranks,
    warehouses: warehouses,
    lines: lines,
    priceGroups: priceGroups,
    vendors: vendors,
    demand: demand,
    valueAnalysis: valueAnalysis,
    whatIf: whatIf,
    tenantId: tenantId,
    productLabel: listLabel(products, "All products", "products"),
    rankLabel: listLabel(ranks, "All ranks", "ranks"),
    warehouseLabel: listLabel(warehouses, "All warehouses", "warehouses"),
    lineLabel: listLabel(lines, "All product lines", "lines"),
    priceGroupLabel: listLabel(priceGroups, "All price groups", "groups"),
    vendorLabel: listLabel(vendors, "All vendors", "vendors"),
    suffix: querySuffix(params, tenantId),
    hrefSuffix: querySuffix(params, tenantId),
  };
}
