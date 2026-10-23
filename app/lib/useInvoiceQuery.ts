"use client";

import { useSearchParams } from "next/navigation";
import { querySuffix } from "./auth/tenantFilter";
import { parseDimensionFilters } from "./dimensionFilters";
import { parseSalesmanSearchParam, serializeSalesmanParam } from "./salesmanFilterUi";
import { useSelectedTenantId } from "./useTenantScope";

export function useInvoiceQuery() {
  const searchParams = useSearchParams();
  const tenantId = useSelectedTenantId();
  const year = searchParams.get("year") || "";
  const month = searchParams.get("month") || "";
  const from = searchParams.get("from") || "";
  const to = searchParams.get("to") || "";
  const salesman = serializeSalesmanParam(parseSalesmanSearchParam(searchParams)) || "";
  const branch = searchParams.get("branch") || "";
  const dims = parseDimensionFilters(searchParams);
  const params = new URLSearchParams();
  if (from && to) {
    params.set("from", from);
    params.set("to", to);
  } else {
    if (year) params.set("year", year);
    if (month) params.set("month", month);
  }
  if (salesman) params.set("salesman", salesman);
  if (branch) params.set("branch", branch);
  if (dims.productLine) params.set("productLine", dims.productLine);
  if (dims.priceGroup) params.set("priceGroup", dims.priceGroup);
  const product = searchParams.get("product") || searchParams.get("prod") || "";
  if (product && product !== "all") params.set("product", product);
  const whatIf = searchParams.get("whatIf") || "";
  if (whatIf) params.set("whatIf", whatIf);
  return {
    year,
    month,
    from,
    to,
    salesman,
    branch,
    productLine: dims.productLine || "",
    priceGroup: dims.priceGroup || "",
    product: product && product !== "all" ? product : "",
    productLines: dims.productLines,
    priceGroups: dims.priceGroups,
    tenantId: tenantId,
    suffix: querySuffix(params, tenantId),
    hrefSuffix: querySuffix(params, tenantId),
  };
}
