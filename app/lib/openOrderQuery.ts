import { parseYearMonth } from "./db";
import type { SalesmanScope } from "./auth/salesmanFilter";
import { splitTenantQualifiedFilter } from "./tenantQualifiedFilter";

function emptyToNull(value: string | null) {
  const text = (value || "").trim();
  return text && text !== "all" ? text : null;
}

export function parseOpenOrderQuery(request: Request, scope?: SalesmanScope | null) {
  const base = parseYearMonth(request, undefined, scope);
  const { searchParams } = new URL(request.url);
  const yearInUrl = Boolean(emptyToNull(searchParams.get("year")));
  const branchParts = splitTenantQualifiedFilter(base.branch);
  const warehouseParts = splitTenantQualifiedFilter(emptyToNull(searchParams.get("warehouse")));
  const writerParts = splitTenantQualifiedFilter(emptyToNull(searchParams.get("writer")));
  const customerParts = splitTenantQualifiedFilter(emptyToNull(searchParams.get("customer")));
  const shpviaParts = splitTenantQualifiedFilter(
    emptyToNull(searchParams.get("shpvia") || searchParams.get("shipvia"))
  );
  const product = base.product;
  const productTenant = base.productTenant || "";
  return {
    startDate: yearInUrl ? base.startDate : null,
    endDate: yearInUrl ? base.endDate : null,
    salesman: base.salesman,
    branch: branchParts.value,
    branchTenant: branchParts.tenant,
    year: yearInUrl ? base.year : null,
    month: yearInUrl ? base.month : null,
    warehouse: warehouseParts.value,
    warehouseTenant: warehouseParts.tenant,
    writer: writerParts.value,
    writerTenant: writerParts.tenant,
    customer: customerParts.value,
    customerTenant: customerParts.tenant,
    shpvia: shpviaParts.value,
    shpviaTenant: shpviaParts.tenant,
    product: product,
    productTenant: productTenant,
    age: emptyToNull(searchParams.get("age")),
    status: emptyToNull(searchParams.get("status")),
    expireDays: emptyToNull(searchParams.get("expireDays")),
    state: emptyToNull(searchParams.get("state")),
  };
}

/** Quote history keeps the year window. Open orders stay live when the year filter is Last 3 years. */
export function parseQuoteQuery(request: Request, scope?: SalesmanScope | null) {
  const open = parseOpenOrderQuery(request, scope);
  const base = parseYearMonth(request, undefined, scope);
  return {
    ...open,
    startDate: base.startDate,
    endDate: base.endDate,
    year: base.year,
    month: base.month,
  };
}

export function num(value: unknown) {
  return Number(value) || 0;
}

export function labels(rows: any[], key: string) {
  const out: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const label = String(rows[i][key] || "").trim();
    if (label) out.push(label);
  }
  return out;
}
