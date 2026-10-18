import { todayEt } from "./prA";
import {
  generateDueInvoices,
  sendGateForEmail,
  setMcubedArGenerateHooks,
  type GenerateWouldCreate,
  type InvoiceEmail,
  type InvoiceRow,
  type McubedArGenerateHooks,
  type TemplateRow,
} from "./prA";
import { evaluateSendGates, type GateEnv } from "./gates";
import { refreshDeliveryStatuses } from "./delivery";
import { sendClaimedEmail } from "./send";
import { createPostgresStore, type ArStore } from "./store";
import { HELD_CPO_LABEL, customerKeyFor, type ArEmailLog, type ArTemplate } from "./types";
import type { FetchLike } from "./mail";

export type DryRunResult = {
  today: string;
  wouldCreate: GenerateWouldCreate[];
  wouldSend: GenerateWouldCreate[];
  held: GenerateWouldCreate[];
};

export type ArRunResult = DryRunResult & {
  created: InvoiceRow[];
  sent: ArEmailLog[];
  heldEmails: ArEmailLog[];
  deliveryRefreshed: number;
};

function asTemplateRow(template: ArTemplate): TemplateRow {
  return {
    id: template.id,
    tenantId: template.tenant_id || null,
    customerName: template.customer_name,
    cycle: template.cycle,
    amountCents: template.amount_cents,
    recipientEmail: template.recipient_email,
    startDate: template.start_date,
    anchorDay: template.anchor_day,
    autoSend: template.auto_send,
    active: template.active,
    pausedAt: template.paused_at,
    nextRunDate: null,
    lastInvoice: null,
    sendGate: sendGateForEmail(template.recipient_email),
  };
}

function emailShape(toEmail: string, status: "pending" | "held"): InvoiceEmail {
  return {
    status: status,
    deliveryStatus: null,
    resendId: null,
    toEmail: toEmail,
    sentAt: null,
  };
}

function generateEmailStatus(template: ArTemplate, recipientEmail: string, env: GateEnv): "pending" | "held" {
  const allow = sendGateForEmail(recipientEmail, env);
  if (allow === "allowed" && template.auto_send) return "pending";
  return "held";
}

export function hooksFromStore(store: ArStore, env: GateEnv = process.env): McubedArGenerateHooks {
  return {
    async listActiveTemplates() {
      const rows = await store.listActiveTemplates();
      return rows.map(asTemplateRow);
    },
    async getTemplate(id: string) {
      const row = await store.findTemplate(id);
      return row ? asTemplateRow(row) : null;
    },
    async hasInvoice(templateId: string, periodStart: string) {
      return !!(await store.findInvoiceByPeriod(templateId, periodStart));
    },
    async insertDueTemplateInvoice(input) {
      const template = await store.findTemplate(input.templateId);
      if (!template) return null;
      const inserted = await store.insertInvoiceOnConflictDoNothing({
        template: template,
        period_start: input.periodStart,
        period_end: input.periodEnd,
        invoice_date: input.invoiceDate,
      });
      if (!inserted) return null;
      const status = generateEmailStatus(template, input.recipientEmail, env);
      await store.insertEmailLog({
        invoice_id: inserted.id,
        to_email: input.recipientEmail,
        status: status,
        error: status === "held" ? HELD_CPO_LABEL : null,
      });
      return {
        id: inserted.id,
        source: inserted.source,
        displayNumber: inserted.mcbi_number,
        mcbiNumber: inserted.mcbi_number,
        externalInvNo: inserted.external_inv_no,
        tenantId: inserted.tenant_id || null,
        customerName: inserted.customer_name,
        customerKey: inserted.customer_key || customerKeyFor(template),
        amountCents: inserted.amount_cents,
        invoiceDate: inserted.invoice_date,
        periodStart: inserted.period_start,
        periodEnd: inserted.period_end,
        templateId: inserted.template_id,
        status: inserted.status,
        paidDate: inserted.paid_date,
        paidLedgerId: inserted.paid_ledger_id,
        email: emailShape(input.recipientEmail, status),
      };
    },
  };
}

function splitWouldCreate(
  planned: GenerateWouldCreate[],
  templates: ArTemplate[],
  env: GateEnv
) {
  const byId: Record<string, ArTemplate> = {};
  for (let i = 0; i < templates.length; i++) byId[templates[i].id] = templates[i];
  const wouldSend: GenerateWouldCreate[] = [];
  const held: GenerateWouldCreate[] = [];
  for (let i = 0; i < planned.length; i++) {
    const row = planned[i];
    const template = byId[row.templateId];
    const gate = evaluateSendGates({
      env: env,
      template: template || { auto_send: true, recipient_email: row.recipientEmail },
      invoice: { source: "template" },
      recipientEmail: row.recipientEmail,
      explicit: false,
    });
    if (gate.send) wouldSend.push(row);
    else held.push(row);
  }
  return { wouldSend: wouldSend, held: held };
}

export async function sendPendingArEmails(opts: {
  store: ArStore;
  env?: GateEnv;
  fetchImpl?: FetchLike;
  now?: Date;
}) {
  const pending = await opts.store.listSendableEmails();
  const sent: ArEmailLog[] = [];
  const heldEmails: ArEmailLog[] = [];
  for (let i = 0; i < pending.length; i++) {
    const row = pending[i];
    const claimed = await opts.store.claimEmailLog(row.id);
    if (!claimed) continue;
    const invoice = await opts.store.findInvoice(claimed.invoice_id);
    if (!invoice) continue;
    const template = invoice.template_id ? await opts.store.findTemplate(invoice.template_id) : null;
    const gate = evaluateSendGates({
      env: opts.env || process.env,
      template: template,
      invoice: invoice,
      recipientEmail: claimed.to_email,
      explicit: false,
    });
    if (!gate.send) {
      const held = await opts.store.saveEmailLog({ ...claimed, status: "held", error: HELD_CPO_LABEL });
      heldEmails.push(held);
      continue;
    }
    const result = await sendClaimedEmail({
      store: opts.store,
      invoice: invoice,
      email: claimed,
      env: opts.env,
      fetchImpl: opts.fetchImpl,
      now: opts.now,
    });
    if (result.email.status === "sent") sent.push(result.email);
  }
  return { sent: sent, heldEmails: heldEmails };
}

export async function runMcubedAr(opts?: {
  dryRun?: boolean;
  now?: Date;
  store?: ArStore;
  env?: GateEnv;
  fetchImpl?: FetchLike;
}): Promise<ArRunResult> {
  const store = opts && opts.store ? opts.store : createPostgresStore();
  const today = todayEt(opts && opts.now ? opts.now : new Date());
  const env = (opts && opts.env) || process.env;
  setMcubedArGenerateHooks(hooksFromStore(store, env));
  try {
    const generated = await generateDueInvoices(today, { dryRun: !!(opts && opts.dryRun) });
    if (opts && opts.dryRun) {
      const templates = await store.listActiveTemplates();
      const split = splitWouldCreate(generated.wouldCreate, templates, env);
      return {
        today: generated.today,
        wouldCreate: generated.wouldCreate,
        wouldSend: split.wouldSend,
        held: split.held,
        created: [],
        sent: [],
        heldEmails: [],
        deliveryRefreshed: 0,
      };
    }
    const heldFromCreate: ArEmailLog[] = [];
    for (let i = 0; i < generated.created.length; i++) {
      const email = await store.findEmailByInvoice(generated.created[i].id);
      if (email && email.status === "held") heldFromCreate.push(email);
    }
    const sent = await sendPendingArEmails({
      store: store,
      env: env,
      fetchImpl: opts && opts.fetchImpl,
      now: opts && opts.now,
    });
    const delivery = await refreshDeliveryStatuses({
      store: store,
      env: env,
      fetchImpl: opts && opts.fetchImpl,
      now: opts && opts.now,
    });
    return {
      today: generated.today,
      wouldCreate: generated.wouldCreate,
      wouldSend: [],
      held: [],
      created: generated.created,
      sent: sent.sent,
      heldEmails: heldFromCreate.concat(sent.heldEmails),
      deliveryRefreshed: delivery.updated,
    };
  } finally {
    setMcubedArGenerateHooks(null);
  }
}

export async function dryRunPayload(opts?: { now?: Date; store?: ArStore; env?: GateEnv }): Promise<DryRunResult> {
  const result = await runMcubedAr({ dryRun: true, now: opts && opts.now, store: opts && opts.store, env: opts && opts.env });
  return {
    today: result.today,
    wouldCreate: result.wouldCreate,
    wouldSend: result.wouldSend,
    held: result.held,
  };
}

export { generateDueInvoices };
