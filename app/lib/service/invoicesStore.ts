/**
 * AskMike Service invoices + manual payments (stream D).
 * Invoice lines come from the sold option's server-side snapshot.
 */

import {
  invoiceDocTotals,
  invoiceLinesFromOption,
  parsePaymentMethod,
  PAYMENT_METHOD_LABEL,
  roundMoney,
  serviceClientError,
  type InvoiceDetailDto,
  type InvoiceLineDto,
  type InvoiceListRow,
  type InvoiceStatus,
  type PaymentDto,
} from "./_d_contract_shims";
import { getEstimate, loadSettings } from "./estimatesStore";
import { getServiceSql, iso, newServiceId, nextNumber, num, text, ymd } from "./_d_server";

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
  const sql = getServiceSql();
  const rows = jobId
    ? await sql`
        SELECT i.id, i.number, i.job_id, i.customer_id, i.invoice_date, i.total, i.paid_total, i.status,
               j.number AS job_number, c.name AS customer_name
        FROM public.service_invoices i
        JOIN public.service_customers c ON c.id = i.customer_id AND c.tenant_id = i.tenant_id
        LEFT JOIN public.service_jobs j ON j.id = i.job_id AND j.tenant_id = i.tenant_id
        WHERE i.tenant_id = ${tenantId}::uuid AND i.job_id = ${jobId}::uuid AND i.voided_at IS NULL
        ORDER BY i.number DESC
      `
    : await sql`
        SELECT i.id, i.number, i.job_id, i.customer_id, i.invoice_date, i.total, i.paid_total, i.status,
               j.number AS job_number, c.name AS customer_name
        FROM public.service_invoices i
        JOIN public.service_customers c ON c.id = i.customer_id AND c.tenant_id = i.tenant_id
        LEFT JOIN public.service_jobs j ON j.id = i.job_id AND j.tenant_id = i.tenant_id
        WHERE i.tenant_id = ${tenantId}::uuid AND i.voided_at IS NULL
        ORDER BY i.number DESC
      `;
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
  const sql = getServiceSql();
  const rows = await sql`
    SELECT i.*, j.number AS job_number, c.name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,
           loc.address, loc.city, e.number AS estimate_number, e.signed_by
    FROM public.service_invoices i
    JOIN public.service_customers c ON c.id = i.customer_id AND c.tenant_id = i.tenant_id
    LEFT JOIN public.service_jobs j ON j.id = i.job_id AND j.tenant_id = i.tenant_id
    LEFT JOIN public.service_locations loc ON loc.id = i.location_id AND loc.tenant_id = i.tenant_id
    LEFT JOIN public.service_estimates e ON e.id = i.estimate_id AND e.tenant_id = i.tenant_id
    WHERE i.tenant_id = ${tenantId}::uuid AND i.id = ${invoiceId}::uuid
    LIMIT 1
  `;
  if (!rows[0]) throw serviceClientError(404, "Invoice not found");
  const i = rows[0];
  const lineRows = await sql`
    SELECT * FROM public.service_invoice_lines
    WHERE tenant_id = ${tenantId}::uuid AND invoice_id = ${invoiceId}::uuid
    ORDER BY sort_order, id
  `;
  const payRows = await sql`
    SELECT * FROM public.service_payments
    WHERE tenant_id = ${tenantId}::uuid AND invoice_id = ${invoiceId}::uuid AND voided_at IS NULL
    ORDER BY received_on, created_at
  `;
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
  const sql = getServiceSql();
  const existing = await sql`
    SELECT id FROM public.service_invoices
    WHERE tenant_id = ${tenantId}::uuid AND estimate_id = ${estimateId}::uuid AND voided_at IS NULL
    LIMIT 1
  `;
  if (existing[0]) return getInvoice(tenantId, String(existing[0].id));
  const sold = estimate.options.find(function (o) {
    return o.id === estimate.soldOptionId;
  });
  if (!sold) throw serviceClientError(400, "sold option is required");
  const settings = await loadSettings(tenantId);
  const drafts = invoiceLinesFromOption(
    {
      name: sold.name,
      discountPct: sold.discountPct,
      lines: sold.lines.map(function (line) {
        return {
          kind: line.kind,
          modelId: line.modelId,
          partId: line.partId,
          serviceId: line.serviceId,
          mode: line.mode,
          parts: line.parts,
          qty: line.qty,
          snapPrice: line.snapPrice,
          snapMaterials: line.snapMaterials,
          snapTitle: line.snapTitle,
          snapDetail: line.snapDetail || undefined,
        };
      }),
    },
    { parts: {}, models: {}, services: {}, bom: {} },
    settings,
    true
  );
  const totals = invoiceDocTotals(drafts, settings.taxRate);
  const id = newServiceId();
  const number = await nextNumber(tenantId, "invoice");
  const invoiceDate = ymd(input.invoiceDate) || ymd(new Date()) || "1970-01-01";
  const job = estimate.job;
  if (!job) throw serviceClientError(404, "Job not found");
  await sql`
    INSERT INTO public.service_invoices (
      id, tenant_id, number, job_id, customer_id, location_id, estimate_id, option_name,
      invoice_date, status, subtotal, taxable, tax_rate, tax, total, paid_total, created_by
    ) VALUES (
      ${id}::uuid, ${tenantId}::uuid, ${number}, ${estimate.jobId}::uuid, ${job.customerId}::uuid,
      ${job.locationId}::uuid, ${estimateId}::uuid, ${sold.name}, ${invoiceDate}::date, ${"unpaid"},
      ${roundMoney(totals.subtotal)}, ${roundMoney(totals.taxable)}, ${settings.taxRate},
      ${roundMoney(totals.tax)}, ${roundMoney(totals.total)}, ${0}, ${text(input.createdBy) || null}
    )
  `;
  for (let i = 0; i < drafts.length; i++) {
    const lineId = newServiceId();
    await sql`
      INSERT INTO public.service_invoice_lines (id, tenant_id, invoice_id, description, qty, amount, taxable, sort_order)
      VALUES (
        ${lineId}::uuid, ${tenantId}::uuid, ${id}::uuid, ${drafts[i].description}, ${drafts[i].qty},
        ${roundMoney(drafts[i].amount)}, ${roundMoney(drafts[i].taxable)}, ${i}
      )
    `;
  }
  await sql`
    UPDATE public.service_jobs
    SET status = ${"invoiced"}, updated_at = now()
    WHERE tenant_id = ${tenantId}::uuid AND id = ${estimate.jobId}::uuid
      AND status IN ('done','working','dispatched','scheduled')
  `;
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
  if (!method) throw serviceClientError(400, "method is required (cash, check, card-external, ACH, financing)");
  const amount = Number(input.amount);
  if (!isFinite(amount) || amount === 0) throw serviceClientError(400, "amount must be a non-zero number");
  const invoice = await getInvoice(tenantId, invoiceId);
  if (invoice.status === "void") throw serviceClientError(400, "Invoice not found");
  const remaining = roundMoney(invoice.balance);
  if (amount > 0 && roundMoney(amount - remaining) > 0.009) {
    throw serviceClientError(400, "Payment exceeds remaining balance");
  }
  const sql = getServiceSql();
  const id = newServiceId();
  const receivedOn = ymd(input.receivedOn) || ymd(new Date()) || "1970-01-01";
  await sql`
    INSERT INTO public.service_payments (id, tenant_id, invoice_id, amount, method, reference, received_on, created_by)
    VALUES (
      ${id}::uuid, ${tenantId}::uuid, ${invoiceId}::uuid, ${roundMoney(amount)}, ${method},
      ${text(input.reference) || null}, ${receivedOn}::date, ${text(input.createdBy) || null}
    )
  `;
  const paidTotal = roundMoney(invoice.paidTotal + amount);
  const status = statusFromPaid(invoice.total, paidTotal, invoice.status);
  const paidOn = status === "paid" ? receivedOn : invoice.paidOn;
  await sql`
    UPDATE public.service_invoices
    SET paid_total = ${paidTotal}, status = ${status}, paid_on = ${paidOn}::date, updated_at = now()
    WHERE tenant_id = ${tenantId}::uuid AND id = ${invoiceId}::uuid
  `;
  return getInvoice(tenantId, invoiceId);
}

export async function jobInvoice(tenantId: string, jobId: string): Promise<InvoiceDetailDto | null> {
  const sql = getServiceSql();
  const rows = await sql`
    SELECT id FROM public.service_invoices
    WHERE tenant_id = ${tenantId}::uuid AND job_id = ${jobId}::uuid AND voided_at IS NULL
    ORDER BY number DESC LIMIT 1
  `;
  if (!rows[0]) return null;
  return getInvoice(tenantId, String(rows[0].id));
}
