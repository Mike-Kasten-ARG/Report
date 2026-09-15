"use client";

import { useSearchParams } from "next/navigation";
import { useInvoiceQuery } from "./useInvoiceQuery";

export function useMarginQuery() {
  const base = useInvoiceQuery();
  const searchParams = useSearchParams();
  const customer = searchParams.get("customer") || searchParams.get("cust") || "";
  const product = searchParams.get("product") || "";
  const q = searchParams.get("q") || "";

  const params = new URLSearchParams();
  if (base.year) params.set("year", base.year);
  if (base.month) params.set("month", base.month);
  if (base.salesman) params.set("salesman", base.salesman);
  if (base.branch) params.set("branch", base.branch);
  if (customer) params.set("customer", customer);
  if (product) params.set("product", product);
  if (q) params.set("q", q);
  const qs = params.toString();

  return {
    year: base.year,
    month: base.month,
    salesman: base.salesman,
    branch: base.branch,
    customer,
    product,
    q,
    suffix: qs ? "?" + qs : "",
  };
}
