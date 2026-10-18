import { newId } from "../askSaved/ids";
import { todayEt } from "./dates";
import { mapInvoice } from "./invoices";
import { duePeriods } from "./period";
import { asInt, arTransaction, getArSql } from "./sql";
import { listActiveTemplates, sendGateForEmail } from "./templates";
import { MCUBED_AR_COUNTER_ID, type GenerateDueResult, type GenerateWouldCreate, type InvoiceRow } from "./types";

export type GenerateDueOptions = {
  dryRun?: boolean;
};

/**
 * Insert one due template invoice. Idempotent on (template_id, period_start).
 * Locks the template in its own statement, then claims an MCBI number only
 * when that period is missing. Generated email rows are held unless auto_send
 * and the recipient is allowlisted; otherwise pending. Does not send email.
 */
export async function insertDueTemplateInvoice(input: {
  templateId: string;
  tenantId: string | null;
  customerName: string;
  customerKey: string;
  amountCents: number;
  recipientEmail: string;
  invoiceDate: string;
  periodStart: string;
  periodEnd: string;
  createdBy?: string | null;
  autoSend?: boolean;
}): Promise<InvoiceRow | null> {
  const invoiceId = newId();
  const emailId = newId();
  const emailStatus =
    input.autoSend && sendGateForEmail(input.recipientEmail) === "allowed" ? "pending" : "held";
  const sql = getArSql();
  const results = await arTransaction([
    sql`
      SELECT id FROM public.mcubed_ar_templates
      WHERE id = ${input.templateId}::uuid
      FOR UPDATE
    `,
    sql`
      WITH existing AS (
        SELECT i.id
        FROM public.mcubed_ar_invoices i
        WHERE i.template_id = ${input.templateId}::uuid
          AND i.period_start = ${input.periodStart}::date
      ),
      claim AS (
        UPDATE public.mcubed_ar_invoice_counter
        SET next_no = next_no + 1
        WHERE id = ${MCUBED_AR_COUNTER_ID}::uuid
          AND NOT EXISTS (SELECT 1 FROM existing)
        RETURNING next_no - 1 AS claimed
      ),
      ins AS (
        INSERT INTO public.mcubed_ar_invoices (
          id, source, tenant_id, customer_name, customer_key, mcbi_number, external_inv_no,
          amount_cents, invoice_date, period_start, period_end, template_id, status,
          created_by, created_at
        )
        SELECT
          ${invoiceId}::uuid,
          'template',
          ${input.tenantId}::uuid,
          ${input.customerName},
          ${input.customerKey},
          'MCBI-' || lpad(claim.claimed::text, 6, '0'),
          NULL,
          ${input.amountCents}::bigint,
          ${input.invoiceDate}::date,
          ${input.periodStart}::date,
          ${input.periodEnd}::date,
          ${input.templateId}::uuid,
          'open',
          ${input.createdBy || null},
          now()
        FROM claim
        ON CONFLICT (template_id, period_start) DO NOTHING
        RETURNING id, source, tenant_id, customer_name, customer_key, mcbi_number, external_inv_no,
                  amount_cents, invoice_date, period_start, period_end, template_id, status,
                  paid_date, paid_ledger_id, created_by, created_at
      ),
      elog AS (
        INSERT INTO public.mcubed_ar_email_log (
          id, invoice_id, to_email, idempotency_key, status, attempts,
          delivery_status, delivery_checked_at, created_at
        )
        SELECT
          ${emailId}::uuid,
          ins.id,
          ${input.recipientEmail},
          ins.id::text,
          ${emailStatus},
          0,
          NULL,
          NULL,
          now()
        FROM ins
        RETURNING invoice_id, status, to_email
      )
      SELECT
        ins.*,
        elog.status AS email_status,
        NULL::text AS delivery_status,
        NULL::text AS resend_id,
        elog.to_email,
        NULL::timestamptz AS sent_at
      FROM ins
      LEFT JOIN elog ON elog.invoice_id = ins.id
    `,
  ]);
  const locked = results[0] || [];
  if (!locked[0]) return null;
  const rows = results[1] || [];
  if (!rows || !rows[0]) return null;
  return mapInvoice(rows[0]);
}

export async function generateDueInvoices(
  today: string = todayEt(),
  opts: GenerateDueOptions = {}
): Promise<GenerateDueResult> {
  const dryRun = !!opts.dryRun;
  const templates = await listActiveTemplates();
  const wouldCreate: GenerateWouldCreate[] = [];
  const created: InvoiceRow[] = [];
  const sql = getArSql();

  for (let t = 0; t < templates.length; t++) {
    const template = templates[t];
    if (!template.active) continue;
    const periods = duePeriods(template, today, {
      hasInvoices: !!template.lastInvoice,
      resumedAt: template.resumedAt,
      sincePeriodStart: template.lastInvoice ? template.lastInvoice.invoiceDate : null,
    });
    for (let p = 0; p < periods.length; p++) {
      const period = periods[p];
      const preview: GenerateWouldCreate = {
        templateId: template.id,
        customerName: template.customerName,
        recipientEmail: template.recipientEmail,
        amountCents: template.amountCents,
        periodStart: period.periodStart,
        periodEnd: period.periodEnd,
        invoiceDate: period.periodStart,
      };
      if (dryRun) {
        const existing = await sql`
          SELECT id FROM public.mcubed_ar_invoices
          WHERE template_id = ${template.id}::uuid AND period_start = ${period.periodStart}::date
          LIMIT 1
        `;
        if (!existing || !existing[0]) wouldCreate.push(preview);
        continue;
      }
      const inserted = await insertDueTemplateInvoice({
        templateId: template.id,
        tenantId: template.tenantId,
        customerName: template.customerName,
        customerKey: template.tenantId || template.customerName.trim().toLowerCase(),
        amountCents: template.amountCents,
        recipientEmail: template.recipientEmail,
        invoiceDate: period.periodStart,
        periodStart: period.periodStart,
        periodEnd: period.periodEnd,
        autoSend: template.autoSend,
      });
      if (inserted) {
        created.push(inserted);
        wouldCreate.push(preview);
      }
    }
  }

  return {
    today,
    dryRun,
    created,
    wouldCreate: dryRun
      ? wouldCreate
      : created.map(function (inv) {
          return {
            templateId: inv.templateId || "",
            customerName: inv.customerName,
            recipientEmail: "",
            amountCents: inv.amountCents,
            periodStart: inv.periodStart || inv.invoiceDate,
            periodEnd: inv.periodEnd || inv.invoiceDate,
            invoiceDate: inv.invoiceDate,
          };
        }),
  };
}

export async function readInvoiceCounter(): Promise<number> {
  const sql = getArSql();
  const rows = await sql`
    SELECT next_no FROM public.mcubed_ar_invoice_counter
    WHERE id = ${MCUBED_AR_COUNTER_ID}::uuid
    LIMIT 1
  `;
  return asInt(rows && rows[0] ? rows[0].next_no : 0);
}
