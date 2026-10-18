import { newId } from "../askSaved/ids";
import { requireIsoOrToday } from "./ledger";
import { ArHttpError, isUniqueViolation } from "./errors";
import { asInt, asIsoDay, asIsoStamp, asNullableText, asText, getArSql } from "./sql";
import type {
  ArActor,
  EmailDeliveryStatus,
  EmailSendStatus,
  InvoiceEmail,
  InvoiceRow,
  InvoiceSource,
  InvoiceStatus,
} from "./types";

export function customerKey(tenantId?: string | null, customerName?: string | null): string {
  const tid = asText(tenantId);
  if (tid) return tid;
  return asText(customerName).toLowerCase();
}

export function displayInvoiceNumber(row: { mcbi_number?: unknown; external_inv_no?: unknown; id?: unknown }): string {
  return asText(row.mcbi_number) || asText(row.external_inv_no) || asText(row.id);
}

function mapEmail(row: Record<string, unknown>): InvoiceEmail | null {
  const status = asText(row.email_status || row.status);
  const toEmail = asText(row.to_email);
  if (!status && !toEmail && row.email_status == null && row.to_email == null) return null;
  if (!status && !toEmail) return null;
  const delivery = asNullableText(row.delivery_status);
  return {
    status: (status || "pending") as EmailSendStatus,
    deliveryStatus: delivery as EmailDeliveryStatus | null,
    resendId: asNullableText(row.resend_id),
    toEmail: toEmail,
    sentAt: row.sent_at == null ? null : asIsoStamp(row.sent_at),
  };
}

export function mapInvoice(row: Record<string, unknown>, email?: InvoiceEmail | null): InvoiceRow {
  const source = asText(row.source) === "template" ? "template" : "manual";
  const joinedEmail =
    email !== undefined
      ? email
      : row.email_status != null || row.to_email != null
        ? mapEmail(row)
        : null;
  return {
    id: asText(row.id),
    source: source as InvoiceSource,
    displayNumber: displayInvoiceNumber(row),
    mcbiNumber: asNullableText(row.mcbi_number),
    externalInvNo: asNullableText(row.external_inv_no),
    tenantId: asNullableText(row.tenant_id),
    customerName: asText(row.customer_name),
    customerKey: asText(row.customer_key),
    amountCents: asInt(row.amount_cents),
    invoiceDate: asIsoDay(row.invoice_date),
    periodStart: row.period_start == null ? null : asIsoDay(row.period_start),
    periodEnd: row.period_end == null ? null : asIsoDay(row.period_end),
    templateId: asNullableText(row.template_id),
    status: asText(row.status) as InvoiceStatus,
    paidDate: row.paid_date == null ? null : asIsoDay(row.paid_date),
    paidLedgerId: asNullableText(row.paid_ledger_id),
    email: joinedEmail,
  };
}

export async function listInvoices(filters?: {
  status?: string | null;
  source?: string | null;
  customer?: string | null;
}): Promise<InvoiceRow[]> {
  const status = asText(filters && filters.status).toLowerCase();
  const source = asText(filters && filters.source).toLowerCase();
  const customer = asText(filters && filters.customer).toLowerCase();
  const sql = getArSql();
  const rows = await sql`
    SELECT
      i.id, i.source, i.tenant_id, i.customer_name, i.customer_key, i.mcbi_number,
      i.external_inv_no, i.amount_cents, i.invoice_date, i.period_start, i.period_end,
      i.template_id, i.status, i.paid_date, i.paid_ledger_id, i.created_by, i.created_at,
      e.status AS email_status, e.delivery_status, e.resend_id, e.to_email, e.sent_at
    FROM public.mcubed_ar_invoices i
    LEFT JOIN public.mcubed_ar_email_log e ON e.invoice_id = i.id
    ORDER BY i.invoice_date DESC, i.created_at DESC
  `;
  const out: InvoiceRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const mapped = mapInvoice(rows[i]);
    if (status && mapped.status !== status) continue;
    if (source && mapped.source !== source) continue;
    if (customer) {
      const hay = (mapped.customerName + " " + mapped.customerKey + " " + mapped.displayNumber).toLowerCase();
      if (hay.indexOf(customer) < 0) continue;
    }
    out.push(mapped);
  }
  return out;
}

export async function getInvoice(id: string): Promise<InvoiceRow | null> {
  const sql = getArSql();
  const rows = await sql`
    SELECT
      i.id, i.source, i.tenant_id, i.customer_name, i.customer_key, i.mcbi_number,
      i.external_inv_no, i.amount_cents, i.invoice_date, i.period_start, i.period_end,
      i.template_id, i.status, i.paid_date, i.paid_ledger_id, i.created_by, i.created_at,
      e.status AS email_status, e.delivery_status, e.resend_id, e.to_email, e.sent_at
    FROM public.mcubed_ar_invoices i
    LEFT JOIN public.mcubed_ar_email_log e ON e.invoice_id = i.id
    WHERE i.id = ${id}::uuid
    LIMIT 1
  `;
  if (!rows || !rows[0]) return null;
  return mapInvoice(rows[0]);
}

export async function createManualInvoice(
  input: {
    tenantId?: unknown;
    customerName: unknown;
    externalInvNo: unknown;
    amountCents: unknown;
    invoiceDate?: unknown;
  },
  actor: ArActor
): Promise<InvoiceRow> {
  const customerName = asText(input.customerName);
  if (!customerName) throw new ArHttpError(400, "customerName is required");
  const externalInvNo = asText(input.externalInvNo);
  if (!externalInvNo) throw new ArHttpError(400, "externalInvNo is required");
  const amountCents = asInt(input.amountCents);
  if (!Number.isFinite(Number(input.amountCents)) || amountCents <= 0) {
    throw new ArHttpError(400, "amountCents must be a positive integer");
  }
  const tenantId = asNullableText(input.tenantId);
  const key = customerKey(tenantId, customerName);
  const invoiceDate = requireIsoOrToday(input.invoiceDate, "invoiceDate");
  const id = newId();
  const sql = getArSql();
  try {
    const rows = await sql`
      INSERT INTO public.mcubed_ar_invoices (
        id, source, tenant_id, customer_name, customer_key, mcbi_number, external_inv_no,
        amount_cents, invoice_date, period_start, period_end, template_id, status,
        created_by, created_at
      )
      VALUES (
        ${id}::uuid, 'manual', ${tenantId}::uuid, ${customerName}, ${key}, NULL, ${externalInvNo},
        ${amountCents}::bigint, ${invoiceDate}::date, NULL, NULL, NULL, 'open',
        ${actor.userId}, now()
      )
      RETURNING id, source, tenant_id, customer_name, customer_key, mcbi_number, external_inv_no,
                amount_cents, invoice_date, period_start, period_end, template_id, status,
                paid_date, paid_ledger_id, created_by, created_at
    `;
    return mapInvoice(rows[0] || { id, source: "manual", customer_name: customerName, customer_key: key, external_inv_no: externalInvNo, amount_cents: amountCents, invoice_date: invoiceDate, status: "open" }, null);
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new ArHttpError(409, "Duplicate external invoice number for this customer");
    }
    throw err;
  }
}

async function currentBalance(): Promise<number> {
  const sql = getArSql();
  const rows = await sql`
    SELECT COALESCE(SUM(amount_cents), 0)::bigint AS balance_cents
    FROM public.mcubed_ar_ledger
  `;
  return asInt(rows && rows[0] ? rows[0].balance_cents : 0);
}

export async function markInvoicePaid(
  id: string,
  input: { paidDate?: unknown },
  actor: ArActor
): Promise<{ invoice: InvoiceRow; balanceCents: number }> {
  const invoiceId = asText(id);
  if (!invoiceId) throw new ArHttpError(400, "id is required");
  const existing = await getInvoice(invoiceId);
  if (!existing) throw new ArHttpError(404, "Invoice not found");
  if (existing.status !== "open") throw new ArHttpError(409, "Invoice is not open");
  const paidDate = requireIsoOrToday(input.paidDate, "paidDate");
  const ledgerId = newId();
  const sql = getArSql();
  const rows = await sql`
    WITH current AS (
      SELECT * FROM public.mcubed_ar_invoices
      WHERE id = ${invoiceId}::uuid AND status = 'open'
    ),
    led AS (
      INSERT INTO public.mcubed_ar_ledger (
        id, entry_type, amount_cents, ref_table, ref_id, effective_date, memo, created_by, created_at
      )
      SELECT
        ${ledgerId}::uuid,
        'invoice_paid',
        current.amount_cents,
        'mcubed_ar_invoices',
        current.id,
        ${paidDate}::date,
        'Invoice paid ' || COALESCE(current.mcbi_number, current.external_inv_no, current.id::text),
        ${actor.userId},
        now()
      FROM current
      RETURNING id
    ),
    upd AS (
      UPDATE public.mcubed_ar_invoices i
      SET status = 'paid',
          paid_date = ${paidDate}::date,
          paid_ledger_id = led.id
      FROM current, led
      WHERE i.id = current.id
      RETURNING i.id, i.source, i.tenant_id, i.customer_name, i.customer_key, i.mcbi_number,
                i.external_inv_no, i.amount_cents, i.invoice_date, i.period_start, i.period_end,
                i.template_id, i.status, i.paid_date, i.paid_ledger_id, i.created_by, i.created_at
    )
    SELECT * FROM upd
  `;
  if (!rows || !rows[0]) throw new ArHttpError(409, "Invoice is not open");
  const invoice = await getInvoice(invoiceId);
  return { invoice: invoice || mapInvoice(rows[0]), balanceCents: await currentBalance() };
}

export async function undoInvoicePaid(
  id: string,
  actor: ArActor
): Promise<{ invoice: InvoiceRow; balanceCents: number }> {
  const invoiceId = asText(id);
  if (!invoiceId) throw new ArHttpError(400, "id is required");
  const existing = await getInvoice(invoiceId);
  if (!existing) throw new ArHttpError(404, "Invoice not found");
  if (existing.status !== "paid") throw new ArHttpError(409, "Invoice is not paid");
  const ledgerId = newId();
  const sql = getArSql();
  const rows = await sql`
    WITH current AS (
      SELECT * FROM public.mcubed_ar_invoices
      WHERE id = ${invoiceId}::uuid AND status = 'paid'
    ),
    led AS (
      INSERT INTO public.mcubed_ar_ledger (
        id, entry_type, amount_cents, ref_table, ref_id, effective_date, memo, created_by, created_at
      )
      SELECT
        ${ledgerId}::uuid,
        'invoice_unpaid',
        -current.amount_cents,
        'mcubed_ar_invoices',
        current.id,
        COALESCE(current.paid_date, current.invoice_date),
        'Invoice unpaid ' || COALESCE(current.mcbi_number, current.external_inv_no, current.id::text),
        ${actor.userId},
        now()
      FROM current
      RETURNING id
    ),
    upd AS (
      UPDATE public.mcubed_ar_invoices i
      SET status = 'open',
          paid_date = NULL,
          paid_ledger_id = NULL
      FROM current, led
      WHERE i.id = current.id
      RETURNING i.id
    )
    SELECT * FROM upd
  `;
  if (!rows || !rows[0]) throw new ArHttpError(409, "Invoice is not paid");
  const invoice = await getInvoice(invoiceId);
  if (!invoice) throw new ArHttpError(404, "Invoice not found");
  return { invoice, balanceCents: await currentBalance() };
}

export async function voidInvoice(id: string, input: { reason?: unknown }): Promise<InvoiceRow> {
  const invoiceId = asText(id);
  if (!invoiceId) throw new ArHttpError(400, "id is required");
  const reason = asText(input.reason);
  if (!reason) throw new ArHttpError(400, "reason is required");
  const existing = await getInvoice(invoiceId);
  if (!existing) throw new ArHttpError(404, "Invoice not found");
  if (existing.status === "paid") throw new ArHttpError(409, "Unpay the invoice before voiding");
  if (existing.status !== "open") throw new ArHttpError(409, "Invoice is not open");
  const sql = getArSql();
  const rows = await sql`
    UPDATE public.mcubed_ar_invoices
    SET status = 'void'
    WHERE id = ${invoiceId}::uuid AND status = 'open'
    RETURNING id
  `;
  if (!rows || !rows[0]) throw new ArHttpError(409, "Invoice is not open");
  const invoice = await getInvoice(invoiceId);
  if (!invoice) throw new ArHttpError(404, "Invoice not found");
  return invoice;
}

export async function countEmailLogForInvoice(invoiceId: string): Promise<number> {
  const sql = getArSql();
  const rows = await sql`
    SELECT COUNT(*)::bigint AS n
    FROM public.mcubed_ar_email_log
    WHERE invoice_id = ${invoiceId}::uuid
  `;
  return asInt(rows && rows[0] ? rows[0].n : 0);
}
