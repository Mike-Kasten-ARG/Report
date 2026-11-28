"use client";

import { useSearchParams } from "next/navigation";
import { querySuffix } from "./auth/tenantFilter";
import { useInvoiceQuery } from "./useInvoiceQuery";

export function useOpsQuery() {
  const base = useInvoiceQuery();
  const searchParams = useSearchParams();
  const warehouse = searchParams.get("warehouse") || "";
  const writer = searchParams.get("writer") || "";
  const whatIf = searchParams.get("whatIf") || "";

  const params = new URLSearchParams();
  if (base.year) params.set("year", base.year);
  if (base.month) params.set("month", base.month);
  if (base.salesman) params.set("salesman", base.salesman);
  if (base.branch) params.set("branch", base.branch);
  if (base.productLine) params.set("productLine", base.productLine);
  if (base.priceGroup) params.set("priceGroup", base.priceGroup);
  if (warehouse) params.set("warehouse", warehouse);
  if (writer) params.set("writer", writer);
  if (whatIf) params.set("whatIf", whatIf);
  const monthNum = base.month ? parseInt(base.month, 10) : NaN;
  const yearMonth =
    base.year && Number.isInteger(monthNum) && monthNum >= 1 && monthNum <= 12
      ? base.year + "-" + (monthNum < 10 ? "0" + monthNum : String(monthNum))
      : "";

  return {
    ...base,
    warehouse: warehouse,
    writer: writer,
    yearMonth: yearMonth,
    suffix: querySuffix(params, base.tenantId),
    hrefSuffix: querySuffix(params, base.tenantId),
  };
}
