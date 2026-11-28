import { createHash } from "node:crypto";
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
export const INVOICE_EMAIL_THROTTLE_WINDOW = "15 minutes";
export const INVOICE_EMAIL_TENANT_LIMIT = 10;

const UUID_V5_DNS = "6ba7b810-9dad-11d1-80b4-00c04fd430c8";

export function serviceUuidV5(name: string, namespace = UUID_V5_DNS): string {
  const ns = Buffer.from(namespace.replace(/-/g, ""), "hex");
  const hash = createHash("sha1").update(ns).update(name, "utf8").digest();
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20, 32)].join("-");
}

export function nightlyErpClaimId(tenantId: string, night: string, template = ERP_NIGHTLY_TEMPLATE): string {
  return serviceUuidV5(tenantId + "|" + template + "|" + night);
}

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
  if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(s) || s.length > 200) return null;
  return s;
}

export function utcNight(now = new Date()): string {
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

/** Deterministic PK claim for one UTC night. ON CONFLICT (id) needs no extra unique index. */
export async function claimNightlyErpSend(tenantId: string, toAddress: string, night = utcNight()): Promise<string | null> {
  const sql = getSql();
  const id = nightlyErpClaimId(tenantId, night);
  const inserted = await sql(
    "INSERT INTO public.service_notifications (id, tenant_id, channel, template, to_address, status, sent_at)\n VALUES ($1::uuid, $2::uuid, 'email', $3, $4, 'queued', NULL)\n ON CONFLICT (id) DO NOTHING\n RETURNING id",
    [id, tenantId, ERP_NIGHTLY_TEMPLATE, toAddress]
  );
  if (inserted[0]) return String(inserted[0].id);
  const existing = await sql(
    "SELECT n.status FROM public.service_notifications n\n WHERE n.id = $1::uuid AND n.tenant_id = $2::uuid AND n.template = $3",
    [id, tenantId, ERP_NIGHTLY_TEMPLATE]
  );
  // N-E2: no JSON/meta column for a lease token (HARD STOP on DDL). Never steal a
  // live queued row — a hung send() would double-send. Warn and leave it.
  if (existing[0] && text(existing[0].status) === "queued") {
    console.warn(
      "[service/invoice-erp-email] in-flight queued claim left in place tenant=" + tenantId + " night=" + night
    );
    return null; // lock:nightly-stale-no-reclaim
  }
  const retried = await sql(
    "UPDATE public.service_notifications n\n SET status = 'queued', error = NULL, sent_at = NULL\n WHERE n.id = $1::uuid AND n.tenant_id = $2::uuid AND n.template = $3 AND n.status = 'failed' AND n.sent_at IS NULL\n RETURNING n.id",
    [id, tenantId, ERP_NIGHTLY_TEMPLATE]
  );
  return retried[0] ? String(retried[0].id) : null;
}

export async function finishNightlyClaim(
  tenantId: string,
  id: string,
  status: string,
  error?: string | null
): Promise<boolean> {
  const sql = getSql();
  const rows = await sql(
    "UPDATE public.service_notifications SET status = $2, error = $3, sent_at = CASE WHEN $2 = 'sent' THEN clock_timestamp() ELSE NULL END\n WHERE id = $1::uuid AND tenant_id = $4::uuid AND status = 'queued' -- lock:nightly-finish\n RETURNING id",
    [id, status, error || null, tenantId]
  );
  return Boolean(rows[0]);
}

/** N-E1: one queued row per invoice in the throttle window. Advisory lock + INSERT…SELECT. */
export async function claimInvoiceEmailSend(tenantId: string, invoiceId: string, toAddress: string): Promise<string> {
  const sql = getSql();
  const inserted = await sql(
    "WITH lock AS (\n SELECT pg_advisory_xact_lock(hashtext($1::text), hashtext($2::text))\n),\n ins AS (\n INSERT INTO public.service_notifications (tenant_id, invoice_id, channel, template, to_address, status)\n SELECT $1::uuid, inv_own.id, 'email', $3, $4, 'queued'\n FROM lock\n JOIN public.service_invoices inv_own ON inv_own.id = $2::uuid AND inv_own.tenant_id = $1::uuid -- lock:invoice-email-tenant\n WHERE NOT EXISTS (\n SELECT 1 FROM public.service_notifications n\n WHERE " +
      serviceTenantSql("n", "$1") +
      " AND n.invoice_id = $2::uuid AND n.channel = 'email' AND n.template = $3\n AND n.status IN ('queued','sent') AND n.created_at > now() - interval '" +
      INVOICE_EMAIL_THROTTLE_WINDOW +
      "' -- lock:invoice-email\n )\n AND (\n SELECT count(*) FROM public.service_notifications n\n WHERE " +
      serviceTenantSql("n", "$1") +
      " AND n.channel = 'email' AND n.template = $3\n AND n.status IN ('queued','sent') AND n.created_at > now() - interval '" +
      INVOICE_EMAIL_THROTTLE_WINDOW +
      "'\n ) < $5 -- lock:invoice-email-cap\n RETURNING id\n)\n SELECT id FROM ins",
    [tenantId, invoiceId, INVOICE_EMAIL_TEMPLATE, toAddress, INVOICE_EMAIL_TENANT_LIMIT]
  );
  if (inserted[0]) return String(inserted[0].id);
  const owned = await sql(
    "SELECT i.id FROM public.service_invoices i\n WHERE " +
      serviceTenantSql("i", "$1") +
      " AND i.id = $2::uuid\n LIMIT 1",
    [tenantId, invoiceId]
  );
  if (!owned[0]) throw serviceClientError(404, "Invoice not found");
  const recent = await sql(
    "SELECT count(*) n FROM public.service_notifications n\n WHERE " +
      serviceTenantSql("n", "$1") +
      " AND n.invoice_id = $2::uuid AND n.channel = 'email' AND n.template = $3\n AND n.status IN ('queued','sent') AND n.created_at > now() - interval '" +
      INVOICE_EMAIL_THROTTLE_WINDOW +
      "'",
    [tenantId, invoiceId, INVOICE_EMAIL_TEMPLATE]
  );
  if (Number(recent[0] && recent[0].n) > 0) {
    throw serviceClientError(409, "Invoice emailed too recently");
  }
  throw serviceClientError(409, "Too many invoice emails");
}

export async function emailInvoiceCsv(
  tenantId: string,
  invoiceId: string,
  toEmail: unknown,
  techId?: string | null
): Promise<{ invoice: InvoiceDetailDto } & ServiceMailResult> {
  const invoice = await getInvoice(tenantId, invoiceId, techId);
  if (invoice.status === "void") throw serviceClientError(400, "Invoice is void");
  const to = asEmailAddress(toEmail);
  if (!to) throw serviceClientError(400, "A valid To email is required");
  const claimId = await claimInvoiceEmailSend(tenantId, invoice.id, to);
  const csv = invoiceDetailToCsv(invoice);
  const filename = "INV-" + invoice.number + ".csv";
  const result = await sendServiceMail({
    to: [to],
    subject: "Invoice INV-" + invoice.number + " from " + (invoice.company.companyName || "AskMike Service"),
    text: "Invoice INV-" + invoice.number + " is attached as CSV.",
    html: "<p>Invoice INV-" + invoice.number + " is attached as CSV.</p>",
    attachments: [{ filename: filename, content: Buffer.from(csv, "utf8"), contentType: "text/csv" }],
  });
  await finishNightlyClaim(tenantId, claimId, result.sent ? "sent" : "failed", result.sent ? null : result.error);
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
    await finishNightlyClaim(tenantId, claimId, "skipped", null);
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
    await finishNightlyClaim(tenantId, claimId, "failed", result.error);
    return {
      tenantId: tenantId,
      sent: false,
      invoiceCount: invoiceCount,
      error: result.error,
      reason: result.configured ? "send_failed" : "not_configured",
    };
  }
  await finishNightlyClaim(tenantId, claimId, "sent", null);
  return { tenantId: tenantId, sent: true, invoiceCount: invoiceCount };
}

export async function emailPendingErpInvoicesNightly(now = new Date()): Promise<NightlyErpEmailResult> {
  const night = utcNight(now);
  if (!getServiceMailer().configured()) {
    return { ok: true, configured: false, night: night, tenants: [] };
  }
  const sql = getSql();
  const tenants = await sql(
    "SELECT DISTINCT i.tenant_id FROM public.service_invoices i\n JOIN public.service_tenant_access a ON a.tenant_id = i.tenant_id AND a.enabled IS TRUE\n WHERE i.voided_at IS NULL AND i.status <> 'void' AND (i.external_ref IS NULL OR btrim(i.external_ref) = '')",
    []
  );
  const out: NightlyErpEmailResult["tenants"] = [];
  for (let i = 0; i < tenants.length; i++) {
    out.push(await emailPendingErpInvoicesForTenant(String(tenants[i].tenant_id), night));
  }
  return { ok: true, configured: true, night: night, tenants: out };
}
