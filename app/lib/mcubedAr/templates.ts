import { newId } from "../askSaved/ids";
import { parseIsoParts, requireIsoDate } from "./dates";
import { ArHttpError } from "./errors";
import { nextRunDate } from "./period";
import { asInt, asIsoDay, asIsoStamp, asNullableText, asText, getArSql } from "./sql";
import {
  DEFAULT_AR_SEND_ALLOWLIST,
  type SendGate,
  type TemplateCycle,
  type TemplateLastInvoice,
  type TemplateRow,
} from "./types";

export type { TemplatePeriodInput } from "./period";
export { nextRunDate, periodDates } from "./period";

function requireCycle(raw: unknown): TemplateCycle {
  const cycle = asText(raw).toLowerCase();
  if (cycle === "monthly" || cycle === "quarterly") return cycle;
  throw new ArHttpError(400, "cycle must be monthly or quarterly");
}

function requireAmount(raw: unknown): number {
  const n = asInt(raw);
  if (!Number.isInteger(Number(raw)) && typeof raw !== "number" && typeof raw !== "bigint") {
    if (raw == null || String(raw).trim() === "") throw new ArHttpError(400, "amountCents is required");
  }
  if (!Number.isFinite(n) || n <= 0) throw new ArHttpError(400, "amountCents must be a positive integer");
  return n;
}

function requireEmail(raw: unknown): string {
  const email = asText(raw).toLowerCase();
  const at = email.indexOf("@");
  const dot = email.lastIndexOf(".");
  if (at <= 0 || dot <= at + 1 || dot === email.length - 1 || email.indexOf(" ") >= 0) {
    throw new ArHttpError(400, "recipientEmail is required");
  }
  return email;
}

function requireName(raw: unknown): string {
  const name = asText(raw);
  if (!name) throw new ArHttpError(400, "customerName is required");
  return name;
}

export function parseAllowlist(raw?: string | null): string[] {
  const text = String(raw == null ? "" : raw).trim();
  const source = text || DEFAULT_AR_SEND_ALLOWLIST;
  const parts = source.split(/[,;\s]+/);
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < parts.length; i++) {
    const email = parts[i].trim().toLowerCase();
    if (!email || seen[email]) continue;
    seen[email] = true;
    out.push(email);
  }
  return out;
}

export function sendGateForEmail(
  email: string,
  env: NodeJS.Dict<string> | undefined = typeof process !== "undefined" ? process.env : undefined
): SendGate {
  const allow = parseAllowlist(env ? env.MCUBED_AR_SEND_ALLOWLIST : "");
  return allow.indexOf(asText(email).toLowerCase()) >= 0 ? "allowed" : "held";
}

/**
 * Period starts from startDate through throughDate inclusive.
 * day = min(anchor_day, last day of month). period_end = next date - 1.
 */
function mapTemplate(
  row: Record<string, unknown>,
  extras?: { nextRunDate?: string | null; lastInvoice?: TemplateLastInvoice | null }
): TemplateRow {
  const email = asText(row.recipient_email || row.recipientEmail);
  return {
    id: asText(row.id),
    tenantId: asNullableText(row.tenant_id),
    customerName: asText(row.customer_name),
    cycle: asText(row.cycle) === "quarterly" ? "quarterly" : "monthly",
    amountCents: asInt(row.amount_cents),
    recipientEmail: email,
    startDate: asIsoDay(row.start_date),
    anchorDay: asInt(row.anchor_day),
    autoSend: !!(row.auto_send === true || row.auto_send === "t" || row.auto_send === "true"),
    active: row.active === false || row.active === "f" || row.active === "false" ? false : true,
    pausedAt: row.paused_at == null ? null : asIsoStamp(row.paused_at),
    nextRunDate: extras && extras.nextRunDate != null ? extras.nextRunDate : null,
    lastInvoice: extras && extras.lastInvoice ? extras.lastInvoice : null,
    sendGate: sendGateForEmail(email),
  };
}

export async function listTemplates(): Promise<TemplateRow[]> {
  const sql = getArSql();
  const [templates, invoices] = await Promise.all([
    sql`
      SELECT id, tenant_id, customer_name, cycle, amount_cents, recipient_email,
             start_date, anchor_day, auto_send, active, paused_at, created_by, created_at
      FROM public.mcubed_ar_templates
      ORDER BY customer_name, created_at
    `,
    sql`
      SELECT template_id, mcbi_number, external_inv_no, invoice_date, period_start
      FROM public.mcubed_ar_invoices
      WHERE source = 'template' AND template_id IS NOT NULL
      ORDER BY template_id, period_start DESC
    `,
  ]);
  const lastByTemplate: Record<string, TemplateLastInvoice> = {};
  const periodsByTemplate: Record<string, string[]> = {};
  for (let i = 0; i < invoices.length; i++) {
    const row = invoices[i];
    const tid = asText(row.template_id);
    if (!tid) continue;
    const period = asIsoDay(row.period_start);
    if (!periodsByTemplate[tid]) periodsByTemplate[tid] = [];
    if (period) periodsByTemplate[tid].push(period);
    if (!lastByTemplate[tid]) {
      const display = asText(row.mcbi_number) || asText(row.external_inv_no);
      lastByTemplate[tid] = {
        displayNumber: display,
        invoiceDate: asIsoDay(row.invoice_date),
      };
    }
  }
  const out: TemplateRow[] = [];
  for (let i = 0; i < templates.length; i++) {
    const mapped = mapTemplate(templates[i], {});
    mapped.nextRunDate = nextRunDate(mapped, periodsByTemplate[mapped.id] || []);
    mapped.lastInvoice = lastByTemplate[mapped.id] || null;
    out.push(mapped);
  }
  return out;
}

export async function getTemplate(id: string): Promise<TemplateRow | null> {
  const sql = getArSql();
  const rows = await sql`
    SELECT id, tenant_id, customer_name, cycle, amount_cents, recipient_email,
           start_date, anchor_day, auto_send, active, paused_at, created_by, created_at
    FROM public.mcubed_ar_templates
    WHERE id = ${id}::uuid
    LIMIT 1
  `;
  if (!rows || !rows[0]) return null;
  const mapped = mapTemplate(rows[0]);
  const periods = await sql`
    SELECT period_start, mcbi_number, external_inv_no, invoice_date
    FROM public.mcubed_ar_invoices
    WHERE template_id = ${id}::uuid
    ORDER BY period_start DESC
  `;
  const starts: string[] = [];
  for (let i = 0; i < periods.length; i++) starts.push(asIsoDay(periods[i].period_start));
  mapped.nextRunDate = nextRunDate(mapped, starts);
  if (periods[0]) {
    mapped.lastInvoice = {
      displayNumber: asText(periods[0].mcbi_number) || asText(periods[0].external_inv_no),
      invoiceDate: asIsoDay(periods[0].invoice_date),
    };
  }
  return mapped;
}

export async function createTemplate(input: {
  tenantId?: string | null;
  customerName: unknown;
  cycle: unknown;
  amountCents: unknown;
  recipientEmail: unknown;
  startDate: unknown;
  autoSend?: unknown;
  createdBy?: string | null;
}): Promise<TemplateRow> {
  const startDate = requireIsoDate(input.startDate, "startDate");
  const anchorDay = parseIsoParts(startDate).day;
  const id = newId();
  const tenantId = asNullableText(input.tenantId);
  const sql = getArSql();
  const rows = await sql`
    INSERT INTO public.mcubed_ar_templates (
      id, tenant_id, customer_name, cycle, amount_cents, recipient_email,
      start_date, anchor_day, auto_send, active, paused_at, created_by, created_at, updated_at
    )
    VALUES (
      ${id}::uuid, ${tenantId}::uuid, ${requireName(input.customerName)}, ${requireCycle(input.cycle)},
      ${requireAmount(input.amountCents)}::bigint, ${requireEmail(input.recipientEmail)},
      ${startDate}::date, ${anchorDay}::integer, ${!!input.autoSend}, true, NULL,
      ${asNullableText(input.createdBy)}, now(), now()
    )
    RETURNING id, tenant_id, customer_name, cycle, amount_cents, recipient_email,
              start_date, anchor_day, auto_send, active, paused_at, created_by, created_at
  `;
  const mapped = mapTemplate(rows[0] || { id, start_date: startDate, anchor_day: anchorDay, recipient_email: input.recipientEmail, customer_name: input.customerName, cycle: input.cycle, amount_cents: input.amountCents, auto_send: !!input.autoSend, active: true });
  mapped.nextRunDate = nextRunDate(mapped, []);
  return mapped;
}

export async function updateTemplate(
  id: string,
  patch: {
    tenantId?: string | null;
    customerName?: unknown;
    cycle?: unknown;
    amountCents?: unknown;
    recipientEmail?: unknown;
    startDate?: unknown;
    autoSend?: unknown;
    active?: unknown;
  }
): Promise<TemplateRow> {
  const existing = await getTemplate(id);
  if (!existing) throw new ArHttpError(404, "Template not found");
  const startDate =
    patch.startDate != null && String(patch.startDate).trim() !== ""
      ? requireIsoDate(patch.startDate, "startDate")
      : existing.startDate;
  const cycle = patch.cycle != null ? requireCycle(patch.cycle) : existing.cycle;
  const amountCents = patch.amountCents != null ? requireAmount(patch.amountCents) : existing.amountCents;
  const customerName = patch.customerName != null ? requireName(patch.customerName) : existing.customerName;
  const recipientEmail = patch.recipientEmail != null ? requireEmail(patch.recipientEmail) : existing.recipientEmail;
  const tenantId = patch.tenantId !== undefined ? asNullableText(patch.tenantId) : existing.tenantId;
  const autoSend = patch.autoSend != null ? !!patch.autoSend : existing.autoSend;
  const active = patch.active != null ? !!patch.active : existing.active;
  const anchorDay = parseIsoParts(startDate).day;
  const pausedAt = active ? null : existing.pausedAt || new Date().toISOString();
  const sql = getArSql();
  await sql`
    UPDATE public.mcubed_ar_templates
    SET tenant_id = ${tenantId}::uuid,
        customer_name = ${customerName},
        cycle = ${cycle},
        amount_cents = ${amountCents}::bigint,
        recipient_email = ${recipientEmail},
        start_date = ${startDate}::date,
        anchor_day = ${anchorDay}::integer,
        auto_send = ${autoSend},
        active = ${active},
        paused_at = ${pausedAt}::timestamptz,
        updated_at = now()
    WHERE id = ${id}::uuid
  `;
  const next = await getTemplate(id);
  if (!next) throw new ArHttpError(404, "Template not found");
  return next;
}

export async function listActiveTemplates(): Promise<TemplateRow[]> {
  const all = await listTemplates();
  const out: TemplateRow[] = [];
  for (let i = 0; i < all.length; i++) {
    if (all[i].active) out.push(all[i]);
  }
  return out;
}
