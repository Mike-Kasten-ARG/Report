/**
 * Shared Collections aging contract for Coder 1 (homepage) and Coder 2 (letters).
 *
 * Days past due = America/New_York today - due_date on open AR (nte_accounting_open_ar).
 * Do not use CURRENT_DATE / UTC midnight — after 7 PM ET that is already tomorrow.
 * Current is not yet due (days < 1), including due today and unknown due dates.
 * Unknown due dates stay Current; do not age them off invoice date.
 * Overdue buckets are strictly past due and half-open except the last:
 * 1-30 is [1, 30), 30-60 is [30, 60), …, 120+ is [120, ∞).
 * Overdue is invoiceIsOverdue (days > 0 with a known due date).
 */

import { nyCalendarIso, NY_TODAY_SQL, nyTodaySql } from "../years";
import type { CollectionLetterAssignment } from "./letters";

export { nyCalendarIso };
export { NY_TODAY_SQL, nyTodaySql };

export const COLLECTIONS_AGING_API = "/api/collections/aging";
export const COLLECTIONS_LETTERS_PATH = "/collections/letters";
export const COLLECTIONS_AGING_TZ = "America/New_York";

/** America/New_York calendar day. Not UTC. Canonical JS "today" / as-of. */
export function nyToday(now?: Date): string {
  return nyCalendarIso(now);
}

/** Letter as-of / filename day. Explicit YYYY-MM-DD wins; otherwise NY today. */
export function letterAsOfIso(asOf?: string | null, now?: Date): string {
  const raw = String(asOf || "").trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  return nyToday(now);
}

/** Deprecated alias of NY_TODAY_SQL. Neon tagged SQL cannot bind this — inline it. */
export const COLLECTIONS_AGING_TODAY_SQL = NY_TODAY_SQL;

/** Deprecated alias of nyTodaySql. */
export function collectionsAgingTodaySql(nowExpr = "now()"): string {
  return nyTodaySql(nowExpr);
}

export function collectionsAgingDaysSql(dueExpr: string, nowExpr = "now()"): string {
  return "(" + collectionsAgingTodaySql(nowExpr) + " - " + dueExpr + ")";
}

/** Signed days past due. Unknown / NULL due_date stays NULL (Current) — never fall back to inv_date. */
export function collectionsAgingDaysPastDueSql(dueExpr: string, nowExpr = "now()"): string {
  return "CASE WHEN " + dueExpr + " IS NULL THEN NULL ELSE " + collectionsAgingDaysSql(dueExpr, nowExpr) + " END";
}

export function collectionsAgingDueIso(dueDate: string | Date | null | undefined): string | null {
  if (dueDate == null || dueDate === "") return null;
  if (dueDate instanceof Date) {
    if (Number.isNaN(dueDate.getTime())) return null;
    return nyCalendarIso(dueDate);
  }
  const text = String(dueDate).trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

/** Same calendar subtraction as COLLECTIONS_AGING_TODAY_SQL - due_date. */
export function daysPastDueOnNyCalendar(dueDate: string | Date | null | undefined, now?: Date): number | null {
  const due = collectionsAgingDueIso(dueDate);
  if (!due) return null;
  const todayMs = Date.parse(nyCalendarIso(now) + "T00:00:00Z");
  const dueMs = Date.parse(due + "T00:00:00Z");
  if (!Number.isFinite(todayMs) || !Number.isFinite(dueMs)) return null;
  return Math.round((todayMs - dueMs) / 86400000);
}

export function bucketIdFromDueDate(dueDate: string | Date | null | undefined, now?: Date): CollectionsAgingBucketId {
  const due = collectionsAgingDueIso(dueDate);
  return bucketIdFromDaysPastDue(daysPastDueOnNyCalendar(due, now), !due);
}

export const COLLECTIONS_AGING_NOTE =
  "Aging is days past due on open AR invoices (balance > 0), tenant-scoped by session. Letter assignment and email are not in this layer.";

export type CollectionsAgingBucketId = "current" | "1-30" | "30-60" | "60-90" | "90-120" | "120+";

export type CollectionsAgingBucketDef = {
  id: CollectionsAgingBucketId;
  label: string;
  /** Inclusive lower bound in days past due; null = unbounded below (Current). */
  minDays: number | null;
  /** Exclusive upper bound; null means unbounded (120+). */
  maxDaysExclusive: number | null;
  description: string;
};

export const COLLECTIONS_AGING_BUCKETS: CollectionsAgingBucketDef[] = [
  {
    id: "current",
    label: "Current",
    minDays: null,
    maxDaysExclusive: 1,
    description: "days past due < 1 (not yet due, due today, and invoices with no due date)",
  },
  {
    id: "1-30",
    label: "1-30",
    minDays: 1,
    maxDaysExclusive: 30,
    description: "1 ≤ days past due < 30",
  },
  {
    id: "30-60",
    label: "30-60",
    minDays: 30,
    maxDaysExclusive: 60,
    description: "30 ≤ days past due < 60",
  },
  {
    id: "60-90",
    label: "60-90",
    minDays: 60,
    maxDaysExclusive: 90,
    description: "60 ≤ days past due < 90",
  },
  {
    id: "90-120",
    label: "90-120",
    minDays: 90,
    maxDaysExclusive: 120,
    description: "90 ≤ days past due < 120",
  },
  {
    id: "120+",
    label: "120+",
    minDays: 120,
    maxDaysExclusive: null,
    description: "days past due ≥ 120",
  },
];

export type CollectionsAgingInvoice = {
  invoiceNum: string;
  invoiceDate: string | null;
  dueDate: string | null;
  dueDateUnknown: boolean;
  daysPastDue: number;
  overdue: boolean;
  bucketId: CollectionsAgingBucketId;
  customerKey: string;
  customerName: string;
  /** Present in combined mode. Identity is (tenantTag, customerKey). */
  tenantTag?: string;
  tenantId?: string;
  tenantLabel?: string;
  balance: number;
  totalAmount: number;
  terms: string;
  branch: string;
  salesman: string;
  custPo: string;
  /** Always null until Coder 3 wires collection_letter_assignments. */
  letterAssignment: CollectionLetterAssignment | null;
};

export type CollectionsAgingCustomer = {
  customerKey: string;
  customerName: string;
  tenantTag?: string;
  tenantId?: string;
  tenantLabel?: string;
  /** Balance of invoices in the selected bucket (or all buckets on the summary grain). */
  balance: number;
  /** Customer open AR across every bucket. */
  openBalance: number;
  invoiceCount: number;
  overdueInvoiceCount: number;
  maxDaysPastDue: number;
  oldestDueDate: string | null;
  salesman: string;
  branch: string;
  invoices: CollectionsAgingInvoice[];
};

export type CollectionsAgingBucketSummary = CollectionsAgingBucketDef & {
  balance: number;
  invoiceCount: number;
  customerCount: number;
  overdueBalance: number;
  apiHref: string;
  lettersPath: string;
};

export type CollectionsAgingTotals = {
  balance: number;
  invoiceCount: number;
  customerCount: number;
  overdueBalance: number;
  overdueInvoiceCount: number;
  unknownDueDateBalance: number;
  unknownDueDateInvoices: number;
};

export type CollectionsAgingFilters = {
  q?: string;
  customer?: string;
};

function money(n: unknown) {
  const value = Number(n);
  return Number.isFinite(value) ? value : 0;
}

function intCount(n: unknown) {
  const value = Number(n);
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

function text(value: unknown, fallback: string) {
  const out = String(value || "").trim();
  return out || fallback;
}

/** One GROUP BY bucket row from nte_accounting_open_ar (homepage / GET /api/collections/aging). */
export type CollectionsAgingBucketSqlRow = {
  bucketId?: unknown;
  balance?: unknown;
  invoiceCount?: unknown;
  customerCount?: unknown;
  overdueBalance?: unknown;
  overdueInvoiceCount?: unknown;
  unknownDueDateBalance?: unknown;
  unknownDueDateInvoices?: unknown;
  totalCustomerCount?: unknown;
};

export function agingBucketDef(id: CollectionsAgingBucketId): CollectionsAgingBucketDef {
  for (let i = 0; i < COLLECTIONS_AGING_BUCKETS.length; i++) {
    if (COLLECTIONS_AGING_BUCKETS[i].id === id) return COLLECTIONS_AGING_BUCKETS[i];
  }
  return COLLECTIONS_AGING_BUCKETS[0];
}

/** SQL filter bounds for a bucket. Unknown due dates only belong in Current. */
export function agingBucketSqlBounds(id: CollectionsAgingBucketId): {
  minDays: number | null;
  maxDaysExclusive: number | null;
  includeUnknownDue: boolean;
} {
  const def = agingBucketDef(id);
  return {
    minDays: def.minDays,
    maxDaysExclusive: def.maxDaysExclusive,
    includeUnknownDue: id === "current",
  };
}

/** Lite is opt-in display enrichment only. It must never change eligible totals. */
export function agingLiteFromSearch(searchParams: URLSearchParams): boolean {
  const raw = String(searchParams.get("lite") || searchParams.get("core") || "").trim().toLowerCase();
  if (raw === "0" || raw === "false" || raw === "no") return false;
  if (raw === "1" || raw === "true" || raw === "yes") return true;
  const full = String(searchParams.get("full") || "").trim().toLowerCase();
  if (full === "1" || full === "true" || full === "yes") return false;
  return false;
}

export function parseAgingBucketParam(raw: string | null | undefined): CollectionsAgingBucketId | null {
  const value = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/%2b/gi, "+")
    .replace(/\s+/g, "");
  if (value === "current" || value === "notyetdue" || value === "not-yet-due" || value === "not_yet_due") return "current";
  if (value === "1-30" || value === "1_30" || value === "0-30" || value === "0_30") return "1-30";
  if (value === "30-60" || value === "30_60") return "30-60";
  if (value === "60-90" || value === "60_90") return "60-90";
  if (value === "90-120" || value === "90_120") return "90-120";
  if (value === "120+" || value === "120plus" || value === "120-plus" || value === "120_plus") return "120+";
  return null;
}

/**
 * Map a signed days-past-due value (America/New_York today - due_date) onto a Collections bucket.
 * null / unknown due date and not-yet-due (including due today) → current.
 */
export function bucketIdFromDaysPastDue(daysPastDueRaw: number | null | undefined, unknownDue?: boolean): CollectionsAgingBucketId {
  if (unknownDue || daysPastDueRaw == null || !Number.isFinite(Number(daysPastDueRaw))) return "current";
  const days = Math.floor(Number(daysPastDueRaw));
  if (days < 1) return "current";
  if (days < 30) return "1-30";
  if (days < 60) return "30-60";
  if (days < 90) return "60-90";
  if (days < 120) return "90-120";
  return "120+";
}

export function displayDaysPastDue(daysPastDueRaw: number | null | undefined): number {
  if (daysPastDueRaw == null || !Number.isFinite(Number(daysPastDueRaw))) return 0;
  return Math.max(0, Math.floor(Number(daysPastDueRaw)));
}

export function invoiceIsOverdue(daysPastDueRaw: number | null | undefined, unknownDue?: boolean): boolean {
  if (unknownDue || daysPastDueRaw == null || !Number.isFinite(Number(daysPastDueRaw))) return false;
  return Number(daysPastDueRaw) > 0;
}

export function agingApiHref(id: CollectionsAgingBucketId): string {
  return COLLECTIONS_AGING_API + "/" + encodeURIComponent(id);
}

export function agingLettersPath(id: CollectionsAgingBucketId): string {
  return COLLECTIONS_LETTERS_PATH + "?bucket=" + encodeURIComponent(id);
}

export function emptyAgingTotals(): CollectionsAgingTotals {
  return {
    balance: 0,
    invoiceCount: 0,
    customerCount: 0,
    overdueBalance: 0,
    overdueInvoiceCount: 0,
    unknownDueDateBalance: 0,
    unknownDueDateInvoices: 0,
  };
}

export function emptyBucketSummaries(): CollectionsAgingBucketSummary[] {
  const out: CollectionsAgingBucketSummary[] = [];
  for (let i = 0; i < COLLECTIONS_AGING_BUCKETS.length; i++) {
    const def = COLLECTIONS_AGING_BUCKETS[i];
    out.push({
      ...def,
      balance: 0,
      invoiceCount: 0,
      customerCount: 0,
      overdueBalance: 0,
      apiHref: agingApiHref(def.id),
      lettersPath: agingLettersPath(def.id),
    });
  }
  return out;
}

export function normalizeAgingInvoice(partial: Partial<CollectionsAgingInvoice> & { daysPastDueRaw?: number | null }): CollectionsAgingInvoice {
  const unknown = partial.dueDateUnknown != null ? partial.dueDateUnknown === true : !partial.dueDate;
  const raw = partial.daysPastDueRaw != null ? partial.daysPastDueRaw : partial.daysPastDue;
  const days = displayDaysPastDue(raw);
  const bucketId = partial.bucketId || bucketIdFromDaysPastDue(raw == null ? null : Number(raw), unknown);
  const customerKey = text(partial.customerKey, "Unknown");
  return {
    invoiceNum: text(partial.invoiceNum, ""),
    invoiceDate: partial.invoiceDate || null,
    dueDate: partial.dueDate || null,
    dueDateUnknown: unknown,
    daysPastDue: days,
    overdue: invoiceIsOverdue(raw == null ? null : Number(raw), unknown),
    bucketId: bucketId,
    customerKey: customerKey,
    customerName: text(partial.customerName, customerKey),
    balance: money(partial.balance),
    totalAmount: money(partial.totalAmount),
    terms: text(partial.terms, "Unknown"),
    branch: text(partial.branch, "Unknown"),
    salesman: text(partial.salesman, "Unknown"),
    custPo: text(partial.custPo, ""),
    letterAssignment: partial.letterAssignment || null,
    tenantTag: partial.tenantTag ? String(partial.tenantTag).trim() : undefined,
    tenantId: partial.tenantId ? String(partial.tenantId).trim() : undefined,
    tenantLabel: partial.tenantLabel ? String(partial.tenantLabel).trim() : undefined,
  };
}

/** Grouping key: (tenant, cust#) when a tenant tag is present; cust# alone otherwise. */
export function agingCustomerIdentityKey(invoice: { customerKey?: string; tenantTag?: string }): string {
  const cust = text(invoice.customerKey, "Unknown");
  const tag = String(invoice.tenantTag || "").trim();
  return tag ? tag + "|" + cust : cust;
}

function invoiceMatchesFilters(invoice: CollectionsAgingInvoice, filters: CollectionsAgingFilters): boolean {
  const customer = String(filters.customer || "").trim().toLowerCase();
  if (customer && customer !== "all") {
    const key = invoice.customerKey.toLowerCase();
    const name = invoice.customerName.toLowerCase();
    if (key !== customer && name !== customer) return false;
  }
  const q = String(filters.q || "").trim().toLowerCase();
  if (!q) return true;
  const hay = (
    invoice.customerName +
    " " +
    invoice.customerKey +
    " " +
    invoice.invoiceNum +
    " " +
    invoice.salesman +
    " " +
    invoice.branch
  ).toLowerCase();
  return hay.indexOf(q) >= 0;
}

function compareInvoices(a: CollectionsAgingInvoice, b: CollectionsAgingInvoice) {
  if (b.daysPastDue !== a.daysPastDue) return b.daysPastDue - a.daysPastDue;
  const dueA = a.dueDate || "";
  const dueB = b.dueDate || "";
  if (dueA !== dueB) return dueA < dueB ? -1 : 1;
  return a.invoiceNum < b.invoiceNum ? -1 : a.invoiceNum > b.invoiceNum ? 1 : 0;
}

function compareCustomers(a: CollectionsAgingCustomer, b: CollectionsAgingCustomer) {
  if (b.maxDaysPastDue !== a.maxDaysPastDue) return b.maxDaysPastDue - a.maxDaysPastDue;
  if (b.balance !== a.balance) return b.balance - a.balance;
  return a.customerName < b.customerName ? -1 : a.customerName > b.customerName ? 1 : 0;
}

export function customerOpenBalances(invoices: CollectionsAgingInvoice[]): Record<string, number> {
  const sums: Record<string, number> = {};
  for (let i = 0; i < invoices.length; i++) {
    const invoice = invoices[i];
    const key = agingCustomerIdentityKey(invoice);
    sums[key] = money(sums[key]) + invoice.balance;
  }
  return sums;
}

export function groupAgingCustomers(
  invoices: CollectionsAgingInvoice[],
  openBalances?: Record<string, number>
): CollectionsAgingCustomer[] {
  const byKey: Record<string, CollectionsAgingCustomer> = {};
  const order: string[] = [];
  for (let i = 0; i < invoices.length; i++) {
    const invoice = invoices[i];
    if (invoice.balance <= 0) continue;
    const key = agingCustomerIdentityKey(invoice);
    let customer = byKey[key];
    if (!customer) {
      customer = {
        customerKey: invoice.customerKey,
        customerName: invoice.customerName,
        tenantTag: invoice.tenantTag,
        tenantId: invoice.tenantId,
        tenantLabel: invoice.tenantLabel,
        balance: 0,
        openBalance: openBalances && openBalances[key] != null ? money(openBalances[key]) : 0,
        invoiceCount: 0,
        overdueInvoiceCount: 0,
        maxDaysPastDue: 0,
        oldestDueDate: null,
        salesman: invoice.salesman,
        branch: invoice.branch,
        invoices: [],
      };
      byKey[key] = customer;
      order.push(key);
    }
    customer.balance += invoice.balance;
    customer.invoiceCount += 1;
    if (invoice.overdue) customer.overdueInvoiceCount += 1;
    if (invoice.daysPastDue > customer.maxDaysPastDue) customer.maxDaysPastDue = invoice.daysPastDue;
    if (invoice.dueDate && (!customer.oldestDueDate || invoice.dueDate < customer.oldestDueDate)) {
      customer.oldestDueDate = invoice.dueDate;
    }
    customer.invoices.push(invoice);
  }
  const out: CollectionsAgingCustomer[] = [];
  for (let i = 0; i < order.length; i++) {
    const customer = byKey[order[i]];
    if (!openBalances) customer.openBalance = customer.balance;
    customer.invoices.sort(compareInvoices);
    out.push(customer);
  }
  out.sort(compareCustomers);
  return out;
}

export function summarizeAgingInvoices(invoices: CollectionsAgingInvoice[]): {
  buckets: CollectionsAgingBucketSummary[];
  totals: CollectionsAgingTotals;
} {
  const buckets = emptyBucketSummaries();
  const index: Record<string, CollectionsAgingBucketSummary> = {};
  for (let i = 0; i < buckets.length; i++) index[buckets[i].id] = buckets[i];
  const totals = emptyAgingTotals();
  const customers = new Set<string>();
  const bucketCustomers: Record<string, Set<string>> = {};
  for (let i = 0; i < buckets.length; i++) bucketCustomers[buckets[i].id] = new Set();

  for (let i = 0; i < invoices.length; i++) {
    const invoice = invoices[i];
    if (invoice.balance <= 0) continue;
    const bucket = index[invoice.bucketId];
    if (!bucket) continue;
    bucket.balance += invoice.balance;
    bucket.invoiceCount += 1;
    if (invoice.overdue) bucket.overdueBalance += invoice.balance;
    bucketCustomers[invoice.bucketId].add(agingCustomerIdentityKey(invoice));
    totals.balance += invoice.balance;
    totals.invoiceCount += 1;
    customers.add(agingCustomerIdentityKey(invoice));
    if (invoice.overdue) {
      totals.overdueBalance += invoice.balance;
      totals.overdueInvoiceCount += 1;
    }
    if (invoice.dueDateUnknown) {
      totals.unknownDueDateBalance += invoice.balance;
      totals.unknownDueDateInvoices += 1;
    }
  }

  for (let i = 0; i < buckets.length; i++) {
    buckets[i].customerCount = bucketCustomers[buckets[i].id].size;
  }
  totals.customerCount = customers.size;
  return { buckets: buckets, totals: totals };
}

export function invoicesInBucket(invoices: CollectionsAgingInvoice[], bucketId: CollectionsAgingBucketId): CollectionsAgingInvoice[] {
  const out: CollectionsAgingInvoice[] = [];
  for (let i = 0; i < invoices.length; i++) {
    if (invoices[i].bucketId === bucketId) out.push(invoices[i]);
  }
  return out;
}

export function filterAgingInvoices(invoices: CollectionsAgingInvoice[], filters: CollectionsAgingFilters): CollectionsAgingInvoice[] {
  const out: CollectionsAgingInvoice[] = [];
  for (let i = 0; i < invoices.length; i++) {
    if (invoiceMatchesFilters(invoices[i], filters)) out.push(invoices[i]);
  }
  return out;
}

export function buildAgingSummary(invoices: CollectionsAgingInvoice[], filters?: CollectionsAgingFilters) {
  const filtered = filterAgingInvoices(invoices, filters || {});
  const rolled = summarizeAgingInvoices(filtered);
  return {
    basis: "days_past_due" as const,
    buckets: rolled.buckets,
    totals: rolled.totals,
    definitions: COLLECTIONS_AGING_BUCKETS,
    note: COLLECTIONS_AGING_NOTE,
  };
}

/**
 * Homepage / GET /api/collections/aging card grain.
 * Prefer this over hydrating the full AR book — that path 20k-joins invoice_h
 * and used to fail the homepage with a coming-soon stub.
 */
export function agingSummaryFromBucketRows(
  rows: CollectionsAgingBucketSqlRow[],
  extras?: { totalCustomerCount?: number }
) {
  const buckets = emptyBucketSummaries();
  const index: Record<string, CollectionsAgingBucketSummary> = {};
  for (let i = 0; i < buckets.length; i++) index[buckets[i].id] = buckets[i];
  const totals = emptyAgingTotals();
  let totalCustomers =
    extras && extras.totalCustomerCount != null ? intCount(extras.totalCustomerCount) : null;

  const list = Array.isArray(rows) ? rows : [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    const id = parseAgingBucketParam(String(row.bucketId || ""));
    if (!id || !index[id]) continue;
    const bucket = index[id];
    bucket.balance = money(row.balance);
    bucket.invoiceCount = intCount(row.invoiceCount);
    bucket.customerCount = intCount(row.customerCount);
    bucket.overdueBalance = money(row.overdueBalance);
    totals.balance += bucket.balance;
    totals.invoiceCount += bucket.invoiceCount;
    totals.overdueBalance += bucket.overdueBalance;
    totals.overdueInvoiceCount += intCount(row.overdueInvoiceCount);
    totals.unknownDueDateBalance += money(row.unknownDueDateBalance);
    totals.unknownDueDateInvoices += intCount(row.unknownDueDateInvoices);
    if (totalCustomers == null && row.totalCustomerCount != null) {
      totalCustomers = intCount(row.totalCustomerCount);
    }
  }
  totals.customerCount = totalCustomers != null ? totalCustomers : 0;
  return {
    basis: "days_past_due" as const,
    buckets: buckets,
    totals: totals,
    definitions: COLLECTIONS_AGING_BUCKETS,
    note: COLLECTIONS_AGING_NOTE,
  };
}

export function buildAgingBucketDetail(
  invoices: CollectionsAgingInvoice[],
  bucketId: CollectionsAgingBucketId,
  filters?: CollectionsAgingFilters
) {
  const filtered = filterAgingInvoices(invoices, filters || {});
  const openBalances = customerOpenBalances(filtered);
  const inBucket = invoicesInBucket(filtered, bucketId);
  const customers = groupAgingCustomers(inBucket, openBalances);
  const rolled = summarizeAgingInvoices(inBucket);
  const bucket = rolled.buckets.filter(function (row) {
    return row.id === bucketId;
  })[0] || emptyBucketSummaries().filter(function (row) {
    return row.id === bucketId;
  })[0];
  return {
    basis: "days_past_due" as const,
    bucket: bucket,
    customers: customers,
    totals: rolled.totals,
    note: COLLECTIONS_AGING_NOTE,
  };
}

export function agingInvoiceFromSql(raw: Record<string, unknown>): CollectionsAgingInvoice {
  const dueDate = dateText(raw.due_date);
  const unknown = !dueDate;
  const rawDays = raw.days_past_due_raw == null || raw.days_past_due_raw === "" ? null : Number(raw.days_past_due_raw);
  return normalizeAgingInvoice({
    invoiceNum: text(raw.invoice_num, ""),
    invoiceDate: dateText(raw.inv_date),
    dueDate: dueDate,
    dueDateUnknown: unknown,
    daysPastDueRaw: unknown ? null : rawDays,
    customerKey: text(raw.customer_key, "Unknown"),
    customerName: text(raw.customer_name, ""),
    balance: money(raw.balance),
    totalAmount: money(raw.total_amount),
    terms: text(raw.terms, "Unknown"),
    branch: text(raw.branch, "Unknown"),
    salesman: text(raw.salesman, "Unknown"),
    custPo: text(raw.cust_po, ""),
    letterAssignment: null,
    tenantTag: raw.tenant_tag != null ? text(raw.tenant_tag, "") || undefined : undefined,
    tenantId: raw.tenant_id != null ? text(raw.tenant_id, "") || undefined : undefined,
    tenantLabel: raw.tenant_label != null ? text(raw.tenant_label, "") || undefined : undefined,
  });
}

function dateText(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  const textValue = String(value).trim();
  if (!textValue) return null;
  return textValue.slice(0, 10);
}
