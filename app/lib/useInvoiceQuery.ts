"use client";

import { useSearchParams } from "next/navigation";

export function useInvoiceQuery() {
  const searchParams = useSearchParams();
  const year = searchParams.get("year") || "";
  const month = searchParams.get("month") || "";
  const salesman = searchParams.get("salesman") || "";
  const branch = searchParams.get("branch") || "";
  const params = new URLSearchParams();
  if (year) params.set("year", year);
  if (month) params.set("month", month);
  if (salesman) params.set("salesman", salesman);
  if (branch) params.set("branch", branch);
  const qs = params.toString();
  return { year, month, salesman, branch, suffix: qs ? `?${qs}` : "" };
}
