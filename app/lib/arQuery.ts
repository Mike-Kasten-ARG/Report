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

function catalogTenantRank(tag: string) {
  if (tag === "cpg") return 0;
  if (tag === "bf") return 1;
  return 2;
}

/** One dropdown value per cust_num. Names stay on in-scope tenants only. */
export function collapseArOpenCatalog(
  rows: Array<{ label?: unknown; name?: unknown; tenant_tag?: unknown }> | null | undefined
): { customers: string[]; names: Record<string, string> } {
  const list = Array.isArray(rows) ? rows : [];
  const byLabel: Record<string, Array<{ tag: string; name: string }>> = {};
  const order: string[] = [];
  for (let i = 0; i < list.length; i++) {
    const label = String(list[i].label || "").trim();
    if (!label) continue;
    if (!byLabel[label]) {
      byLabel[label] = [];
      order.push(label);
    }
    byLabel[label].push({
      tag: String(list[i].tenant_tag || "").trim().toLowerCase(),
      name: String(list[i].name || "").trim(),
    });
  }
  const names: Record<string, string> = {};
  for (let i = 0; i < order.length; i++) {
    const label = order[i];
    const parts = byLabel[label];
    const byTag: Record<string, string> = {};
    const tags: string[] = [];
    for (let p = 0; p < parts.length; p++) {
      const tag = parts[p].tag;
      if (byTag[tag] == null) {
        byTag[tag] = parts[p].name;
        tags.push(tag);
      }
    }
    const scoped: string[] = [];
    for (let t = 0; t < tags.length; t++) {
      if (tags[t]) scoped.push(tags[t]);
    }
    if (scoped.length <= 1) {
      const name = (scoped[0] ? byTag[scoped[0]] : byTag[tags[0]] || "").trim();
      names[label] = name || label;
      continue;
    }
    scoped.sort(function (a, b) {
      const ra = catalogTenantRank(a);
      const rb = catalogTenantRank(b);
      if (ra !== rb) return ra - rb;
      return a < b ? -1 : a > b ? 1 : 0;
    });
    const bits: string[] = [];
    for (let t = 0; t < scoped.length; t++) {
      const nm = String(byTag[scoped[t]] || "").trim();
      if (nm && nm !== label) bits.push(scoped[t].toUpperCase() + " · " + nm);
    }
    names[label] = bits.join(" / ");
  }
  return { customers: order, names: names };
}

export const AR_AGE_OPTIONS = ["0-30", "31-60", "61-90", "91-150", "150+"];
export const AP_AGE_OPTIONS = ["0-30", "31-60", "60+", "61-90", "91-150", "150+"];
export const AR_DUE_OPTIONS = ["Current", "1-30", "31-60", "61-90", "91-150", "150+"];
