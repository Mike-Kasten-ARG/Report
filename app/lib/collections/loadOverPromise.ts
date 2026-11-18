import { getSql } from "../db";
import { resolveNteTags, type ScopeTagOpts } from "../tenantScopeQuery";
import type { TenantScope } from "../tenant-scope";
import { loadLetterInvoices } from "./loadLetterInvoices";
import {
  buildExceedingPromiseCustomers,
  buildOverPromiseRows,
  emptyOverPromiseSummary,
  promiseTenantTag,
  summarizeExceedingPromise,
  uniqueCustomerTenantKeys,
  uniqueInvoiceIdsFromPromises,
  uniqueInvoiceTenantKeys,
  type ExceedingPromiseCustomer,
  type OverPromiseInvoiceInput,
  type OverPromiseRow,
  type OverPromiseSummary,
} from "./overPromise";
import { listPromises } from "./store";
import type { CollectionPromise } from "./types";

const INVOICE_ID_MAX = 2000;
const CUSTOMER_ID_MAX = 2000;
const CUSTOMER_AR_INVOICE_MAX = 20000;

export type OverPromisePayload = {
  customers: ExceedingPromiseCustomer[];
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
    tenantTag?: string;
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
      tenantTag: row.tenantTag || undefined,
    });
  }
  return out;
}

function asRecord(row: unknown): Record<string, unknown> {
  if (row && typeof row === "object") return row as Record<string, unknown>;
  return {};
}

function text(value: unknown, fallback = "") {
  const out = String(value == null ? "" : value).trim();
  return out || fallback;
}

function money(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function int(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

function dateText(value: unknown) {
  const out = String(value == null ? "" : value).trim().slice(0, 10);
  return out || null;
}

/**
 * Open AR invoices for promise customers — same nte_accounting_open_ar
 * aging source as Collections homepage / letters. Read-only; no NTE DDL.
 */
export async function loadOpenArForCustomers(opts: {
  companyTag?: string;
  tenantTags?: string[];
  scope?: TenantScope;
  customerIds?: string[];
  customerKeys?: Array<{ tag: string; cust: string }>;
} & ScopeTagOpts): Promise<OverPromiseInvoiceInput[]> {
  const keys = Array.isArray(opts.customerKeys)
    ? opts.customerKeys.slice(0, CUSTOMER_ID_MAX)
    : (Array.isArray(opts.customerIds) ? opts.customerIds : []).slice(0, CUSTOMER_ID_MAX).map(function (id) {
        return { tag: "", cust: id };
      });
  if (!keys.length) return [];
  try {
    const sql = getSql();
    const tenantTags = resolveNteTags(opts);
    const customerJson = JSON.stringify(keys);
    const limit = CUSTOMER_AR_INVOICE_MAX;
    const rows = await sql`
      SELECT
        NULLIF(TRIM(ar.invoice_num), '') as invoice_num,
        TRIM(ar.tenant_id::text) as tenant_tag,
        COALESCE(NULLIF(TRIM(ar.cust_num), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust_num,
        COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(ar.shipto), ''), NULLIF(TRIM(ar.cust_num), ''), 'Unknown') as customer_name,
        COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0) as balance,
        CASE
          WHEN NULLIF(TRIM(ar.due_date), '') IS NULL THEN NULL
          WHEN TRIM(ar.due_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(ar.due_date)::timestamp::date
          WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
          WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
          WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
          WHEN TRIM(ar.due_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{8}'), 'YYYYMMDD')
          ELSE NULL
        END as due_date,
        CASE
          WHEN NULLIF(TRIM(ar.due_date), '') IS NULL THEN 0
          WHEN TRIM(ar.due_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}'
            THEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - TRIM(ar.due_date)::timestamp::date)
          WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'
            THEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY'))
          WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)'
            THEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY'))
          ELSE 0
        END as days_past_due
      FROM public.nte_accounting_open_ar ar
      -- One header per invoice: (tenant, invoice_num) on nte_invoice_h is not unique.
      LEFT JOIN LATERAL (
        SELECT hdr.cust_nm, hdr.cust_num
        FROM public.nte_invoice_h hdr
        WHERE NULLIF(TRIM(hdr.invoice_num), '') = NULLIF(TRIM(ar.invoice_num), '')
          AND TRIM(hdr.tenant_id::text) = TRIM(ar.tenant_id::text)
          AND TRIM(hdr.tenant_id::text) = ANY(${tenantTags}::text[])
        ORDER BY
          CASE WHEN NULLIF(TRIM(hdr.cust_nm), '') IS NULL THEN 1 ELSE 0 END,
          NULLIF(TRIM(hdr.cust_nm), ''),
          NULLIF(TRIM(hdr.cust_num), '')
        LIMIT 1
      ) h ON TRUE
      WHERE TRIM(ar.tenant_id::text) = ANY(${tenantTags}::text[])
        AND EXISTS (
          SELECT 1 FROM jsonb_to_recordset(${customerJson}::jsonb) AS k(tag text, cust text)
          WHERE TRIM(ar.tenant_id::text) = TRIM(k.tag)
            AND LOWER(NULLIF(TRIM(ar.cust_num), '')) = LOWER(TRIM(k.cust))
        )
      ORDER BY COALESCE(NULLIF(TRIM(ar.invoice_num), ''), '')
      LIMIT ${limit}::int
    `;
    const out: OverPromiseInvoiceInput[] = [];
    for (let i = 0; i < rows.length; i++) {
      const rec = asRecord(rows[i]);
      const invoiceId = text(rec.invoice_num);
      const openAmount = money(rec.balance);
      if (!invoiceId || openAmount <= 0) continue;
      const dueDate = dateText(rec.due_date);
      const daysPastDue = Math.max(0, int(rec.days_past_due));
      out.push({
        invoiceId: invoiceId,
        invoiceNum: invoiceId,
        customerId: text(rec.cust_num),
        customerName: text(rec.customer_name, text(rec.cust_num)),
        openAmount: openAmount,
        dueDate: dueDate,
        daysPastDue: daysPastDue,
        found: true,
        status: daysPastDue > 0 ? "Overdue" : "Open",
        tenantTag: text(rec.tenant_tag) || undefined,
      });
    }
    return out;
  } catch {
    return [];
  }
}

function mergeInvoices(primary: OverPromiseInvoiceInput[], extra: OverPromiseInvoiceInput[]): OverPromiseInvoiceInput[] {
  const out: OverPromiseInvoiceInput[] = [];
  const seen: Record<string, boolean> = {};
  function add(row: OverPromiseInvoiceInput) {
    const tag = String(row.tenantTag || "")
      .trim()
      .toLowerCase();
    const inv = String(row.invoiceId || row.invoiceNum || "")
      .trim()
      .toLowerCase();
    const key = tag ? tag + "|" + inv : inv;
    if (!key || seen[key]) return;
    seen[key] = true;
    out.push(row);
  }
  for (let i = 0; i < primary.length; i++) add(primary[i]);
  for (let j = 0; j < extra.length; j++) add(extra[j]);
  return out;
}

/**
 * Tenant-scoped worklist from collection_promises + open AR aging.
 * Customer grain: open AR > sum of that customer's non-kept PTP.
 * Invoice grain (rows) still joins via promise.invoiceIds[] for tagged PTPs.
 * Uses listPromises (same store as GET /api/collections/promises).
 */
export async function loadOverPromiseWorklist(opts: {
  tenantId: string | string[];
  companyTag?: string;
  tenantTags?: string[];
  scope?: TenantScope;
}): Promise<OverPromisePayload> {
  const promises: CollectionPromise[] = await listPromises(opts.tenantId, { limit: 5000 });
  const fallbackTag =
    opts.scope && opts.scope.mode !== "combined" && opts.scope.tenantTags && opts.scope.tenantTags[0]
      ? opts.scope.tenantTags[0]
      : opts.tenantTags && opts.tenantTags.length === 1
        ? opts.tenantTags[0]
        : String(opts.companyTag || "").trim();
  for (let i = 0; i < promises.length; i++) {
    const tag = promiseTenantTag(promises[i], opts.scope, fallbackTag);
    if (tag) (promises[i] as CollectionPromise & { tenantTag?: string }).tenantTag = tag;
  }
  const customerKeys = uniqueCustomerTenantKeys(promises, opts.scope).slice(0, CUSTOMER_ID_MAX);
  const invoiceIds = uniqueInvoiceIdsFromPromises(promises).slice(0, INVOICE_ID_MAX);
  const invoiceKeys = uniqueInvoiceTenantKeys(promises, opts.scope).slice(0, INVOICE_ID_MAX);
  if (!customerKeys.length && !invoiceIds.length) {
    return {
      customers: [],
      rows: [],
      summary: emptyOverPromiseSummary(),
      source: "collection-promises+open-ar",
      promiseCount: promises.length,
    };
  }

  const [customerAr, tagged] = await Promise.all([
    loadOpenArForCustomers({
      companyTag: opts.companyTag,
      tenantTags: opts.tenantTags,
      scope: opts.scope,
      customerKeys: customerKeys,
    }),
    invoiceIds.length
      ? loadLetterInvoices({
          companyTag: opts.companyTag,
          tenantTags: opts.tenantTags,
          scope: opts.scope,
          invoiceIds: invoiceIds,
          invoiceKeys: invoiceKeys,
        })
      : Promise.resolve([]),
  ]);

  const invoices = mergeInvoices(customerAr, invoicesFromLetterLoad(tagged));
  const customers = buildExceedingPromiseCustomers({
    invoices: invoices,
    promises: promises,
    scope: opts.scope,
  });
  const rows = buildOverPromiseRows({
    invoices: invoices,
    promises: promises,
    scope: opts.scope,
  });
  return {
    customers: customers,
    rows: rows,
    summary: customers.length ? summarizeExceedingPromise(customers) : emptyOverPromiseSummary(),
    source: "collection-promises+open-ar",
    promiseCount: promises.length,
  };
}
