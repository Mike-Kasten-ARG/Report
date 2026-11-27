/**
 * AskMike Service invoices + manual payments (stream D).
 * Invoice lines come from the sold option's server-side snapshot.
 */

import { invoiceFromSnappedLines, roundMoney, snappedLinesFromStored } from "./pricing";
import { serviceClientError } from "./db";
import type { InvoiceStatus } from "./types";
import {
  PAYMENT_METHOD_LABEL,
  parsePaymentMethod,
  type InvoiceDetailDto,
  type InvoiceLineDto,
  type InvoiceListRow,
  type PaymentDto,
} from "./dView";
import { getEstimate, loadSettings } from "./estimatesStore";
import { getSql, iso, newServiceId, nextNumber, num, text, ymd } from "./dSql";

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

export async function listInvoices(tenantId: string, jobId?: string | null): Promise<InvoiceListRow[]> {
  const sql = getSql();
  const rows = jobId
    ? await sql("SELECT i.id, i.number, i.job_id, i.customer_id, i.invoice_date, i.total, i.paid_total, i.status,\n j.number AS job_number, c.name AS customer_name\n FROM public.service_invoices i\n JOIN public.service_customers c ON c.id = i.customer_id AND c.tenant_id = i.tenant_id\n LEFT JOIN public.service_jobs j ON j.id = i.job_id AND j.tenant_id = i.tenant_id\n WHERE i.tenant_id = $1::uuid AND i.job_id = $2::uuid AND i.voided_at IS NULL\n ORDER BY i.number DESC", [tenantId, jobId])
    : await sql("SELECT i.id, i.number, i.job_id, i.customer_id, i.invoice_date, i.total, i.paid_total, i.status,\n j.number AS job_number, c.name AS customer_name\n FROM public.service_invoices i\n JOIN public.service_customers c ON c.id = i.customer_id AND c.tenant_id = i.tenant_id\n LEFT JOIN public.service_jobs j ON j.id = i.job_id AND j.tenant_id = i.tenant_id\n WHERE i.tenant_id = $1::uuid AND i.voided_at IS NULL\n ORDER BY i.number DESC", [tenantId]);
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
    };
  });
}

export async function getInvoice(tenantId: string, invoiceId: string): Promise<InvoiceDetailDto> {
  const sql = getSql();
  const rows = await sql("SELECT i.*, j.number AS job_number, c.name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,\n loc.address, loc.city, e.number AS estimate_number, e.signed_by\n FROM public.service_invoices i\n JOIN public.service_customers c ON c.id = i.customer_id AND c.tenant_id = i.tenant_id\n LEFT JOIN public.service_jobs j ON j.id = i.job_id AND j.tenant_id = i.tenant_id\n LEFT JOIN public.service_locations loc ON loc.id = i.location_id AND loc.tenant_id = i.tenant_id\n LEFT JOIN public.service_estimates e ON e.id = i.estimate_id AND e.tenant_id = i.tenant_id\n WHERE i.tenant_id = $1::uuid AND i.id = $2::uuid\n LIMIT 1", [tenantId, invoiceId]);
  if (!rows[0]) throw serviceClientError(404, "Invoice not found");
  const i = rows[0];
  const lineRows = await sql("SELECT * FROM public.service_invoice_lines\n WHERE tenant_id = $1::uuid AND invoice_id = $2::uuid\n ORDER BY sort_order, id", [tenantId, invoiceId]);
  const payRows = await sql("SELECT * FROM public.service_payments\n WHERE tenant_id = $1::uuid AND invoice_id = $2::uuid AND voided_at IS NULL\n ORDER BY received_on, created_at", [tenantId, invoiceId]);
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
    lines: lines,
    payments: payments,
    company: company,
  };
}

export async function createInvoiceFromSoldEstimate(
  tenantId: string,
  input: { estimateId: string; createdBy?: string; invoiceDate?: string | null }
): Promise<InvoiceDetailDto> {
  const estimateId = text(input.estimateId);
  if (!estimateId) throw serviceClientError(400, "estimateId is required");
  const estimate = await getEstimate(tenantId, estimateId);
  if (estimate.status !== "sold" || !estimate.soldOptionId) {
    throw serviceClientError(400, "Estimate is not sold");
  }
  const sql = getSql();
  const existing = await sql("SELECT id FROM public.service_invoices\n WHERE tenant_id = $1::uuid AND estimate_id = $2::uuid AND voided_at IS NULL\n LIMIT 1", [tenantId, estimateId]);
  if (existing[0]) return getInvoice(tenantId, String(existing[0].id));
  const sold = estimate.options.find(function (o) {
    return o.id === estimate.soldOptionId;
  });
  if (!sold) throw serviceClientError(400, "sold option is required");
  const settings = await loadSettings(tenantId);
  const draft = invoiceFromSnappedLines(
    snappedLinesFromStored(
      sold.lines.map(function (line) {
        return {
          kind: line.kind,
          mode: line.mode,
          snapTitle: line.snapTitle,
          snapDetail: line.snapDetail,
          snapPrice: line.snapPrice,
          snapCost: line.snapCost,
          snapMaterials: line.snapMaterials,
          snapHours: line.snapHours,
        };
      })
    ),
    sold.discountPct,
    settings.taxRate
  );
  const drafts = draft.lines;
  const id = newServiceId();
  const number = await nextNumber(sql, tenantId, "invoice");
  const invoiceDate = ymd(input.invoiceDate) || ymd(new Date()) || "1970-01-01";
  const job = estimate.job;
  if (!job) throw serviceClientError(404, "Job not found");
  await sql("INSERT INTO public.service_invoices (\n id, tenant_id, number, job_id, customer_id, location_id, estimate_id, option_name,\n invoice_date, status, subtotal, taxable, tax_rate, tax, total, paid_total, created_by\n ) VALUES (\n $1::uuid, $2::uuid, $3, $4::uuid, $5::uuid,\n $6::uuid, $7::uuid, $8, $9::date, $10,\n $11, $12, $13,\n $14, $15, $16, $17\n )", [id, tenantId, number, estimate.jobId, job.customerId, job.locationId, estimateId, sold.name, invoiceDate, "unpaid", roundMoney(draft.subtotal), roundMoney(draft.taxable), settings.taxRate, roundMoney(draft.tax), roundMoney(draft.total), 0, text(input.createdBy) || null]);
  for (let i = 0; i < drafts.length; i++) {
    const lineId = newServiceId();
    await sql("INSERT INTO public.service_invoice_lines (id, tenant_id, invoice_id, description, qty, amount, taxable, sort_order)\n VALUES (\n $1::uuid, $2::uuid, $3::uuid, $4, $5,\n $6, $7, $8\n )", [lineId, tenantId, id, drafts[i].description, drafts[i].qty, roundMoney(drafts[i].amount), roundMoney(drafts[i].taxable), drafts[i].sortOrder]);
  }
  await sql("UPDATE public.service_jobs\n SET status = $1, updated_at = now()\n WHERE tenant_id = $2::uuid AND id = $3::uuid\n AND status IN ('done','working','dispatched','scheduled')", ["invoiced", tenantId, estimate.jobId]);
  return getInvoice(tenantId, id);
}

export async function recordPayment(
  tenantId: string,
  input: {
    invoiceId: string;
    amount: number;
    method: string;
    reference?: string | null;
    receivedOn?: string | null;
    createdBy?: string;
  }
): Promise<InvoiceDetailDto> {
  const invoiceId = text(input.invoiceId);
  if (!invoiceId) throw serviceClientError(400, "invoiceId is required");
  const method = parsePaymentMethod(input.method);
  if (!method) throw serviceClientError(400, "method is required (cash, check, card, ACH, financing, other)");
  const amount = Number(input.amount);
  if (!isFinite(amount) || amount === 0) throw serviceClientError(400, "amount must be a non-zero number");
  const invoice = await getInvoice(tenantId, invoiceId);
  if (invoice.status === "void") throw serviceClientError(400, "Invoice not found");
  const remaining = roundMoney(invoice.balance);
  if (amount > 0 && roundMoney(amount - remaining) > 0.009) {
    throw serviceClientError(400, "Payment exceeds remaining balance");
  }
  const sql = getSql();
  const id = newServiceId();
  const receivedOn = ymd(input.receivedOn) || ymd(new Date()) || "1970-01-01";
  await sql("INSERT INTO public.service_payments (id, tenant_id, invoice_id, amount, method, reference, received_on, created_by)\n VALUES (\n $1::uuid, $2::uuid, $3::uuid, $4, $5,\n $6, $7::date, $8\n )", [id, tenantId, invoiceId, roundMoney(amount), method, text(input.reference) || null, receivedOn, text(input.createdBy) || null]);
  const paidTotal = roundMoney(invoice.paidTotal + amount);
  const status = statusFromPaid(invoice.total, paidTotal, invoice.status);
  const paidOn = status === "paid" ? receivedOn : invoice.paidOn;
  await sql("UPDATE public.service_invoices\n SET paid_total = $1, status = $2, paid_on = $3::date, updated_at = now()\n WHERE tenant_id = $4::uuid AND id = $5::uuid", [paidTotal, status, paidOn, tenantId, invoiceId]);
  return getInvoice(tenantId, invoiceId);
}

export async function jobInvoice(tenantId: string, jobId: string): Promise<InvoiceDetailDto | null> {
  const sql = getSql();
  const rows = await sql("SELECT id FROM public.service_invoices\n WHERE tenant_id = $1::uuid AND job_id = $2::uuid AND voided_at IS NULL\n ORDER BY number DESC LIMIT 1", [tenantId, jobId]);
  if (!rows[0]) return null;
  return getInvoice(tenantId, String(rows[0].id));
}
