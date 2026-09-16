"use client";

import { useSearchParams } from "next/navigation";
import { parseDimensionFilters } from "./dimensionFilters";

export function useInvoiceQuery() {
  const searchParams = useSearchParams();
  const year = searchParams.get("year") || "";
  const month = searchParams.get("month") || "";
  const salesman = searchParams.get("salesman") || "";
  const branch = searchParams.get("branch") || "";
  const dims = parseDimensionFilters(searchParams);
  const params = new URLSearchParams();
  if (year) params.set("year", year);
  if (month) params.set("month", month);
  if (salesman) params.set("salesman", salesman);
  if (branch) params.set("branch", branch);
  if (dims.productLine) params.set("productLine", dims.productLine);
  if (dims.priceGroup) params.set("priceGroup", dims.priceGroup);
  const qs = params.toString();
  return {
    year,
    month,
    salesman,
    branch,
    productLine: dims.productLine || "",
    priceGroup: dims.priceGroup || "",
    productLines: dims.productLines,
    priceGroups: dims.priceGroups,
    suffix: qs ? `?${qs}` : "",
  };
}
