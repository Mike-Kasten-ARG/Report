import { getSql } from "../db";
import {
  agingInvoiceFromSql,
  type CollectionsAgingInvoice,
} from "./aging";
import {
  COLLECTIONS_ELIGIBLE_INVOICE_NOTE,
  ELIGIBLE_INVOICE_SOURCE,
  eligiblePopulationFromInvoices,
  type EligibleInvoiceLoadResult,
} from "./eligibleInvoices";
import { resolveNteTags, tenantLabelByTag, type ScopeTagOpts } from "../tenantScopeQuery";
import type { TenantScope } from "../tenant-scope";

/** @deprecated Import loadEligibleInvoicePopulation from eligibleInvoices.ts */
export type LoadEligibleOpenArResult = EligibleInvoiceLoadResult;

function asRecord(row: unknown): Record<string, unknown> {
  if (row && typeof row === "object") return row as Record<string, unknown>;
  return {};
}

function emptyPopulation(error?: string): LoadEligibleOpenArResult {
  const empty = eligiblePopulationFromInvoices([]);
  return {
    ...empty,
    truncated: false,
    note: COLLECTIONS_ELIGIBLE_INVOICE_NOTE,
    error: error,
  };
}

/**
 * One SQL population for Aging Dashboard, Letters, and Task List.
 * No LIMIT — totals and the returned set are the full eligible book.
 * invoice_h is not joined: eligibility is open AR balance > 0 only.
 */
export async function loadEligibleOpenArInvoices(opts: {
  companyTag?: string;
  tenantTags?: string[];
  scope?: TenantScope;
} & ScopeTagOpts): Promise<LoadEligibleOpenArResult> {
  const tenantTags = resolveNteTags(opts);
  const labels = tenantLabelByTag(opts.scope);
  try {
    const sql = getSql();
    const rows = await sql`
      SELECT
        (now() AT TIME ZONE 'America/New_York')::date::text as as_of,
        x.invoice_num,
        x.inv_date,
        x.due_date,
        CASE WHEN x.due_date IS NULL THEN NULL ELSE (now() AT TIME ZONE 'America/New_York')::date - x.due_date END as days_past_due_raw,
        x.customer_key,
        x.customer_name,
        x.balance,
        x.total_amount,
        x.terms,
        x.branch,
        x.salesman,
        x.cust_po,
        x.tenant_tag
      FROM (
        SELECT
          NULLIF(TRIM(ar.invoice_num), '') as invoice_num,
          COALESCE(NULLIF(TRIM(ar.cust_num), ''), 'Unknown') as customer_key,
          TRIM(ar.tenant_id::text) as tenant_tag,
          COALESCE(NULLIF(TRIM(ar.shipto), ''), NULLIF(TRIM(ar.cust_num), ''), 'Unknown') as customer_name,
          COALESCE(NULLIF(TRIM(ar.branch), ''), 'Unknown') as branch,
          COALESCE(NULLIF(TRIM(ar.slsmn), ''), 'Unknown') as salesman,
          COALESCE(NULLIF(TRIM(ar.terms), ''), 'Unknown') as terms,
          COALESCE(NULLIF(TRIM(ar.cust_po), ''), '') as cust_po,
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.total_amount), '[,[:space:]]', '', 'g'), '')::numeric, 0) as total_amount,
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0) as balance,
          CASE
            WHEN NULLIF(TRIM(ar.invoice_date), '') IS NULL THEN NULL
            WHEN TRIM(ar.invoice_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(ar.invoice_date)::timestamp::date
            WHEN TRIM(ar.invoice_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(ar.invoice_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
            WHEN TRIM(ar.invoice_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(ar.invoice_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
            WHEN TRIM(ar.invoice_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(ar.invoice_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
            WHEN TRIM(ar.invoice_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(ar.invoice_date) from '^[0-9]{8}'), 'YYYYMMDD')
            ELSE NULL
          END as inv_date,
          CASE
            WHEN NULLIF(TRIM(ar.due_date), '') IS NULL THEN NULL
            WHEN TRIM(ar.due_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(ar.due_date)::timestamp::date
            WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
            WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
            WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
            WHEN TRIM(ar.due_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{8}'), 'YYYYMMDD')
            ELSE NULL
          END as due_date
        FROM public.nte_accounting_open_ar ar
        WHERE 1=1
          AND TRIM(ar.tenant_id::text) = ANY(${tenantTags}::text[])
      ) x
      WHERE x.balance > 0
      ORDER BY CASE WHEN x.due_date IS NULL THEN NULL ELSE (now() AT TIME ZONE 'America/New_York')::date - x.due_date END DESC NULLS LAST, x.customer_name, x.invoice_num
    `;
    const invoices: CollectionsAgingInvoice[] = [];
    let asOf: string | null = null;
    for (let i = 0; i < rows.length; i++) {
      const raw = asRecord(rows[i]);
      if (!asOf && raw.as_of) asOf = String(raw.as_of).slice(0, 10);
      const invoice = agingInvoiceFromSql(raw);
      if (invoice.tenantTag && labels[invoice.tenantTag]) invoice.tenantLabel = labels[invoice.tenantTag];
      if (!eligibleRow(invoice)) continue;
      invoices.push(invoice);
    }
    const population = eligiblePopulationFromInvoices(invoices, { asOf: asOf });
    return {
      ...population,
      source: ELIGIBLE_INVOICE_SOURCE,
      truncated: false,
    };
  } catch (e) {
    const message = e instanceof Error && e.message ? e.message : "Failed to load eligible open AR invoices.";
    console.error("loadEligibleOpenArInvoices", message);
    return emptyPopulation(message);
  }
}

function eligibleRow(invoice: CollectionsAgingInvoice) {
  if (invoice.balance <= 0) return false;
  if (!invoice.invoiceNum && invoice.customerKey === "Unknown") return false;
  return true;
}
