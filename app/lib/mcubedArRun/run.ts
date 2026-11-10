import {
  generateDueInvoices,
  listActiveTemplates,
  todayEt,
  type GenerateWouldCreate,
  type InvoiceRow,
  type TemplateRow,
} from "../mcubedAr";
import { evaluateSendGates, type GateEnv } from "./gates";
import { refreshDeliveryStatuses } from "./delivery";
import { sendClaimedEmail } from "./send";
import { createPostgresStore, type ArStore } from "./store";
import { HELD_CPO_LABEL, INVOICE_NOT_OPEN_EMAIL, type ArEmailLog } from "./types";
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

function splitWouldCreate(planned: GenerateWouldCreate[], templates: TemplateRow[], env: GateEnv) {
  const byId: Record<string, TemplateRow> = {};
  for (let i = 0; i < templates.length; i++) byId[templates[i].id] = templates[i];
  const wouldSend: GenerateWouldCreate[] = [];
  const held: GenerateWouldCreate[] = [];
  for (let i = 0; i < planned.length; i++) {
    const row = planned[i];
    const template = byId[row.templateId];
    const gate = evaluateSendGates({
      env: env,
      template: template || null,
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
  const cancelled = await opts.store.cancelEmailsForClosedInvoices();
  await opts.store.releaseStuckSending();
  const pending = await opts.store.listSendableEmails();
  const sent: ArEmailLog[] = [];
  const heldEmails: ArEmailLog[] = cancelled.slice();
  for (let i = 0; i < pending.length; i++) {
    const row = pending[i];
    const claimed = await opts.store.claimEmailLog(row.id);
    if (!claimed) continue;
    const invoice = await opts.store.findInvoice(claimed.invoice_id);
    if (!invoice) {
      await opts.store.saveEmailLog({ ...claimed, status: "failed", error: "Invoice not found" });
      continue;
    }
    if (invoice.status !== "open") {
      const held = await opts.store.holdEmailLog(claimed.id, INVOICE_NOT_OPEN_EMAIL);
      if (held) heldEmails.push(held);
      continue;
    }
    const template = invoice.templateId ? await opts.store.findTemplate(invoice.templateId) : null;
    const gate = evaluateSendGates({
      env: opts.env || process.env,
      template: template,
      invoice: invoice,
      recipientEmail: claimed.to_email,
      explicit: false,
    });
    if (!gate.send) {
      const held = await opts.store.holdEmailLog(claimed.id, gate.reason || HELD_CPO_LABEL);
      if (held) heldEmails.push(held);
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
  const generated = await generateDueInvoices(today, { dryRun: !!(opts && opts.dryRun) });
  if (opts && opts.dryRun) {
    const templates = await listActiveTemplates();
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
    if (!email || email.status !== "held") continue;
    heldFromCreate.push(
      email.error === HELD_CPO_LABEL ? email : await store.saveEmailLog({ ...email, error: HELD_CPO_LABEL })
    );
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
}

export async function dryRunPayload(opts?: { now?: Date; store?: ArStore; env?: GateEnv }): Promise<DryRunResult> {
  const result = await runMcubedAr({
    dryRun: true,
    now: opts && opts.now,
    store: opts && opts.store,
    env: opts && opts.env,
  });
  return {
    today: result.today,
    wouldCreate: result.wouldCreate,
    wouldSend: result.wouldSend,
    held: result.held,
  };
}

export { generateDueInvoices };
