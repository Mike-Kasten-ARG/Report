"use client";

import { useSearchParams } from "next/navigation";
import { querySuffix } from "./auth/tenantFilter";
import { useInvoiceQuery } from "./useInvoiceQuery";

export function useReturnsQuery() {
  const base = useInvoiceQuery();
  const searchParams = useSearchParams();
  const customer = searchParams.get("customer") || searchParams.get("cust") || "";
  const product = searchParams.get("product") || "";
  const q = searchParams.get("q") || "";
  const sort = searchParams.get("sort") || "";
  const page = searchParams.get("page") || "";

  const params = new URLSearchParams();
  if (base.year) params.set("year", base.year);
  if (base.month) params.set("month", base.month);
  if (base.salesman) params.set("salesman", base.salesman);
  if (base.branch) params.set("branch", base.branch);
  if (base.productLine) params.set("productLine", base.productLine);
  if (base.priceGroup) params.set("priceGroup", base.priceGroup);
  if (customer) params.set("customer", customer);
  if (product) params.set("product", product);
  if (q) params.set("q", q);
  if (sort) params.set("sort", sort);
  if (page) params.set("page", page);
  const whatIf = searchParams.get("whatIf") || "";
  if (whatIf) params.set("whatIf", whatIf);
  return {
    year: base.year,
    month: base.month,
    salesman: base.salesman,
    branch: base.branch,
    customer,
    product,
    q,
    sort,
    page,
    tenantId: base.tenantId,
    suffix: querySuffix(params, base.tenantId),
    hrefSuffix: querySuffix(params, base.tenantId),
  };
}
