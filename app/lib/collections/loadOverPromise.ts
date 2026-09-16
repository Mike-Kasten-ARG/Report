import { loadLetterInvoices } from "./loadLetterInvoices";
import {
  buildOverPromiseRows,
  emptyOverPromiseSummary,
  uniqueInvoiceIdsFromPromises,
  summarizeOverPromise,
  type OverPromiseInvoiceInput,
  type OverPromiseRow,
  type OverPromiseSummary,
} from "./overPromise";
import { listPromises } from "./store";
import type { CollectionPromise } from "./types";

const INVOICE_ID_MAX = 2000;

export type OverPromisePayload = {
  rows: OverPromiseRow[];
  summary: OverPromiseSummary;
  source: string;
  promiseCount: number;
};

function invoicesFromLetterLoad(
  loaded: Array<{
    invoiceId: string;
    customerId: string;
    customerName: string;
    dueDate: string | null;
    daysPastDue: number;
    balance: number;
    found: boolean;
  }>
): OverPromiseInvoiceInput[] {
  const out: OverPromiseInvoiceInput[] = [];
  for (let i = 0; i < loaded.length; i++) {
    const row = loaded[i];
    if (!row.found && !(row.balance > 0)) continue;
    out.push({
      invoiceId: row.invoiceId,
      invoiceNum: row.invoiceId,
      customerId: row.customerId,
      customerName: row.customerName,
      openAmount: row.balance,
      dueDate: row.dueDate,
      daysPastDue: row.daysPastDue,
      found: row.found,
      status: row.daysPastDue > 0 ? "Overdue" : "Open",
    });
  }
  return out;
}

/**
 * Tenant-scoped worklist from Coder 5 collection_promises + open AR.
 * Uses listPromises (same store as GET /api/collections/promises) and
 * GET /api/collections/context shape (promises[].invoiceIds). Does not
 * read GET /api/collections/promises/summary (counts only, no invoice join).
 */
export async function loadOverPromiseWorklist(opts: {
  tenantId: string;
  companyTag: string;
}): Promise<OverPromisePayload> {
  const promises: CollectionPromise[] = await listPromises(opts.tenantId, { limit: 5000 });
  const invoiceIds = uniqueInvoiceIdsFromPromises(promises).slice(0, INVOICE_ID_MAX);
  if (!invoiceIds.length) {
    return {
      rows: [],
      summary: emptyOverPromiseSummary(),
      source: "collection-promises+open-ar",
      promiseCount: promises.length,
    };
  }
  const loaded = await loadLetterInvoices({
    companyTag: opts.companyTag,
    invoiceIds: invoiceIds,
  });
  const rows = buildOverPromiseRows({
    invoices: invoicesFromLetterLoad(loaded),
    promises: promises,
  });
  return {
    rows: rows,
    summary: summarizeOverPromise(rows),
    source: "collection-promises+open-ar",
    promiseCount: promises.length,
  };
}
