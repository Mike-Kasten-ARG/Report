import { parseYearMonth } from "./db";
import type { SalesmanScope } from "./auth/salesmanFilter";

function emptyToNull(value: string | null) {
  const text = (value || "").trim();
  return text && text !== "all" ? text : null;
}

export function parseOpenOrderQuery(request: Request, scope?: SalesmanScope | null) {
  const base = parseYearMonth(request, undefined, scope);
  const { searchParams } = new URL(request.url);
  const yearInUrl = Boolean(emptyToNull(searchParams.get("year")));
  return {
    startDate: yearInUrl ? base.startDate : null,
    endDate: yearInUrl ? base.endDate : null,
    salesman: base.salesman,
    branch: base.branch,
    year: yearInUrl ? base.year : null,
    month: yearInUrl ? base.month : null,
    warehouse: emptyToNull(searchParams.get("warehouse")),
    writer: emptyToNull(searchParams.get("writer")),
    customer: emptyToNull(searchParams.get("customer")),
    shpvia: emptyToNull(searchParams.get("shpvia") || searchParams.get("shipvia")),
    age: emptyToNull(searchParams.get("age")),
    status: emptyToNull(searchParams.get("status")),
    expireDays: emptyToNull(searchParams.get("expireDays")),
    state: emptyToNull(searchParams.get("state")),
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
