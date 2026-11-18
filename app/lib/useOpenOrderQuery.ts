"use client";

import { useSearchParams } from "next/navigation";
import { querySuffix } from "./auth/tenantFilter";
import { useInvoiceQuery } from "./useInvoiceQuery";

export function useOpenOrderQuery() {
  const base = useInvoiceQuery();
  const searchParams = useSearchParams();
  const warehouse = searchParams.get("warehouse") || "";
  const writer = searchParams.get("writer") || "";
  const customer = searchParams.get("customer") || "";
  const shpvia = searchParams.get("shpvia") || "";
  const age = searchParams.get("age") || "";
  const status = searchParams.get("status") || "";
  const expireDays = searchParams.get("expireDays") || "";
  const state = searchParams.get("state") || "";

  const params = new URLSearchParams();
  if (base.year) params.set("year", base.year);
  if (base.month) params.set("month", base.month);
  if (base.salesman) params.set("salesman", base.salesman);
  if (base.branch) params.set("branch", base.branch);
  if (base.product) params.set("product", base.product);
  if (warehouse) params.set("warehouse", warehouse);
  if (writer) params.set("writer", writer);
  if (customer) params.set("customer", customer);
  if (shpvia) params.set("shpvia", shpvia);
  if (age) params.set("age", age);
  if (status) params.set("status", status);
  if (expireDays) params.set("expireDays", expireDays);
  if (state) params.set("state", state);
  const whatIf = searchParams.get("whatIf") || "";
  if (whatIf) params.set("whatIf", whatIf);
  return {
    ...base,
    warehouse,
    writer,
    customer,
    shpvia,
    age,
    status,
    expireDays,
    state,
    suffix: querySuffix(params, base.tenantId),
    hrefSuffix: querySuffix(params, base.tenantId),
  };
}
