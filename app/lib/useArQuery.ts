"use client";

import { useSearchParams } from "next/navigation";
import { useInvoiceQuery } from "./useInvoiceQuery";

export function useArQuery() {
  const base = useInvoiceQuery();
  const searchParams = useSearchParams();
  const customer = searchParams.get("customer") || "";
  const age = searchParams.get("age") || "";
  const dueBucket = searchParams.get("dueBucket") || "";
  const terms = searchParams.get("terms") || "";

  const params = new URLSearchParams();
  if (base.year) params.set("year", base.year);
  if (base.month) params.set("month", base.month);
  if (base.salesman) params.set("salesman", base.salesman);
  if (base.branch) params.set("branch", base.branch);
  if (customer) params.set("customer", customer);
  if (age) params.set("age", age);
  if (dueBucket) params.set("dueBucket", dueBucket);
  if (terms) params.set("terms", terms);
  const qs = params.toString();

  return {
    ...base,
    customer,
    age,
    dueBucket,
    terms,
    suffix: qs ? "?" + qs : "",
  };
}
