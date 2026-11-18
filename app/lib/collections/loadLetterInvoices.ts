import { getSql } from "../db";
import { resolveNteTags, type ScopeTagOpts } from "../tenantScopeQuery";
import type { TenantScope } from "../tenant-scope";

export type LetterInvoice = {
  invoiceId: string;
  customerId: string;
  customerName: string;
  shipto: string;
  branch: string;
  salesman: string;
  terms: string;
  invoiceDate: string | null;
  dueDate: string | null;
  balance: number;
  totalAmount: number;
  daysPastDue: number;
  found: boolean;
  tenantTag?: string;
};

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

function stubInvoice(invoiceId: string, customerId: string | null): LetterInvoice {
  return {
    invoiceId: invoiceId,
    customerId: customerId || "",
    customerName: customerId || "Customer",
    shipto: "",
    branch: "",
    salesman: "",
    terms: "",
    invoiceDate: null,
    dueDate: null,
    balance: 0,
    totalAmount: 0,
    daysPastDue: 0,
    found: false,
    tenantTag: undefined,
  };
}

function rowToInvoice(raw: Record<string, unknown>): LetterInvoice {
  return {
    invoiceId: text(raw.invoice_num),
    customerId: text(raw.cust_num),
    customerName: text(raw.customer, text(raw.cust_num, "Customer")),
    shipto: text(raw.shipto),
    branch: text(raw.branch),
    salesman: text(raw.salesman),
    terms: text(raw.terms),
    invoiceDate: dateText(raw.inv_date),
    dueDate: dateText(raw.due_date),
    balance: money(raw.balance),
    totalAmount: money(raw.total_amount),
    daysPastDue: Math.max(0, int(raw.days_past_due)),
    found: true,
    tenantTag: text(raw.tenant_tag) || undefined,
  };
}

/** Load open AR rows for the selected invoice numbers. Missing IDs still print as stubs. */
export async function loadLetterInvoices(opts: {
  companyTag?: string;
  tenantTags?: string[];
  scope?: TenantScope;
  invoiceIds: string[];
  invoiceKeys?: Array<{ tag: string; invoice: string }>;
  customerId?: string | null;
} & ScopeTagOpts): Promise<LetterInvoice[]> {
  const ids = Array.isArray(opts.invoiceIds) ? opts.invoiceIds : [];
  const invoiceKeys = Array.isArray(opts.invoiceKeys) ? opts.invoiceKeys : [];
  const customerId = String(opts.customerId || "").trim() || null;
  const stubs: LetterInvoice[] = [];
  for (let i = 0; i < ids.length; i++) {
    stubs.push(stubInvoice(ids[i], customerId));
  }
  if (!ids.length) return stubs;
  try {
    const sql = getSql();
    const tenantTags = resolveNteTags(opts);
    const invoiceJson = JSON.stringify(ids);
    const invoiceKeyJson = JSON.stringify(invoiceKeys);
    const rows = await sql`
      SELECT
        TRIM(ar.tenant_id::text) as tenant_tag,
        NULLIF(TRIM(ar.invoice_num), '') as invoice_num,
        COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(ar.shipto), ''), NULLIF(TRIM(ar.cust_num), ''), 'Unknown') as customer,
        COALESCE(NULLIF(TRIM(ar.cust_num), ''), NULLIF(TRIM(h.cust_num), ''), '') as cust_num,
        COALESCE(NULLIF(TRIM(ar.shipto), ''), '') as shipto,
        COALESCE(NULLIF(TRIM(ar.branch), ''), NULLIF(TRIM(h.branch), ''), '') as branch,
        COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), NULLIF(TRIM(ar.slsmn), ''), '') as salesman,
        COALESCE(NULLIF(TRIM(ar.terms), ''), '') as terms,
        COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.total_amount), '[,[:space:]]', '', 'g'), '')::numeric, 0) as total_amount,
        COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0) as balance,
        CASE
          WHEN NULLIF(TRIM(ar.invoice_date), '') IS NULL THEN NULL
          WHEN TRIM(ar.invoice_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(ar.invoice_date)::timestamp::date
          WHEN TRIM(ar.invoice_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(ar.invoice_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
          WHEN TRIM(ar.invoice_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(ar.invoice_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
          ELSE NULL
        END as inv_date,
        CASE
          WHEN NULLIF(TRIM(ar.due_date), '') IS NULL THEN NULL
          WHEN TRIM(ar.due_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(ar.due_date)::timestamp::date
          WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
          WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
          ELSE NULL
        END as due_date,
        CASE
          WHEN NULLIF(TRIM(ar.due_date), '') IS NULL THEN 0
          WHEN TRIM(ar.due_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}'
            AND TRIM(ar.due_date)::timestamp::date < (now() AT TIME ZONE 'America/New_York')::date
            THEN ((now() AT TIME ZONE 'America/New_York')::date - TRIM(ar.due_date)::timestamp::date)
          ELSE 0
        END as days_past_due
      FROM public.nte_accounting_open_ar ar
      -- One header per invoice: (tenant, invoice_num) on nte_invoice_h is not unique.
      LEFT JOIN LATERAL (
        SELECT hdr.cust_nm, hdr.cust_num, hdr.branch, hdr.slmn_name_full, hdr.slsman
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
        AND (
          ${invoiceKeys.length}::int > 0
          AND EXISTS (
            SELECT 1 FROM jsonb_to_recordset(${invoiceKeyJson}::jsonb) AS k(tag text, invoice text)
            WHERE TRIM(ar.tenant_id::text) = TRIM(k.tag)
              AND LOWER(NULLIF(TRIM(ar.invoice_num), '')) = LOWER(TRIM(k.invoice))
          )
          OR (
            ${invoiceKeys.length}::int = 0
            AND LOWER(NULLIF(TRIM(ar.invoice_num), '')) IN (
              SELECT LOWER(TRIM(value)) FROM jsonb_array_elements_text(${invoiceJson}::jsonb) AS value
            )
          )
        )
    `;
    const byKey: Record<string, LetterInvoice> = {};
    for (let i = 0; i < rows.length; i++) {
      const invoice = rowToInvoice(rows[i] as Record<string, unknown>);
      if (!invoice.invoiceId) continue;
      if (customerId && !invoice.customerId) invoice.customerId = customerId;
      const key = String(invoice.tenantTag || "").trim() + "|" + invoice.invoiceId.toLowerCase();
      if (!byKey[key]) byKey[key] = invoice;
    }
    const out: LetterInvoice[] = [];
    const seen: Record<string, boolean> = {};
    const requested = invoiceKeys.length
      ? invoiceKeys.map(function (k) {
          return { tag: String(k.tag || "").trim(), invoice: String(k.invoice || "").trim() };
        })
      : ids.map(function (id) {
          return { tag: "", invoice: String(id || "").trim() };
        });
    for (let i = 0; i < requested.length; i++) {
      const req = requested[i];
      if (!req.invoice) continue;
      const exact = req.tag + "|" + req.invoice.toLowerCase();
      const loose = "|" + req.invoice.toLowerCase();
      let found = byKey[exact];
      if (!found && !req.tag) {
        const keys = Object.keys(byKey);
        for (let k = 0; k < keys.length; k++) {
          if (keys[k].slice(keys[k].indexOf("|") + 1) === req.invoice.toLowerCase()) {
            found = byKey[keys[k]];
            break;
          }
        }
      }
      if (!found) found = byKey[loose];
      const seenKey = found ? String(found.tenantTag || req.tag) + "|" + found.invoiceId.toLowerCase() : exact;
      if (seen[seenKey]) continue;
      seen[seenKey] = true;
      out.push(found || stubInvoice(req.invoice, customerId));
    }
    return out;
  } catch {
    return stubs;
  }
}
