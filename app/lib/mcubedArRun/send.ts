import { sendGateForEmail, type InvoiceRow } from "../mcubedAr";
import { captureDeliveryStatus } from "./delivery";
import { buildInvoicePdf } from "./document";
import { resendConfigured, sendInvoiceEmail, type FetchLike } from "./mail";
import type { ArStore } from "./store";
import {
  HELD_CPO_LABEL,
  INVOICE_NOT_OPEN_EMAIL,
  RESEND_CONFIRM_ERROR,
  publicArEmailError,
  resendIdempotencyKey,
  serializeArEmail,
  type ArEmailLog,
} from "./types";
import type { GateEnv } from "./gates";

export type SendResult =
  | { ok: true; email: ArEmailLog; created?: boolean }
  | { ok: false; status: number; error: string; email?: ArEmailLog };

function errorMessage(err: unknown, fallback: string) {
  const raw = err && (err as Error).message ? (err as Error).message : fallback;
  return publicArEmailError(raw) || fallback;
}

async function keepSent(opts: {
  store: ArStore;
  email: ArEmailLog;
  resendId: string;
  sentAt: string;
  error?: string | null;
}) {
  try {
    return await opts.store.markEmailSent({
      id: opts.email.id,
      resendId: opts.resendId,
      sentAt: opts.sentAt,
      error: opts.error || null,
    });
  } catch {
    return {
      ...opts.email,
      status: "sent" as const,
      resend_id: opts.resendId,
      sent_at: opts.sentAt,
      error: opts.error || null,
    };
  }
}

export async function sendClaimedEmail(opts: {
  store: ArStore;
  invoice: InvoiceRow;
  email: ArEmailLog;
  env?: GateEnv;
  fetchImpl?: FetchLike;
  now?: Date;
  idempotencyKey?: string;
}) {
  const env = opts.env || process.env;
  let acceptedId: string | null = null;
  const sentAt = (opts.now || new Date()).toISOString();
  try {
    if (!resendConfigured(env)) {
      throw new Error("RESEND_API_KEY is not set");
    }
    const pdf = buildInvoicePdf(opts.invoice);
    const live = await opts.store.findInvoice(opts.invoice.id);
    if (!live || live.status !== "open") {
      const held = await opts.store.holdEmailLog(opts.email.id, INVOICE_NOT_OPEN_EMAIL);
      return { email: held || { ...opts.email, status: "held" as const, error: INVOICE_NOT_OPEN_EMAIL } };
    }
    const sent = await sendInvoiceEmail({
      invoice: live,
      toEmail: opts.email.to_email,
      env: env,
      fetchImpl: opts.fetchImpl,
      pdf: pdf,
      idempotencyKey: opts.idempotencyKey || resendIdempotencyKey(opts.invoice.id),
    });
    acceptedId = (sent.resendId || "").trim() || null;
    if (!acceptedId) throw new Error("Resend did not return an id");
    let row = await opts.store.markEmailSent({
      id: opts.email.id,
      resendId: acceptedId,
      sentAt: sentAt,
    });
    try {
      row = await captureDeliveryStatus({
        email: row,
        store: opts.store,
        env: env,
        fetchImpl: opts.fetchImpl,
        now: opts.now,
      });
    } catch (bookkeepErr) {
      row = await keepSent({
        store: opts.store,
        email: row,
        resendId: acceptedId,
        sentAt: sentAt,
        error: errorMessage(bookkeepErr, "Delivery follow-up failed"),
      });
    }
    return { email: { ...row, status: "sent" as const, resend_id: acceptedId } };
  } catch (err) {
    const message = errorMessage(err, "Send failed");
    if (acceptedId) {
      const kept = await keepSent({
        store: opts.store,
        email: opts.email,
        resendId: acceptedId,
        sentAt: sentAt,
        error: message,
      });
      return { email: { ...kept, status: "sent" as const, resend_id: acceptedId } };
    }
    const failed = await opts.store.saveEmailLog({
      ...opts.email,
      status: "failed",
      error: message,
    });
    return { email: failed };
  }
}

export async function sendInvoiceExplicit(opts: {
  invoiceId: string;
  store: ArStore;
  env?: GateEnv;
  fetchImpl?: FetchLike;
  now?: Date;
  confirmResend?: boolean;
}): Promise<SendResult> {
  const invoiceId = String(opts.invoiceId || "").trim();
  if (!invoiceId) return { ok: false, status: 400, error: "Invoice id is required" };
  const invoice = await opts.store.findInvoice(invoiceId);
  if (!invoice) return { ok: false, status: 404, error: "Invoice not found" };
  if (invoice.status !== "open") {
    const existing = await opts.store.findEmailByInvoice(invoice.id);
    const held = existing ? await opts.store.holdEmailLog(existing.id, INVOICE_NOT_OPEN_EMAIL) : existing;
    return { ok: false, status: 409, error: INVOICE_NOT_OPEN_EMAIL, email: held || existing || undefined };
  }
  const template = invoice.templateId ? await opts.store.findTemplate(invoice.templateId) : null;
  let email = await opts.store.findEmailByInvoice(invoice.id);
  const toEmail = (email && email.to_email) || (template && template.recipientEmail) || "";
  if (!toEmail) return { ok: false, status: 400, error: "Recipient email is required" };
  const allow = sendGateForEmail(toEmail, opts.env || process.env);
  const gate = {
    send: allow === "allowed",
    held: allow === "held",
    reason: allow === "held" ? HELD_CPO_LABEL : null,
  };
  if (!email) {
    email = await opts.store.insertEmailLog({
      invoice_id: invoice.id,
      to_email: toEmail,
      status: gate.send ? "pending" : "held",
      error: gate.send ? null : HELD_CPO_LABEL,
    });
  } else if (!gate.send && email.status !== "sent" && email.status !== "sending") {
    const held = await opts.store.holdEmailLog(email.id, HELD_CPO_LABEL);
    if (held) email = held;
  }
  if (!gate.send) {
    return { ok: true, email: email };
  }
  if (email.status === "sent") {
    return { ok: false, status: 409, error: "Invoice already sent", email: email };
  }
  if (email.status === "failed" && (Number(email.attempts) || 0) > 0 && !opts.confirmResend) {
    return { ok: false, status: 409, error: RESEND_CONFIRM_ERROR, email: email };
  }
  const claimed = await opts.store.claimEmailLog(email.id, ["pending", "failed", "held"]);
  if (!claimed) {
    const latest = await opts.store.findEmailById(email.id);
    return { ok: false, status: 409, error: "Send already in progress", email: latest || email };
  }
  const result = await sendClaimedEmail({
    store: opts.store,
    invoice: invoice,
    email: claimed,
    env: opts.env,
    fetchImpl: opts.fetchImpl,
    now: opts.now,
    idempotencyKey: resendIdempotencyKey(invoice.id, claimed.attempts),
  });
  if (result.email.resend_id || result.email.status === "sent") {
    return { ok: true, email: result.email };
  }
  if (result.email.status === "failed") {
    return { ok: false, status: 500, error: "Request failed" };
  }
  return { ok: true, email: result.email };
}

export function sendEndpointBody(email: ArEmailLog) {
  return { email: serializeArEmail(email) };
}
