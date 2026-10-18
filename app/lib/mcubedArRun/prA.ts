// TODO(PR A): replace with app/lib/mcubedAr/
// Thin shims matching #395 (1c0cd1a) index.ts. Re-export from app/lib/mcubedAr
// once that module lands. This PR did not merge #395's branch — A's admin
// routes + schema.sql would dirty the post-squash merge into B.
import { nyCalendarIso, parseExplicitIsoDay } from "../years";

export const MCUBED_AR_TZ = "America/New_York";
export const MCUBED_AR_COUNTER_ID = "00000000-0000-0000-0000-000000000001";
export const DEFAULT_AR_SEND_ALLOWLIST = "mike@nipseytech.com";

export type InvoiceSource = "manual" | "template";
export type InvoiceStatus = "open" | "paid" | "void";
export type TemplateCycle = "monthly" | "quarterly";
export type EmailSendStatus = "pending" | "sending" | "sent" | "held" | "failed";
export type EmailDeliveryStatus = "delivered" | "bounced" | "complained" | "failed";
export type SendGate = "allowed" | "held";

export type InvoiceEmail = {
  status: EmailSendStatus;
  deliveryStatus: EmailDeliveryStatus | null;
  resendId: string | null;
  toEmail: string;
  sentAt: string | null;
};

export type InvoiceRow = {
  id: string;
  source: InvoiceSource;
  displayNumber: string;
  mcbiNumber: string | null;
  externalInvNo: string | null;
  tenantId: string | null;
  customerName: string;
  customerKey: string;
  amountCents: number;
  invoiceDate: string;
  periodStart: string | null;
  periodEnd: string | null;
  templateId: string | null;
  status: InvoiceStatus;
  paidDate: string | null;
  paidLedgerId: string | null;
  email: InvoiceEmail | null;
};

export type TemplateLastInvoice = {
  displayNumber: string;
  invoiceDate: string;
};

export type TemplateRow = {
  id: string;
  tenantId: string | null;
  customerName: string;
  cycle: TemplateCycle;
  amountCents: number;
  recipientEmail: string;
  startDate: string;
  anchorDay: number;
  autoSend: boolean;
  active: boolean;
  pausedAt: string | null;
  nextRunDate: string | null;
  lastInvoice: TemplateLastInvoice | null;
  sendGate: SendGate;
};

export type PeriodRange = {
  periodStart: string;
  periodEnd: string;
};

export type TemplatePeriodInput = {
  cycle: TemplateCycle;
  startDate: string;
  anchorDay: number;
};

export type GenerateWouldCreate = {
  templateId: string;
  customerName: string;
  recipientEmail: string;
  amountCents: number;
  periodStart: string;
  periodEnd: string;
  invoiceDate: string;
};

export type GenerateDueResult = {
  today: string;
  dryRun: boolean;
  created: InvoiceRow[];
  wouldCreate: GenerateWouldCreate[];
};

export type GenerateDueOptions = {
  dryRun?: boolean;
};

export type ArSql = ((
  strings: TemplateStringsArray,
  ...values: unknown[]
) => Promise<Record<string, unknown>[]>) & {
  transaction?: (queries: unknown[] | ((txn: ArSql) => unknown[])) => Promise<unknown>;
};

export class ArHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "ArHttpError";
  }
}

export function isUniqueViolation(err: unknown): boolean {
  const rec = err && typeof err === "object" ? (err as { code?: unknown; message?: unknown; cause?: { code?: unknown } }) : null;
  const code = rec ? rec.code || (rec.cause && rec.cause.code) : "";
  if (String(code) === "23505") return true;
  const msg = String((rec && rec.message) || err || "").toLowerCase();
  return msg.indexOf("duplicate key") >= 0 || msg.indexOf("unique constraint") >= 0 || msg.indexOf("unique violation") >= 0;
}

function asText(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function asNullableText(value: unknown): string | null {
  const text = asText(value);
  return text ? text : null;
}

function asInt(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === "bigint") return Number(value);
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

function asIsoDay(value: unknown): string {
  if (value instanceof Date && !isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  const text = asText(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  return text;
}

function asIsoStamp(value: unknown): string {
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  return asText(value);
}

export function todayEt(now = new Date()): string {
  return nyCalendarIso(now);
}

export function requireIsoDate(raw: unknown, field: string): string {
  const iso = parseExplicitIsoDay(String(raw == null ? "" : raw));
  if (!iso) throw new ArHttpError(400, field + " must be YYYY-MM-DD");
  return iso;
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

export function parseIsoParts(iso: string): { year: number; month: number; day: number } {
  return {
    year: parseInt(iso.slice(0, 4), 10),
    month: parseInt(iso.slice(5, 7), 10),
    day: parseInt(iso.slice(8, 10), 10),
  };
}

export function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isoFromParts(year: number, month: number, day: number): string {
  const last = lastDayOfMonth(year, month);
  const use = day > last ? last : day;
  return year + "-" + pad2(month) + "-" + pad2(use);
}

export function addMonthsClamped(iso: string, months: number, anchorDay: number): string {
  const parts = parseIsoParts(iso);
  const idx = parts.year * 12 + (parts.month - 1) + months;
  const year = Math.floor(idx / 12);
  const month = (idx % 12) + 1;
  return isoFromParts(year, month, anchorDay);
}

export function addDaysIso(iso: string, days: number): string {
  const parts = parseIsoParts(iso);
  const d = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
}

export function cycleStep(cycle: TemplateCycle): number {
  return cycle === "quarterly" ? 3 : 1;
}

function clampAnchor(value: unknown, fallbackDay: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallbackDay;
  return Math.max(1, Math.min(31, Math.trunc(n)));
}

/** Period starts from startDate through throughDate inclusive. day = min(anchor_day, last day of month). */
export function periodDates(template: TemplatePeriodInput, throughDate: string): PeriodRange[] {
  const start = requireIsoDate(template.startDate, "startDate");
  const through = requireIsoDate(throughDate, "throughDate");
  const step = cycleStep(template.cycle);
  const anchor = clampAnchor(template.anchorDay, parseIsoParts(start).day);
  const out: PeriodRange[] = [];
  if (start > through) return out;
  let current = start;
  while (current <= through) {
    const next = addMonthsClamped(current, step, anchor);
    out.push({ periodStart: current, periodEnd: addDaysIso(next, -1) });
    current = next;
  }
  return out;
}

export function nextRunDate(template: TemplatePeriodInput, existingPeriodStarts: string[] = []): string {
  const start = requireIsoDate(template.startDate, "startDate");
  const step = cycleStep(template.cycle);
  const anchor = clampAnchor(template.anchorDay, parseIsoParts(start).day);
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < existingPeriodStarts.length; i++) {
    const key = String(existingPeriodStarts[i] || "").trim().slice(0, 10);
    if (key) seen[key] = true;
  }
  let current = start;
  for (let i = 0; i < 240; i++) {
    if (!seen[current]) return current;
    current = addMonthsClamped(current, step, anchor);
  }
  return current;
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

export function formatInvoiceNumber(n: number): string {
  const raw = Number.isFinite(n) ? Math.trunc(n) : 0;
  return "MCBI-" + String(Math.max(0, raw)).padStart(6, "0");
}

/** Claim the next MCBI number inside the caller's transaction (neon tagged template). */
export async function nextInvoiceNumber(tx: ArSql): Promise<string> {
  const rows = await tx`
    UPDATE public.mcubed_ar_invoice_counter
    SET next_no = next_no + 1
    WHERE id = ${MCUBED_AR_COUNTER_ID}::uuid
    RETURNING next_no - 1 AS claimed
  `;
  const claimed = rows && rows[0] ? Number(rows[0].claimed) : NaN;
  if (!Number.isFinite(claimed) || claimed < 1) {
    throw new Error("mcubed_ar_invoice_counter is missing or empty");
  }
  return formatInvoiceNumber(claimed);
}

export function customerKey(tenantId?: string | null, customerName?: string | null): string {
  const tid = asText(tenantId);
  if (tid) return tid;
  return asText(customerName).toLowerCase();
}

export function displayInvoiceNumber(row: { mcbi_number?: unknown; external_inv_no?: unknown; id?: unknown; mcbiNumber?: unknown; externalInvNo?: unknown }): string {
  return asText(row.mcbi_number || row.mcbiNumber) || asText(row.external_inv_no || row.externalInvNo) || asText(row.id);
}

function mapEmail(row: Record<string, unknown>): InvoiceEmail | null {
  const status = asText(row.email_status || row.status);
  const toEmail = asText(row.to_email || row.toEmail);
  if (!status && !toEmail && row.email_status == null && row.to_email == null) return null;
  if (!status && !toEmail) return null;
  const delivery = asNullableText(row.delivery_status || row.deliveryStatus);
  return {
    status: (status || "pending") as EmailSendStatus,
    deliveryStatus: delivery as EmailDeliveryStatus | null,
    resendId: asNullableText(row.resend_id || row.resendId),
    toEmail: toEmail,
    sentAt: row.sent_at == null && row.sentAt == null ? null : asIsoStamp(row.sent_at || row.sentAt),
  };
}

export function mapInvoice(row: Record<string, unknown>, email?: InvoiceEmail | null): InvoiceRow {
  const source = asText(row.source) === "template" ? "template" : "manual";
  const joinedEmail =
    email !== undefined
      ? email
      : row.email_status != null || row.to_email != null || row.email
        ? mapEmail((row.email as Record<string, unknown>) || row)
        : null;
  return {
    id: asText(row.id),
    source: source as InvoiceSource,
    displayNumber: displayInvoiceNumber(row),
    mcbiNumber: asNullableText(row.mcbi_number || row.mcbiNumber),
    externalInvNo: asNullableText(row.external_inv_no || row.externalInvNo),
    tenantId: asNullableText(row.tenant_id || row.tenantId),
    customerName: asText(row.customer_name || row.customerName),
    customerKey: asText(row.customer_key || row.customerKey),
    amountCents: asInt(row.amount_cents != null ? row.amount_cents : row.amountCents),
    invoiceDate: asIsoDay(row.invoice_date || row.invoiceDate),
    periodStart: row.period_start == null && row.periodStart == null ? null : asIsoDay(row.period_start || row.periodStart),
    periodEnd: row.period_end == null && row.periodEnd == null ? null : asIsoDay(row.period_end || row.periodEnd),
    templateId: asNullableText(row.template_id || row.templateId),
    status: asText(row.status || "open") as InvoiceStatus,
    paidDate: row.paid_date == null && row.paidDate == null ? null : asIsoDay(row.paid_date || row.paidDate),
    paidLedgerId: asNullableText(row.paid_ledger_id || row.paidLedgerId),
    email: joinedEmail,
  };
}

export type InsertDueTemplateInvoiceInput = {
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
};

export type McubedArGenerateHooks = {
  listActiveTemplates(): Promise<TemplateRow[]>;
  listTemplates?(): Promise<TemplateRow[]>;
  getTemplate?(id: string): Promise<TemplateRow | null>;
  listInvoices?(filters?: { status?: string | null; source?: string | null; customer?: string | null }): Promise<InvoiceRow[]>;
  getInvoice?(id: string): Promise<InvoiceRow | null>;
  hasInvoice(templateId: string, periodStart: string): Promise<boolean>;
  insertDueTemplateInvoice(input: InsertDueTemplateInvoiceInput): Promise<InvoiceRow | null>;
};

let generateHooks: McubedArGenerateHooks | null = null;

export function setMcubedArGenerateHooks(hooks: McubedArGenerateHooks | null) {
  generateHooks = hooks;
}

function requireHooks(): McubedArGenerateHooks {
  if (!generateHooks) {
    throw new Error("mcubedAr generate hooks are not bound");
  }
  return generateHooks;
}

export async function insertDueTemplateInvoice(input: InsertDueTemplateInvoiceInput): Promise<InvoiceRow | null> {
  return requireHooks().insertDueTemplateInvoice(input);
}

export async function generateDueInvoices(
  today: string = todayEt(),
  opts: GenerateDueOptions = {}
): Promise<GenerateDueResult> {
  const dryRun = !!opts.dryRun;
  const hooks = requireHooks();
  const templates = await hooks.listActiveTemplates();
  const wouldCreate: GenerateWouldCreate[] = [];
  const created: InvoiceRow[] = [];

  for (let t = 0; t < templates.length; t++) {
    const template = templates[t];
    const periods = periodDates(template, today);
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
        const existing = await hooks.hasInvoice(template.id, period.periodStart);
        if (!existing) wouldCreate.push(preview);
        continue;
      }
      const inserted = await hooks.insertDueTemplateInvoice({
        templateId: template.id,
        tenantId: template.tenantId,
        customerName: template.customerName,
        customerKey: customerKey(template.tenantId, template.customerName),
        amountCents: template.amountCents,
        recipientEmail: template.recipientEmail,
        invoiceDate: period.periodStart,
        periodStart: period.periodStart,
        periodEnd: period.periodEnd,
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

export async function listActiveTemplates(): Promise<TemplateRow[]> {
  return requireHooks().listActiveTemplates();
}

export async function listTemplates(): Promise<TemplateRow[]> {
  const hooks = requireHooks();
  if (hooks.listTemplates) return hooks.listTemplates();
  return hooks.listActiveTemplates();
}

export async function getTemplate(id: string): Promise<TemplateRow | null> {
  const hooks = requireHooks();
  if (hooks.getTemplate) return hooks.getTemplate(id);
  const all = await hooks.listActiveTemplates();
  for (let i = 0; i < all.length; i++) {
    if (all[i].id === id) return all[i];
  }
  return null;
}

export async function listInvoices(filters?: {
  status?: string | null;
  source?: string | null;
  customer?: string | null;
}): Promise<InvoiceRow[]> {
  const hooks = requireHooks();
  if (hooks.listInvoices) return hooks.listInvoices(filters);
  return [];
}

export async function getInvoice(id: string): Promise<InvoiceRow | null> {
  const hooks = requireHooks();
  if (hooks.getInvoice) return hooks.getInvoice(id);
  return null;
}

export function terminalDeliveryStatus(raw: string | null | undefined): EmailDeliveryStatus | null {
  const key = String(raw || "").trim().toLowerCase();
  if (key === "delivered" || key === "bounced" || key === "complained" || key === "failed") return key;
  return null;
}
