"use client";
// @ts-nocheck

import { useSearchParams } from "next/navigation";
import { querySuffix } from "./auth/tenantFilter";
import { useInvoiceQuery } from "./useInvoiceQuery";

export function usePurchasingQuery() {
  const base = useInvoiceQuery();
  const searchParams = useSearchParams();
  const vendor = searchParams.get("vendor") || "";
  const buyer = searchParams.get("buyer") || "";
  const warehouse = searchParams.get("warehouse") || searchParams.get("whse") || "";
  const q = searchParams.get("q") || "";
  const sort = searchParams.get("sort") || "";
  const po = searchParams.get("po") || "";
  const whatIf = searchParams.get("whatIf") || "";

  const params = new URLSearchParams();
  if (base.year) params.set("year", base.year);
  if (base.month) params.set("month", base.month);
  if (base.branch) params.set("branch", base.branch);
  if (vendor) params.set("vendor", vendor);
  if (buyer) params.set("buyer", buyer);
  if (warehouse) params.set("warehouse", warehouse);
  if (q) params.set("q", q);
  if (sort) params.set("sort", sort);
  if (po) params.set("po", po);
  if (whatIf) params.set("whatIf", whatIf);
  return {
    year: base.year,
    month: base.month,
    branch: base.branch,
    vendor,
    buyer,
    warehouse,
    q,
    sort,
    po,
    tenantId: base.tenantId,
    suffix: querySuffix(params, base.tenantId),
    hrefSuffix: querySuffix(params, base.tenantId),
  };
}
