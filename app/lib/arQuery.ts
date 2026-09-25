import { parseYearMonth } from "./db";
import type { SalesmanScope } from "./auth/salesmanFilter";

function emptyToNull(value: string | null) {
  const text = (value || "").trim();
  return text && text !== "all" ? text : null;
}

export function parseArQuery(request: Request, kind: "open" | "paid", scope?: SalesmanScope | null) {
  const base = parseYearMonth(request, undefined, scope);
  const { searchParams } = new URL(request.url);
  const yearInUrl = Boolean(emptyToNull(searchParams.get("year")));
  const openDates = yearInUrl;
  return {
    startDate: kind === "open" ? (openDates ? base.startDate : null) : base.startDate,
    endDate: kind === "open" ? (openDates ? base.endDate : null) : base.endDate,
    salesman: base.salesman,
    branch: base.branch,
    year: kind === "open" ? (openDates ? base.year : null) : base.year,
    month: kind === "open" ? (openDates ? base.month : null) : base.month,
    customer: emptyToNull(searchParams.get("customer")),
    vendor: emptyToNull(searchParams.get("vendor")),
    age: emptyToNull(searchParams.get("age")),
    dueBucket: emptyToNull(searchParams.get("dueBucket")),
    terms: emptyToNull(searchParams.get("terms")),
    payStatus: emptyToNull(searchParams.get("payStatus") || searchParams.get("status")),
    overdue: emptyToNull(searchParams.get("overdue")),
    discounted: emptyToNull(searchParams.get("discounted")),
    paidOnTime: emptyToNull(searchParams.get("paidOnTime")),
    gl: emptyToNull(searchParams.get("gl")),
    period: emptyToNull(searchParams.get("period")),
    invoice: emptyToNull(searchParams.get("invoice")),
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

export const AR_AGE_OPTIONS = ["0-30", "31-60", "61-90", "91-150", "150+"];
export const AP_AGE_OPTIONS = ["0-30", "31-60", "60+", "61-90", "91-150", "150+"];
export const AR_DUE_OPTIONS = ["Current", "1-30", "31-60", "61-90", "91-150", "150+"];
