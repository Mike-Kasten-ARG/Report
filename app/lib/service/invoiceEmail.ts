import { serviceClientError, serviceTenantSql } from "./db";
import {
  csvBool,
  csvMoney,
  csvQty,
  invoiceCsv,
  type InvoiceCsvRow,
} from "./invoiceCsv";
import { getInvoice } from "./invoicesStore";
import { loadSettings } from "./estimatesStore";
import { getServiceMailer, sendServiceMail, type ServiceMailResult } from "./serviceMail";
import { getSql, num, text, ymd } from "./dSql";
import { invoicePendingSync, type InvoiceDetailDto } from "./dView";
import type { InvoiceStatus } from "./types";

export const ERP_NIGHTLY_TEMPLATE = "invoice-erp-nightly";
export const INVOICE_EMAIL_TEMPLATE = "invoice-csv";

export type PendingErpInvoiceRow = {
  id: string;
  number: number;
  invoiceDate: string;
  status: InvoiceStatus;
  customerName: string;
  customerEmail: string | null;
  jobNumber: number | null;
  estimateNumber: number | null;
  optionName: string | null;
  subtotal: number;
  taxRate: number;
  tax: number;
  total: number;
  paidTotal: number;
  balance: number;
  pendingSync: boolean;
  lineDescription: string;
  qty: number;
  lineAmount: number;
  lineTaxable: number;
};

function asInvoiceStatus(value: unknown): InvoiceStatus {
  const raw = String(value || "");
  if (raw === "draft" || raw === "partial" || raw === "paid" || raw === "void" || raw === "unpaid") return raw;
  return "unpaid";
}

export function asEmailAddress(value: unknown): string | null {
  const s = String(value == null ? "" : value).trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) || s.length > 200) return null;
  return s;
}

function utcNight(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function pendingRowToCsv(row: PendingErpInvoiceRow): InvoiceCsvRow {
  return {
    invoice_number: String(row.number),
    invoice_date: row.invoiceDate,
    status: row.status,
    customer_name: row.customerName,
    customer_email: row.customerEmail || "",
    job_number: row.jobNumber == null ? "" : String(row.jobNumber),
    estimate_number: row.estimateNumber == null ? "" : String(row.estimateNumber),
    option_name: row.optionName || "",
    line_description: row.lineDescription,
    qty: csvQty(row.qty),
    line_amount: csvMoney(row.lineAmount),
    line_taxable: csvMoney(row.lineTaxable),
    subtotal: csvMoney(row.subtotal),
    tax_rate: csvMoney(row.taxRate),
    tax: csvMoney(row.tax),
    total: csvMoney(row.total),
    paid_total: csvMoney(row.paidTotal),
    balance: csvMoney(row.balance),
    pending_sync: csvBool(row.pendingSync),
  };
}

export function invoiceDetailToCsv(invoice: InvoiceDetailDto): string {
  const lines = invoice.lines.length
    ? invoice.lines
    : [{ description: "", qty: 0, amount: 0, taxable: 0 }];
  const rows: InvoiceCsvRow[] = lines.map(function (line) {
    return {
      invoice_number: String(invoice.number),
      invoice_date: invoice.invoiceDate,
      status: invoice.status,
      customer_name: invoice.customerName,
      customer_email: invoice.customerEmail || "",
      job_number: invoice.jobNumber == null ? "" : String(invoice.jobNumber),
      estimate_number: invoice.estimateNumber == null ? "" : String(invoice.estimateNumber),
      option_name: invoice.optionName || "",
      line_description: line.description,
      qty: csvQty(line.qty),
      line_amount: csvMoney(line.amount),
      line_taxable: csvMoney(line.taxable),
      subtotal: csvMoney(invoice.subtotal),
      tax_rate: csvMoney(invoice.taxRate),
      tax: csvMoney(invoice.tax),
      total: csvMoney(invoice.total),
      paid_total: csvMoney(invoice.paidTotal),
      balance: csvMoney(invoice.balance),
      pending_sync: csvBool(invoice.pendingSync),
    };
  });
  return invoiceCsv(rows);
}

export async function listPendingErpInvoiceRows(tenantId: string): Promise<PendingErpInvoiceRow[]> {
  const sql = getSql();
  const rows = await sql(
    "SELECT i.id, i.number, i.invoice_date, i.status, i.subtotal, i.tax_rate, i.tax, i.total, i.paid_total, i.external_ref,\n i.option_name,\n c.name AS customer_name, c.email AS customer_email,\n j.number AS job_number, e.number AS estimate_number,\n l.description AS line_description, l.qty AS line_qty, l.amount AS line_amount, l.taxable AS line_taxable, l.sort_order\n FROM public.service_invoices i\n JOIN public.service_customers c ON c.id = i.customer_id AND c.tenant_id = i.tenant_id\n LEFT JOIN public.service_jobs j ON j.id = i.job_id AND j.tenant_id = i.tenant_id\n LEFT JOIN public.service_estimates e ON e.id = i.estimate_id AND e.tenant_id = i.tenant_id\n LEFT JOIN public.service_invoice_lines l ON l.invoice_id = i.id AND l.tenant_id = i.tenant_id\n WHERE " +
      serviceTenantSql("i", "$1") +
      " AND i.voided_at IS NULL AND i.status <> 'void' AND (i.external_ref IS NULL OR btrim(i.external_ref) = '')\n ORDER BY i.number, l.sort_order, l.id",
    [tenantId]
  );
  return rows.map(function (r) {
    const status = asInvoiceStatus(r.status);
    const total = num(r.total);
    const paid = num(r.paid_total);
    return {
      id: String(r.id),
      number: num(r.number),
      invoiceDate: ymd(r.invoice_date) || "",
      status: status,
      customerName: text(r.customer_name),
      customerEmail: text(r.customer_email) || null,
      jobNumber: r.job_number == null ? null : num(r.job_number),
      estimateNumber: r.estimate_number == null ? null : num(r.estimate_number),
      optionName: text(r.option_name) || null,
      subtotal: num(r.subtotal),
      taxRate: num(r.tax_rate),
      tax: num(r.tax),
      total: total,
      paidTotal: paid,
      balance: Math.round((total - paid) * 100) / 100,
      pendingSync: invoicePendingSync(status, r.external_ref),
      lineDescription: text(r.line_description),
      qty: num(r.line_qty, 1),
      lineAmount: num(r.line_amount),
      lineTaxable: num(r.line_taxable),
    };
  });
}

export function pendingRowsToCsv(rows: PendingErpInvoiceRow[]): string {
  return invoiceCsv(rows.map(pendingRowToCsv));
}

async function insertNotification(input: {
  tenantId: string;
  invoiceId?: string | null;
  template: string;
  toAddress: string;
  status: string;
  error?: string | null;
}): Promise<string | null> {
  const sql = getSql();
  const rows = await sql(
    "INSERT INTO public.service_notifications (tenant_id, invoice_id, channel, template, to_address, status, error, sent_at)\n VALUES ($1::uuid, $2::uuid, 'email', $3, $4, $5, $6, CASE WHEN $5 = 'sent' THEN now() ELSE NULL END)\n RETURNING id",
    [input.tenantId, input.invoiceId || null, input.template, input.toAddress, input.status, input.error || null]
  );
  return rows[0] ? String(rows[0].id) : null;
}

/** Single-statement claim for one UTC night. 0 rows → already sent. */
export async function claimNightlyErpSend(tenantId: string, toAddress: string, night = utcNight()): Promise<string | null> {
  const sql = getSql();
  const rows = await sql(
    "INSERT INTO public.service_notifications (tenant_id, channel, template, to_address, status, sent_at)\n SELECT $1::uuid, 'email', $2, $3, 'queued', now()\n WHERE NOT EXISTS (\n SELECT 1 FROM public.service_notifications n\n WHERE n.tenant_id = $1::uuid AND n.template = $2 AND n.channel = 'email'\n AND n.created_at::date = $4::date\n )\n RETURNING id",
    [tenantId, ERP_NIGHTLY_TEMPLATE, toAddress, night]
  );
  return rows[0] ? String(rows[0].id) : null;
}

async function finishNightlyClaim(id: string, status: string, error?: string | null): Promise<void> {
  const sql = getSql();
  await sql(
    "UPDATE public.service_notifications SET status = $2, error = $3, sent_at = CASE WHEN $2 = 'sent' THEN now() ELSE sent_at END\n WHERE id = $1::uuid",
    [id, status, error || null]
  );
}

export async function emailInvoiceCsv(
  tenantId: string,
  invoiceId: string,
  toEmail: unknown
): Promise<{ invoice: InvoiceDetailDto } & ServiceMailResult> {
  const invoice = await getInvoice(tenantId, invoiceId);
  const to = asEmailAddress(toEmail);
  if (!to) throw serviceClientError(400, "A valid To email is required");
  const csv = invoiceDetailToCsv(invoice);
  const filename = "INV-" + invoice.number + ".csv";
  const result = await sendServiceMail({
    to: [to],
    subject: "Invoice INV-" + invoice.number + " from " + (invoice.company.companyName || "AskMike Service"),
    text: "Invoice INV-" + invoice.number + " is attached as CSV.",
    html: "<p>Invoice INV-" + invoice.number + " is attached as CSV.</p>",
    attachments: [{ filename: filename, content: Buffer.from(csv, "utf8"), contentType: "text/csv" }],
  });
  await insertNotification({
    tenantId: tenantId,
    invoiceId: invoice.id,
    template: INVOICE_EMAIL_TEMPLATE,
    toAddress: to,
    status: result.sent ? "sent" : "failed",
    error: result.sent ? null : result.error,
  });
  return { invoice: invoice, ...result };
}

export type NightlyErpEmailResult = {
  ok: true;
  configured: boolean;
  night: string;
  tenants: {
    tenantId: string;
    sent: boolean;
    skipped?: boolean;
    reason?: string;
    invoiceCount?: number;
    error?: string;
  }[];
};

export async function emailPendingErpInvoicesForTenant(
  tenantId: string,
  night = utcNight()
): Promise<NightlyErpEmailResult["tenants"][0]> {
  const settings = await loadSettings(tenantId);
  const to = asEmailAddress(settings.companyEmail);
  if (!to) {
    return { tenantId: tenantId, sent: false, skipped: true, reason: "no_accounting_address" };
  }
  const claimId = await claimNightlyErpSend(tenantId, to, night);
  if (!claimId) {
    return { tenantId: tenantId, sent: false, skipped: true, reason: "already_sent" };
  }
  const rows = await listPendingErpInvoiceRows(tenantId);
  if (!rows.length) {
    await finishNightlyClaim(claimId, "sent", null);
    return { tenantId: tenantId, sent: false, skipped: true, reason: "none_pending", invoiceCount: 0 };
  }
  const ids: Record<string, boolean> = {};
  for (let i = 0; i < rows.length; i++) ids[rows[i].id] = true;
  const invoiceCount = Object.keys(ids).length;
  const csv = pendingRowsToCsv(rows);
  const result = await sendServiceMail({
    to: [to],
    subject: "Pending ERP invoices " + night + " (" + invoiceCount + ")",
    text: invoiceCount + " invoice(s) still pending ERP sync. CSV attached.",
    html: "<p>" + invoiceCount + " invoice(s) still pending ERP sync. CSV attached.</p>",
    attachments: [
      {
        filename: "pending-erp-invoices-" + night + ".csv",
        content: Buffer.from(csv, "utf8"),
        contentType: "text/csv",
      },
    ],
  });
  if (!result.sent) {
    await finishNightlyClaim(claimId, "failed", result.error);
    return {
      tenantId: tenantId,
      sent: false,
      invoiceCount: invoiceCount,
      error: result.error,
      reason: result.configured ? "send_failed" : "not_configured",
    };
  }
  await finishNightlyClaim(claimId, "sent", null);
  return { tenantId: tenantId, sent: true, invoiceCount: invoiceCount };
}

export async function emailPendingErpInvoicesNightly(now = new Date()): Promise<NightlyErpEmailResult> {
  const night = utcNight(now);
  if (!getServiceMailer().configured()) {
    return { ok: true, configured: false, night: night, tenants: [] };
  }
  const sql = getSql();
  const tenants = await sql(
    "SELECT DISTINCT i.tenant_id FROM public.service_invoices i\n WHERE i.voided_at IS NULL AND i.status <> 'void' AND (i.external_ref IS NULL OR btrim(i.external_ref) = '')",
    []
  );
  const out: NightlyErpEmailResult["tenants"] = [];
  for (let i = 0; i < tenants.length; i++) {
    out.push(await emailPendingErpInvoicesForTenant(String(tenants[i].tenant_id), night));
  }
  return { ok: true, configured: true, night: night, tenants: out };
}
