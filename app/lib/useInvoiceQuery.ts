"use client";

import { useSearchParams } from "next/navigation";

export function useInvoiceQuery() {
  const searchParams = useSearchParams();
  const year = searchParams.get("year") || "";
  const month = searchParams.get("month") || "";
  const params = new URLSearchParams();
  if (year) params.set("year", year);
  if (month) params.set("month", month);
  const qs = params.toString();
  return { year, month, suffix: qs ? `?${qs}` : "" };
}
