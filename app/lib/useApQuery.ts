"use client";

import { useSearchParams } from "next/navigation";
import { querySuffix } from "./auth/tenantFilter";
import { useInvoiceQuery } from "./useInvoiceQuery";

export function useApQuery() {
  const base = useInvoiceQuery();
  const searchParams = useSearchParams();
  const vendor = searchParams.get("vendor") || "";
  const age = searchParams.get("age") || "";
  const dueBucket = searchParams.get("dueBucket") || "";
  const terms = searchParams.get("terms") || "";
  const payStatus = searchParams.get("payStatus") || searchParams.get("status") || "";

  const params = new URLSearchParams();
  if (base.year) params.set("year", base.year);
  if (base.month) params.set("month", base.month);
  if (base.branch) params.set("branch", base.branch);
  if (vendor) params.set("vendor", vendor);
  if (age) params.set("age", age);
  if (dueBucket) params.set("dueBucket", dueBucket);
  if (terms) params.set("terms", terms);
  if (payStatus) params.set("payStatus", payStatus);
  return {
    ...base,
    vendor,
    age,
    dueBucket,
    terms,
    payStatus,
    suffix: querySuffix(params, base.tenantId),
    hrefSuffix: querySuffix(params, base.tenantId),
  };
}
