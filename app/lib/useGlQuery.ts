"use client";

import { useSearchParams } from "next/navigation";
import { useInvoiceQuery } from "./useInvoiceQuery";

export function useGlQuery() {
  const base = useInvoiceQuery();
  const searchParams = useSearchParams();
  const report = searchParams.get("report") || "";
  const group = searchParams.get("group") || "";
  const item = searchParams.get("item") || "";

  const params = new URLSearchParams();
  if (base.year) params.set("year", base.year);
  if (base.month) params.set("month", base.month);
  if (report) params.set("report", report);
  if (group) params.set("group", group);
  if (item) params.set("item", item);
  const qs = params.toString();

  return {
    ...base,
    report,
    group,
    item,
    suffix: qs ? "?" + qs : "",
  };
}
