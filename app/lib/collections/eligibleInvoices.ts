/**
 * Shared Ask Mike Collections eligible-invoice population.
 *
 * Coder 2 (Task List) contract — import from this file only:
 *   import { loadEligibleInvoicePopulation } from "../lib/collections/eligibleInvoices"
 *   const book = await loadEligibleInvoicePopulation({ companyTag })
 *
 * Eligible = tenant-scoped nte_accounting_open_ar rows with balance > 0.
 * Aging Dashboard, Letters, and Task List must use this same set.
 * Display paging may slice rows for paint, but totals always come from the full set.
 */

import {
  COLLECTIONS_AGING_NOTE,
  buildAgingSummary,
  filterAgingInvoices,
  parseAgingBucketParam,
  summarizeAgingInvoices,
  type CollectionsAgingBucketId,
  type CollectionsAgingFilters,
  type CollectionsAgingInvoice,
  type CollectionsAgingTotals,
} from "./aging";
import { groupInvoicesByCustomer, type LetterCustomer, type LetterInvoice } from "./invoiceShape";
import {
  isCollectionsWork,
  tasksFromArAging,
  type ArAgingCustomerRow,
  type CollectionTask,
} from "./tasks";

export const COLLECTIONS_ELIGIBLE_INVOICE_NOTE =
  "Eligible invoices are tenant-scoped open AR rows with balance > 0. Aging Dashboard, Letters, and Task List share this population.";

export const ELIGIBLE_INVOICE_SOURCE = "eligible-open-ar";

export type EligibleInvoicePopulation = {
  invoices: CollectionsAgingInvoice[];
  totals: CollectionsAgingTotals;
  asOf: string | null;
  source: typeof ELIGIBLE_INVOICE_SOURCE;
  note: string;
};

/** Return of loadEligibleInvoicePopulation — full book, never row-capped. */
export type EligibleInvoiceLoadResult = EligibleInvoicePopulation & {
  truncated: false;
  error?: string;
};

export { loadEligibleOpenArInvoices as loadEligibleInvoicePopulation } from "./loadEligibleInvoices";

export type EligibleDisplayPage = {
  invoices: CollectionsAgingInvoice[];
  totals: CollectionsAgingTotals;
  displayCount: number;
  displayTruncated: boolean;
};

export type EligibleTaskExclusion = {
  reason: "current-not-overdue";
  label: string;
  customerCount: number;
  invoiceCount: number;
  balance: number;
};

export function eligibleInvoice(invoice: CollectionsAgingInvoice | null | undefined): boolean {
  return !!(invoice && invoice.balance > 0);
}

export function eligibleInvoicesOnly(invoices: CollectionsAgingInvoice[]): CollectionsAgingInvoice[] {
  const out: CollectionsAgingInvoice[] = [];
  const list = Array.isArray(invoices) ? invoices : [];
  for (let i = 0; i < list.length; i++) {
    if (eligibleInvoice(list[i])) out.push(list[i]);
  }
  return out;
}

export function eligiblePopulationFromInvoices(
  invoices: CollectionsAgingInvoice[],
  extras?: { asOf?: string | null; filters?: CollectionsAgingFilters }
): EligibleInvoicePopulation {
  const eligible = eligibleInvoicesOnly(invoices);
  const filtered = filterAgingInvoices(eligible, extras && extras.filters ? extras.filters : {});
  const rolled = summarizeAgingInvoices(filtered);
  return {
    invoices: filtered,
    totals: rolled.totals,
    asOf: extras && extras.asOf ? extras.asOf : null,
    source: ELIGIBLE_INVOICE_SOURCE,
    note: COLLECTIONS_ELIGIBLE_INVOICE_NOTE + " " + COLLECTIONS_AGING_NOTE,
  };
}

/**
 * Optional display slice. Totals stay on the full eligible set — never the page.
 */
export function sliceEligibleInvoicesForDisplay(
  invoices: CollectionsAgingInvoice[],
  limit?: number | null
): EligibleDisplayPage {
  const population = eligiblePopulationFromInvoices(invoices);
  const cap = limit == null ? 0 : Math.max(0, Math.floor(Number(limit) || 0));
  const rows = cap > 0 ? population.invoices.slice(0, cap) : population.invoices;
  return {
    invoices: rows,
    totals: population.totals,
    displayCount: rows.length,
    displayTruncated: cap > 0 && population.invoices.length > rows.length,
  };
}

export function invoicesInEligibleBucket(
  invoices: CollectionsAgingInvoice[],
  bucket?: CollectionsAgingBucketId | string | null
): CollectionsAgingInvoice[] {
  const eligible = eligibleInvoicesOnly(invoices);
  if (!bucket) return eligible;
  const id = parseAgingBucketParam(String(bucket)) || String(bucket);
  const out: CollectionsAgingInvoice[] = [];
  for (let i = 0; i < eligible.length; i++) {
    if (eligible[i].bucketId === id) out.push(eligible[i]);
  }
  return out;
}

export function letterInvoiceFromEligible(invoice: CollectionsAgingInvoice): LetterInvoice {
  return {
    id: invoice.invoiceNum,
    invoiceNum: invoice.invoiceNum,
    customerId: invoice.customerKey,
    customerName: invoice.customerName,
    branch: invoice.branch,
    dueDate: invoice.dueDate,
    invoiceDate: invoice.invoiceDate,
    balance: invoice.balance,
    bucket: invoice.bucketId,
    daysPastDue: invoice.daysPastDue,
    status: invoice.overdue ? "Overdue" : "Open",
    tenantTag: invoice.tenantTag,
    tenantId: invoice.tenantId,
    tenantLabel: invoice.tenantLabel,
  };
}

export function letterCustomersFromEligible(
  invoices: CollectionsAgingInvoice[],
  bucket?: CollectionsAgingBucketId | string | null
): { customers: LetterCustomer[]; invoiceCount: number; balance: number; customerCount: number } {
  const scoped = invoicesInEligibleBucket(invoices, bucket);
  const letterInvoices: LetterInvoice[] = [];
  for (let i = 0; i < scoped.length; i++) {
    if (!scoped[i].invoiceNum) continue;
    letterInvoices.push(letterInvoiceFromEligible(scoped[i]));
  }
  const customers = groupInvoicesByCustomer(letterInvoices);
  let invoiceCount = 0;
  let balance = 0;
  for (let j = 0; j < customers.length; j++) {
    invoiceCount += customers[j].invoices.length;
    balance += customers[j].balance;
  }
  return {
    customers: customers,
    invoiceCount: invoiceCount,
    balance: balance,
    customerCount: customers.length,
  };
}

function money(n: unknown) {
  const value = Number(n);
  return Number.isFinite(value) ? value : 0;
}

export function arAgingRowsFromEligibleInvoices(invoices: CollectionsAgingInvoice[]): ArAgingCustomerRow[] {
  const byKey: Record<string, ArAgingCustomerRow> = {};
  const order: string[] = [];
  const scoped = eligibleInvoicesOnly(invoices);
  for (let i = 0; i < scoped.length; i++) {
    const invoice = scoped[i];
    const key = invoice.tenantTag ? invoice.tenantTag + "|" + invoice.customerKey : invoice.customerKey;
    let row = byKey[key];
    if (!row) {
      row = {
        customerKey: invoice.customerKey,
        customerName: invoice.customerName,
        tenantTag: invoice.tenantTag,
        balance: 0,
        overdueBalance: 0,
        invoiceCount: 0,
        overdueInvoiceCount: 0,
        daysPastDue: 0,
        oldestDueDate: null,
        newestInvoiceDate: null,
        salesman: invoice.salesman,
        branch: invoice.branch,
        current: 0,
        due_1_30: 0,
        due_31_60: 0,
        due_61_90: 0,
        due_91_150: 0,
        due_150_plus: 0,
      };
      byKey[key] = row;
      order.push(key);
    }
    row.balance += invoice.balance;
    row.invoiceCount += 1;
    if (invoice.overdue) {
      row.overdueBalance += invoice.balance;
      row.overdueInvoiceCount += 1;
    }
    if (invoice.daysPastDue > row.daysPastDue) row.daysPastDue = invoice.daysPastDue;
    if (invoice.dueDate && (!row.oldestDueDate || invoice.dueDate < row.oldestDueDate)) {
      row.oldestDueDate = invoice.dueDate;
    }
    if (invoice.invoiceDate && (!row.newestInvoiceDate || invoice.invoiceDate > row.newestInvoiceDate)) {
      row.newestInvoiceDate = invoice.invoiceDate;
    }
    if (!invoice.overdue) {
      row.current += invoice.balance;
    } else if (invoice.daysPastDue <= 30) {
      row.due_1_30 += invoice.balance;
    } else if (invoice.daysPastDue <= 60) {
      row.due_31_60 += invoice.balance;
    } else if (invoice.daysPastDue <= 90) {
      row.due_61_90 += invoice.balance;
    } else if (invoice.daysPastDue <= 150) {
      row.due_91_150 += invoice.balance;
    } else {
      row.due_150_plus += invoice.balance;
    }
  }
  const out: ArAgingCustomerRow[] = [];
  for (let i = 0; i < order.length; i++) out.push(byKey[order[i]]);
  return out;
}

export function summarizeEligibleTaskExclusion(rows: ArAgingCustomerRow[]): EligibleTaskExclusion {
  let invoiceCount = 0;
  let balance = 0;
  for (let i = 0; i < rows.length; i++) {
    invoiceCount += rows[i].invoiceCount;
    balance += money(rows[i].balance);
  }
  return {
    reason: "current-not-overdue",
    label: "Current / not yet due",
    customerCount: rows.length,
    invoiceCount: invoiceCount,
    balance: balance,
  };
}

/**
 * Task List uses the same eligible invoices. Current-only customers stay in the
 * queue (Current / normal) so All matches Aging / Letters. Overdue filters still apply.
 */
export function tasksFromEligibleInvoices(
  invoices: CollectionsAgingInvoice[],
  combined?: boolean
): {
  tasks: CollectionTask[];
  exclusion: EligibleTaskExclusion;
  population: CollectionsAgingTotals;
} {
  const population = eligiblePopulationFromInvoices(invoices);
  const rows = arAgingRowsFromEligibleInvoices(population.invoices);
  const currentOnly: ArAgingCustomerRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (!isCollectionsWork(rows[i])) currentOnly.push(rows[i]);
  }
  return {
    tasks: tasksFromArAging(rows, combined),
    exclusion: summarizeEligibleTaskExclusion(currentOnly),
    population: population.totals,
  };
}

export function agingSummaryFromEligible(
  invoices: CollectionsAgingInvoice[],
  filters?: CollectionsAgingFilters
) {
  return buildAgingSummary(eligibleInvoicesOnly(invoices), filters);
}
