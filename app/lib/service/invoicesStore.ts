/**
 * AskMike Service invoices + manual payments (stream D).
 * Header totals come from the sold option's snap_*; writes are one CTE (no ServiceSql tx).
 */

import { roundMoney } from "./pricing";
import { serviceClientError, serviceTenantSql } from "./db";
import type { InvoiceStatus } from "./types";
import {
  PAYMENT_METHOD_LABEL,
  invoicePendingSync,
  parsePaymentMethod,
  type InvoiceDetailDto,
  type InvoiceLineDto,
  type InvoiceListRow,
  type PaymentDto,
} from "./dView";
import { loadSettings } from "./estimatesStore";
import {
  SERVICE_SEQUENCE_START,
  casTimestamp,
  getSql,
  iso,
  newServiceId,
  num,
  parseMoneyAmount,
  requireUuid,
  requireUuidParam,
  text,
  ymd,
} from "./dSql";
import { pushOwnAssignedJob, pushOwnJobExists } from "./techScope";

/**
 * Statuses that flip to `invoiced` on invoice create.
 * D2 / N4: canceled jobs can still be invoiced today (invoice inserts, job stays
 * canceled). Mike's call whether to block that; do not tighten this list here.
 */
export const INVOICEABLE_JOB_STATUSES = ["scheduled", "dispatched", "working", "done"] as const;
/** N7 parent-lock: invoice insert is allowed for these job statuses (includes N4 canceled + already-invoiced). */
export const INVOICE_CREATE_JOB_STATUSES = ["scheduled", "dispatched", "working", "done", "canceled", "invoiced"] as const;

function asInvoiceStatus(value: unknown): InvoiceStatus {
  const raw = String(value || "");
  if (raw === "draft" || raw === "partial" || raw === "paid" || raw === "void" || raw === "unpaid") return raw;
  return "unpaid";
}

function paymentDto(row: Record<string, unknown>): PaymentDto {
  const method = parsePaymentMethod(row.method) || "other";
  return {
    id: String(row.id),
    invoiceId: String(row.invoice_id),
    amount: num(row.amount),
    method: method,
    methodLabel: PAYMENT_METHOD_LABEL[method],
    reference: text(row.reference) || null,
    receivedOn: ymd(row.received_on) || "",
    createdBy: text(row.created_by) || null,
    createdAt: iso(row.created_at) || "",
    voidedAt: iso(row.voided_at),
  };
}

function statusFromPaid(total: number, paidTotal: number, current: InvoiceStatus): InvoiceStatus {
  if (current === "void") return "void";
  if (paidTotal <= 0) return "unpaid";
  if (roundMoney(paidTotal) >= roundMoney(total) - 0.001) return "paid";
  return "partial";
}

/** numeric(6,4) tax_rate. Prefer `preferred` when it reconstitutes snap_tax. */
export function derivedInvoiceTaxRate(snapTax: number, taxable: number, preferred?: number): number {
  if (!(taxable > 0)) return 0;
  const tax = roundMoney(snapTax);
  const base = roundMoney(taxable);
  if (preferred != null && roundMoney(base * preferred) === tax) {
    return Math.round(preferred * 10000) / 10000;
  }
  const raw = tax / base;
  const rounded = Math.round(raw * 10000) / 10000;
  if (roundMoney(base * rounded) === tax) return rounded;
  for (let d = 1; d <= 8; d++) {
    const up = (Math.round(raw * 10000) + d) / 10000;
    if (roundMoney(base * up) === tax) return up;
    const down = (Math.round(raw * 10000) - d) / 10000;
    if (down >= 0 && roundMoney(base * down) === tax) return down;
  }
  return rounded;
}

export async function listInvoices(
  tenantId: string,
  jobId?: string | null,
  techId?: string | null
): Promise<InvoiceListRow[]> {
  const sql = getSql();
  const jobFilter = jobId ? requireUuid(jobId, "Job not found") : null;
  const listParams: unknown[] = jobFilter ? [tenantId, jobFilter] : [tenantId];
  const ownJob = pushOwnAssignedJob("j", techId, listParams);
  const rows = jobFilter
    ? await sql(
        "SELECT i.id, i.number, i.job_id, i.customer_id, i.invoice_date, i.total, i.paid_total, i.status, i.external_ref,\n j.number AS job_number, c.name AS customer_name\n FROM public.service_invoices i\n JOIN public.service_customers c ON c.id = i.customer_id AND c.tenant_id = i.tenant_id\n LEFT JOIN public.service_jobs j ON j.id = i.job_id AND j.tenant_id = i.tenant_id\n WHERE " +
          serviceTenantSql("i", "$1") +
          " AND i.job_id = $2::uuid AND i.voided_at IS NULL" +
          ownJob +
          "\n ORDER BY i.number DESC",
        listParams
      )
    : await sql(
        "SELECT i.id, i.number, i.job_id, i.customer_id, i.invoice_date, i.total, i.paid_total, i.status, i.external_ref,\n j.number AS job_number, c.name AS customer_name\n FROM public.service_invoices i\n JOIN public.service_customers c ON c.id = i.customer_id AND c.tenant_id = i.tenant_id\n LEFT JOIN public.service_jobs j ON j.id = i.job_id AND j.tenant_id = i.tenant_id\n WHERE " +
          serviceTenantSql("i", "$1") +
          " AND i.voided_at IS NULL" +
          ownJob +
          "\n ORDER BY i.number DESC",
        listParams
      );
  return rows.map(function (r) {
    const total = num(r.total);
    const paid = num(r.paid_total);
    return {
      id: String(r.id),
      number: num(r.number),
      jobId: r.job_id ? String(r.job_id) : null,
      jobNumber: r.job_number == null ? null : num(r.job_number),
      customerId: String(r.customer_id),
      customerName: text(r.customer_name),
      invoiceDate: ymd(r.invoice_date) || "",
      total: total,
      paidTotal: paid,
      balance: roundMoney(total - paid),
      status: asInvoiceStatus(r.status),
      pendingSync: invoicePendingSync(asInvoiceStatus(r.status), r.external_ref),
    };
  });
}

export async function getInvoice(
  tenantId: string,
  invoiceId: string,
  techId?: string | null
): Promise<InvoiceDetailDto> {
  const id = requireUuid(invoiceId, "Invoice not found");
  const sql = getSql();
  const getParams: unknown[] = [tenantId, id];
  const ownJob = pushOwnAssignedJob("j", techId, getParams);
  const rows = await sql(
    "SELECT i.*, j.number AS job_number, c.name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,\n loc.address, loc.city, e.number AS estimate_number, e.signed_by\n FROM public.service_invoices i\n JOIN public.service_customers c ON c.id = i.customer_id AND c.tenant_id = i.tenant_id\n LEFT JOIN public.service_jobs j ON j.id = i.job_id AND j.tenant_id = i.tenant_id\n LEFT JOIN public.service_locations loc ON loc.id = i.location_id AND loc.tenant_id = i.tenant_id\n LEFT JOIN public.service_estimates e ON e.id = i.estimate_id AND e.tenant_id = i.tenant_id\n WHERE " +
      serviceTenantSql("i", "$1") +
      " AND i.id = $2::uuid" +
      ownJob +
      "\n LIMIT 1",
    getParams
  );
  if (!rows[0]) throw serviceClientError(404, "Invoice not found");
  const i = rows[0];
  const lineRows = await sql(
    "SELECT l.* FROM public.service_invoice_lines l\n WHERE " +
      serviceTenantSql("l", "$1") +
      " AND l.invoice_id = $2::uuid\n ORDER BY l.sort_order, l.id",
    [tenantId, id]
  );
  const payRows = await sql(
    "SELECT p.* FROM public.service_payments p\n WHERE " +
      serviceTenantSql("p", "$1") +
      " AND p.invoice_id = $2::uuid AND p.voided_at IS NULL\n ORDER BY p.received_on, p.created_at",
    [tenantId, id]
  );
  const lines: InvoiceLineDto[] = lineRows.map(function (r) {
    return {
      id: String(r.id),
      description: text(r.description),
      qty: num(r.qty, 1),
      amount: num(r.amount),
      taxable: num(r.taxable),
      sortOrder: num(r.sort_order),
    };
  });
  const payments = payRows.map(paymentDto);
  const company = await loadSettings(tenantId);
  const total = num(i.total);
  const paidTotal = num(i.paid_total);
  return {
    id: String(i.id),
    number: num(i.number),
    jobId: i.job_id ? String(i.job_id) : null,
    jobNumber: i.job_number == null ? null : num(i.job_number),
    customerId: String(i.customer_id),
    customerName: text(i.customer_name),
    customerPhone: text(i.customer_phone) || null,
    customerEmail: text(i.customer_email) || null,
    locationId: i.location_id ? String(i.location_id) : null,
    address: text(i.address) || null,
    city: text(i.city) || null,
    estimateId: i.estimate_id ? String(i.estimate_id) : null,
    estimateNumber: i.estimate_number == null ? null : num(i.estimate_number),
    optionName: text(i.option_name) || null,
    invoiceDate: ymd(i.invoice_date) || "",
    dueDate: ymd(i.due_date),
    status: asInvoiceStatus(i.status),
    subtotal: num(i.subtotal),
    taxable: num(i.taxable),
    taxRate: num(i.tax_rate),
    tax: num(i.tax),
    total: total,
    paidTotal: paidTotal,
    balance: roundMoney(total - paidTotal),
    paidOn: ymd(i.paid_on),
    signedBy: text(i.signed_by) || null,
    pendingSync: invoicePendingSync(asInvoiceStatus(i.status), i.external_ref),
    lines: lines,
    payments: payments,
    company: company,
  };
}

function invoiceLinesFromSnaps(
  lineRows: Record<string, unknown>[],
  snapDiscount: number,
  discountPct: number
): { id: string; description: string; qty: number; amount: number; taxable: number; sort_order: number }[] {
  const lines: { id: string; description: string; qty: number; amount: number; taxable: number; sort_order: number }[] = [];
  for (let i = 0; i < lineRows.length; i++) {
    const row = lineRows[i];
    const title = text(row.snap_title) || "Line";
    let detail: string[] = [];
    try {
      const parsed = row.snap_detail;
      if (Array.isArray(parsed)) detail = parsed.map(String);
      else if (typeof parsed === "string" && parsed) detail = JSON.parse(parsed);
    } catch {
      detail = [];
    }
    const isRepair = text(row.kind) === "assembly" && text(row.mode) !== "full";
    const description = title + (detail.length && isRepair ? ": " + detail.join(", ") : "");
    lines.push({
      id: newServiceId(),
      description: description,
      qty: 1,
      amount: roundMoney(num(row.snap_price)),
      taxable: roundMoney(num(row.snap_materials)),
      sort_order: i,
    });
  }
  if (snapDiscount > 0) {
    let materials = 0;
    for (let i = 0; i < lines.length; i++) materials += lines[i].taxable;
    const pct = discountPct / 100;
    lines.push({
      id: newServiceId(),
      description: "Discount (" + discountPct + "%)",
      qty: 1,
      amount: roundMoney(-snapDiscount),
      taxable: roundMoney(-materials * pct),
      sort_order: lines.length,
    });
  }
  return lines;
}

/** Second create of the same sold estimate is 200 with existing:true (same id, no duplicate). Not 409. */
export type InvoiceCreateResult = { invoice: InvoiceDetailDto; existing: boolean };

let invoiceCreateRaceHookForTests: null | (() => Promise<void>) = null;
/** Test-only. Runs before the invoice-create CTE, not during the job UPDATE. */
export function setInvoiceCreateRaceHookForTests(fn: null | (() => Promise<void>)): void {
  invoiceCreateRaceHookForTests = fn;
}

export async function createInvoiceFromSoldEstimate(
  tenantId: string,
  input: { estimateId: string; createdBy?: string; invoiceDate?: string | null },
  techId?: string | null
): Promise<InvoiceCreateResult> {
  const estimateId = requireUuidParam(input.estimateId, "estimateId is required");
  const sql = getSql();
  const headerParams: unknown[] = [tenantId, estimateId];
  const headerOwn = pushOwnJobExists("e", techId, headerParams);
  const header = await sql(
    "SELECT e.id, e.status, e.updated_at::text AS updated_at, e.job_id, e.sold_option_id,\n o.name AS option_name, o.discount_pct,\n o.snap_subtotal, o.snap_discount, o.snap_tax, o.snap_total\n FROM public.service_estimates e\n LEFT JOIN public.service_estimate_options o ON o.id = e.sold_option_id AND o.tenant_id = e.tenant_id\n WHERE " +
      serviceTenantSql("e", "$1") +
      " AND e.id = $2::uuid AND e.deleted_at IS NULL" +
      headerOwn +
      "\n LIMIT 1",
    headerParams
  );
  if (!header[0]) throw serviceClientError(404, "Estimate not found");
  if (text(header[0].status) !== "sold" || !header[0].sold_option_id) {
    throw serviceClientError(400, "Estimate is not sold");
  }
  const existing = await sql(
    "SELECT i.id FROM public.service_invoices i\n WHERE " +
      serviceTenantSql("i", "$1") +
      " AND i.estimate_id = $2::uuid AND i.voided_at IS NULL\n LIMIT 1",
    [tenantId, estimateId]
  );
  if (existing[0]) return { invoice: await getInvoice(tenantId, String(existing[0].id), techId), existing: true };
  if (invoiceCreateRaceHookForTests) await invoiceCreateRaceHookForTests();
  const snapTotal = roundMoney(num(header[0].snap_total));
  const snapSubtotal = roundMoney(num(header[0].snap_subtotal));
  const snapDiscount = roundMoney(num(header[0].snap_discount));
  const snapTax = roundMoney(num(header[0].snap_tax));
  const discountPct = num(header[0].discount_pct);
  const lineRows = await sql(
    "SELECT l.kind, l.mode, l.snap_title, l.snap_detail, l.snap_price, l.snap_materials, l.sort_order\n FROM public.service_estimate_lines l\n WHERE " +
      serviceTenantSql("l", "$1") +
      " AND l.option_id = $2::uuid\n ORDER BY l.sort_order, l.id",
    [tenantId, String(header[0].sold_option_id)]
  );
  const drafts = invoiceLinesFromSnaps(lineRows, snapDiscount, discountPct);
  let taxable = 0;
  for (let i = 0; i < drafts.length; i++) taxable += drafts[i].taxable;
  taxable = roundMoney(taxable);
  const settings = await loadSettings(tenantId);
  const taxRate = derivedInvoiceTaxRate(snapTax, taxable, settings.taxRate);
  if (roundMoney(snapTotal) !== snapTotal) throw serviceClientError(409, "Invoice total does not match the signed amount");
  const id = newServiceId();
  const invoiceDate = ymd(input.invoiceDate) || ymd(new Date()) || "1970-01-01";
  const createdBy = text(input.createdBy) || null;
  const start = SERVICE_SEQUENCE_START.invoice;
  const createParams: unknown[] = [
    tenantId,
    estimateId,
    casTimestamp(header[0].updated_at),
    start,
    id,
    text(header[0].option_name) || null,
    invoiceDate,
    snapSubtotal,
    taxable,
    taxRate,
    snapTax,
    snapTotal,
    createdBy,
    JSON.stringify(drafts),
  ];
  const lockOwn = pushOwnJobExists("e", techId, createParams);
  const jobOwn = pushOwnAssignedJob("j", techId, createParams);
  const rows = await sql(
    "WITH lock AS (\n UPDATE public.service_estimates e\n SET updated_at = clock_timestamp()\n WHERE " +
      serviceTenantSql("e", "$1") +
      " AND e.id = $2::uuid AND e.status = 'sold' AND e.deleted_at IS NULL AND e.updated_at = $3::timestamptz\n AND NOT EXISTS (\n SELECT 1 FROM public.service_invoices i\n WHERE i.tenant_id = e.tenant_id AND i.estimate_id = e.id AND i.voided_at IS NULL\n )" +
      lockOwn +
      "\n RETURNING e.id, e.job_id, e.tenant_id\n),\n" +
      // N7: one UPDATE locks the job and flips invoiceable statuses. A second
      // UPDATE of the same row in this statement matches 0 rows.
      "joblock AS (\n UPDATE public.service_jobs j\n SET status = CASE WHEN prev.status IN ('scheduled','dispatched','working','done') THEN 'invoiced' ELSE prev.status END -- lock:invoice-job-flip\n, updated_at = clock_timestamp()\n FROM lock, public.service_jobs prev\n WHERE j.id = lock.job_id AND j.tenant_id = lock.tenant_id\n AND prev.ctid = j.ctid\n AND prev.tenant_id = j.tenant_id\n AND prev.status IN ('scheduled','dispatched','working','done','canceled','invoiced') -- lock:invoice-job\n" +
      jobOwn +
      "\n RETURNING j.id, j.tenant_id, prev.status AS from_value, j.status AS to_value\n),\n" +
      "seq AS (\n INSERT INTO public.service_sequences (tenant_id, kind, next_value)\n SELECT lock.tenant_id, 'invoice', $4::bigint + 1 FROM lock, joblock\n WHERE joblock.tenant_id = lock.tenant_id AND joblock.id = lock.job_id\n ON CONFLICT (tenant_id, kind) DO UPDATE SET next_value = public.service_sequences.next_value + 1\n RETURNING next_value - 1 AS value, tenant_id\n),\n" +
      "inv AS (\n INSERT INTO public.service_invoices (\n id, tenant_id, number, job_id, customer_id, location_id, estimate_id, option_name,\n invoice_date, status, subtotal, taxable, tax_rate, tax, total, paid_total, created_by\n ) SELECT $5::uuid, lock.tenant_id, seq.value, lock.job_id, j.customer_id, j.location_id, lock.id, $6,\n $7::date, 'unpaid', $8, $9, $10, $11, $12, 0, $13\n FROM lock\n JOIN seq ON seq.tenant_id = lock.tenant_id\n JOIN joblock ON joblock.id = lock.job_id AND joblock.tenant_id = lock.tenant_id\n JOIN public.service_jobs j ON j.id = lock.job_id AND j.tenant_id = lock.tenant_id\n RETURNING id, tenant_id, job_id\n),\n" +
      "lines AS (\n INSERT INTO public.service_invoice_lines (id, tenant_id, invoice_id, description, qty, amount, taxable, sort_order)\n SELECT x.id, inv.tenant_id, inv.id, x.description, x.qty, x.amount, x.taxable, x.sort_order\n FROM inv, jsonb_to_recordset($14::jsonb) AS x(id uuid, description text, qty numeric, amount numeric, taxable numeric, sort_order int)\n RETURNING id\n),\n" +
      "ev AS (\n INSERT INTO public.service_job_events (tenant_id, job_id, event, from_value, to_value, actor)\n SELECT joblock.tenant_id, joblock.id, 'status:invoiced', joblock.from_value, joblock.to_value, $13\n FROM joblock, inv\n WHERE joblock.to_value = 'invoiced' AND joblock.from_value IS DISTINCT FROM joblock.to_value\n RETURNING id\n)\n SELECT inv.id FROM inv",
    createParams
  );
  if (rows[0]) return { invoice: await getInvoice(tenantId, String(rows[0].id), techId), existing: false };
  const raced = await sql(
    "SELECT i.id FROM public.service_invoices i\n WHERE " +
      serviceTenantSql("i", "$1") +
      " AND i.estimate_id = $2::uuid AND i.voided_at IS NULL\n LIMIT 1",
    [tenantId, estimateId]
  );
  if (raced[0]) return { invoice: await getInvoice(tenantId, String(raced[0].id), techId), existing: true };
  const jobRowParams: unknown[] = [tenantId, estimateId];
  const jobRowOwn = pushOwnAssignedJob("j", techId, jobRowParams);
  const jobRow = await sql(
    "SELECT j.status FROM public.service_estimates e\n JOIN public.service_jobs j ON j.id = e.job_id AND j.tenant_id = e.tenant_id\n WHERE " +
      serviceTenantSql("e", "$1") +
      " AND e.id = $2::uuid AND e.status = 'sold' AND e.deleted_at IS NULL" +
      jobRowOwn +
      "\n LIMIT 1",
    jobRowParams
  );
  if (jobRow[0] && (INVOICE_CREATE_JOB_STATUSES as readonly string[]).indexOf(text(jobRow[0].status)) < 0) {
    throw serviceClientError(409, "Job cannot be invoiced in its current status");
  }
  throw serviceClientError(409, "Estimate was updated by another request");
}

export async function recordPayment(
  tenantId: string,
  input: {
    invoiceId: string;
    amount: number | string;
    method: string;
    reference?: string | null;
    receivedOn?: string | null;
    createdBy?: string;
  },
  techId?: string | null
): Promise<InvoiceDetailDto> {
  const invoiceId = requireUuidParam(input.invoiceId, "invoiceId is required");
  const method = parsePaymentMethod(input.method);
  if (!method) throw serviceClientError(400, "method is required (cash, check, card, ACH, financing, other)");
  const amount = parseMoneyAmount(input.amount);
  const sql = getSql();
  const payId = newServiceId();
  const receivedOn = ymd(input.receivedOn) || ymd(new Date()) || "1970-01-01";
  const createdBy = text(input.createdBy) || null;
  const payParams: unknown[] = [tenantId, invoiceId, amount, receivedOn, payId, method, text(input.reference) || null, createdBy];
  const payOwn = pushOwnJobExists("i", techId, payParams);
  const rows = await sql(
    "WITH u AS (\n UPDATE public.service_invoices i\n SET paid_total = i.paid_total + $3::numeric,\n status = CASE\n WHEN i.paid_total + $3::numeric >= i.total THEN 'paid'\n WHEN i.paid_total + $3::numeric <= 0 THEN 'unpaid'\n ELSE 'partial'\n END,\n paid_on = CASE WHEN i.paid_total + $3::numeric >= i.total THEN $4::date ELSE i.paid_on END,\n updated_at = now()\n WHERE " +
      serviceTenantSql("i", "$1") +
      " AND i.id = $2::uuid AND i.status <> 'void' AND i.voided_at IS NULL\n AND i.paid_total + $3::numeric <= i.total\n AND i.paid_total + $3::numeric >= 0" +
      payOwn +
      "\n RETURNING i.id, i.tenant_id\n)\n INSERT INTO public.service_payments (id, tenant_id, invoice_id, amount, method, reference, received_on, created_by)\n SELECT $5::uuid, u.tenant_id, u.id, $3::numeric, $6, $7, $4::date, $8\n FROM u\n RETURNING id",
    payParams
  );
  if (rows[0]) return getInvoice(tenantId, invoiceId, techId);
  const againParams: unknown[] = [tenantId, invoiceId];
  const againOwn = pushOwnJobExists("i", techId, againParams);
  const again = await sql(
    "SELECT i.id, i.status, i.total, i.paid_total FROM public.service_invoices i\n WHERE " +
      serviceTenantSql("i", "$1") +
      " AND i.id = $2::uuid" +
      againOwn +
      "\n LIMIT 1",
    againParams
  );
  if (!again[0]) throw serviceClientError(404, "Invoice not found");
  if (asInvoiceStatus(again[0].status) === "void") throw serviceClientError(400, "Invoice not found");
  const remaining = roundMoney(num(again[0].total) - num(again[0].paid_total));
  if (roundMoney(amount - remaining) > 0.009) {
    throw serviceClientError(400, "Payment exceeds remaining balance");
  }
  throw serviceClientError(409, "Invoice was updated by another request");
}

export async function jobInvoice(tenantId: string, jobId: string): Promise<InvoiceDetailDto | null> {
  const id = requireUuid(jobId, "Job not found");
  const sql = getSql();
  const rows = await sql(
    "SELECT i.id FROM public.service_invoices i\n WHERE " +
      serviceTenantSql("i", "$1") +
      " AND i.job_id = $2::uuid AND i.voided_at IS NULL\n ORDER BY i.number DESC LIMIT 1",
    [tenantId, id]
  );
  if (!rows[0]) return null;
  return getInvoice(tenantId, String(rows[0].id));
}

export { statusFromPaid };
