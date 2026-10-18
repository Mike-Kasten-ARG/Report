import { todayEt } from "./clock";
import { evaluateSendGates, type GateEnv } from "./gates";
import { refreshDeliveryStatuses } from "./delivery";
import { periodDates } from "./prA";
import { sendClaimedEmail } from "./send";
import { createPostgresStore, type ArStore } from "./store";
import {
  HELD_CPO_LABEL,
  type ArEmailLog,
  type ArInvoice,
  type PlannedInvoice,
  customerKeyFor,
} from "./types";
import type { FetchLike } from "./mail";

export type DryRunResult = {
  today: string;
  wouldCreate: PlannedInvoice[];
  wouldSend: PlannedInvoice[];
  held: PlannedInvoice[];
};

export type ArRunResult = DryRunResult & {
  created: ArInvoice[];
  sent: ArEmailLog[];
  heldEmails: ArEmailLog[];
  deliveryRefreshed: number;
};

function splitByGates(planned: PlannedInvoice[], env: GateEnv, templates: Awaited<ReturnType<ArStore["listActiveTemplates"]>>) {
  const byId: Record<string, (typeof templates)[number]> = {};
  for (let i = 0; i < templates.length; i++) byId[templates[i].id] = templates[i];
  const wouldSend: PlannedInvoice[] = [];
  const held: PlannedInvoice[] = [];
  for (let i = 0; i < planned.length; i++) {
    const row = planned[i];
    const gate = evaluateSendGates({
      env: env,
      template: byId[row.template_id] || { auto_send: row.auto_send, recipient_email: row.recipient_email },
      invoice: { source: "template" },
      recipientEmail: row.recipient_email,
      explicit: false,
    });
    if (gate.send) wouldSend.push(row);
    else held.push(row);
  }
  return { wouldSend: wouldSend, held: held };
}

export async function previewMcubedArRun(opts: {
  store: ArStore;
  today: string;
  env?: GateEnv;
}): Promise<DryRunResult> {
  const templates = await opts.store.listActiveTemplates();
  const planned: PlannedInvoice[] = [];
  for (let i = 0; i < templates.length; i++) {
    const template = templates[i];
    const periods = periodDates(template, opts.today);
    for (let p = 0; p < periods.length; p++) {
      const period = periods[p];
      const existing = await opts.store.findInvoiceByPeriod(template.id, period.period_start);
      if (existing) continue;
      planned.push({
        template_id: template.id,
        tenant_id: template.tenant_id,
        customer_name: template.customer_name,
        customer_key: customerKeyFor(template),
        amount_cents: template.amount_cents,
        invoice_date: period.period_start,
        period_start: period.period_start,
        period_end: period.period_end,
        recipient_email: template.recipient_email,
        auto_send: template.auto_send,
      });
    }
  }
  const split = splitByGates(planned, opts.env || process.env, templates);
  return {
    today: opts.today,
    wouldCreate: planned,
    wouldSend: split.wouldSend,
    held: split.held,
  };
}

export async function generateDueInvoices(opts: {
  store: ArStore;
  today: string;
  env?: GateEnv;
}) {
  const templates = await opts.store.listActiveTemplates();
  const created: ArInvoice[] = [];
  const emails: ArEmailLog[] = [];
  const heldEmails: ArEmailLog[] = [];
  for (let i = 0; i < templates.length; i++) {
    const template = templates[i];
    const periods = periodDates(template, opts.today);
    for (let p = 0; p < periods.length; p++) {
      const period = periods[p];
      const inserted = await opts.store.insertInvoiceOnConflictDoNothing({
        template: template,
        period_start: period.period_start,
        period_end: period.period_end,
        invoice_date: period.period_start,
      });
      if (!inserted) continue;
      created.push(inserted);
      const gate = evaluateSendGates({
        env: opts.env || process.env,
        template: template,
        invoice: inserted,
        recipientEmail: template.recipient_email,
        explicit: false,
      });
      const email = await opts.store.insertEmailLog({
        invoice_id: inserted.id,
        to_email: template.recipient_email,
        status: gate.send ? "pending" : "held",
        error: gate.send ? null : HELD_CPO_LABEL,
      });
      emails.push(email);
      if (email.status === "held") heldEmails.push(email);
    }
  }
  return { created: created, emails: emails, heldEmails: heldEmails };
}

export async function sendPendingArEmails(opts: {
  store: ArStore;
  env?: GateEnv;
  fetchImpl?: FetchLike;
  now?: Date;
}) {
  const pending = await opts.store.listSendableEmails();
  const sent: ArEmailLog[] = [];
  for (let i = 0; i < pending.length; i++) {
    const row = pending[i];
    const invoice = await opts.store.findInvoice(row.invoice_id);
    if (!invoice || invoice.source === "manual") continue;
    const template = invoice.template_id ? await opts.store.findTemplate(invoice.template_id) : null;
    const gate = evaluateSendGates({
      env: opts.env || process.env,
      template: template,
      invoice: invoice,
      recipientEmail: row.to_email,
      explicit: false,
    });
    if (!gate.send) {
      await opts.store.saveEmailLog({ ...row, status: "held", error: HELD_CPO_LABEL });
      continue;
    }
    const claimed = await opts.store.claimEmailLog(row.id);
    if (!claimed) continue;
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
  return { sent: sent };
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
  if (opts && opts.dryRun) {
    const preview = await previewMcubedArRun({ store: store, today: today, env: env });
    return {
      ...preview,
      created: [],
      sent: [],
      heldEmails: [],
      deliveryRefreshed: 0,
    };
  }
  const generated = await generateDueInvoices({ store: store, today: today, env: env });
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
  const preview = await previewMcubedArRun({ store: store, today: today, env: env });
  return {
    today: today,
    wouldCreate: preview.wouldCreate,
    wouldSend: preview.wouldSend,
    held: preview.held,
    created: generated.created,
    sent: sent.sent,
    heldEmails: generated.heldEmails,
    deliveryRefreshed: delivery.updated,
  };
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
