import { sendGateForEmail, type SendGate } from "./prA";
import {
  HELD_CPO_LABEL,
  MCUBED_AR_AUTOSEND_ENV,
  type ArInvoice,
  type ArTemplate,
} from "./types";

export type GateEnv = NodeJS.Dict<string> | Record<string, string | undefined>;

export type SendGateResult = {
  send: boolean;
  held: boolean;
  reason: string | null;
};

function text(value: unknown) {
  return String(value == null ? "" : value).trim();
}

function truthyEnv(value: unknown) {
  const s = text(value).toLowerCase();
  return s === "1" || s === "true" || s === "yes" || s === "on";
}

export function autosendEnabled(env: GateEnv = process.env) {
  return truthyEnv(env[MCUBED_AR_AUTOSEND_ENV]);
}

export function recipientOnAllowlist(email: string, env: GateEnv = process.env) {
  return sendGateForEmail(email, env) === "allowed";
}

function templateAutoSend(template?: { auto_send?: boolean; autoSend?: boolean } | null) {
  if (!template) return true;
  if (template.autoSend === false || template.auto_send === false) return false;
  return !!(template.autoSend || template.auto_send);
}

/**
 * Cron / auto path: allowlist (A) + AUTOSEND + template.auto_send (B).
 * Explicit manual send: allowlist only. Manual-source invoices never auto-email.
 */
export function evaluateSendGates(opts: {
  env?: GateEnv;
  template?: (Pick<ArTemplate, "auto_send" | "recipient_email"> & { autoSend?: boolean }) | null;
  invoice?: Pick<ArInvoice, "source"> | null;
  recipientEmail: string;
  explicit?: boolean;
}): SendGateResult {
  const env = opts.env || process.env;
  const email = text(opts.recipientEmail) || text(opts.template && opts.template.recipient_email);
  const allow: SendGate = sendGateForEmail(email, env);
  if (allow === "held") {
    return { send: false, held: true, reason: HELD_CPO_LABEL };
  }
  if (opts.explicit) {
    return { send: true, held: false, reason: null };
  }
  if (opts.invoice && opts.invoice.source === "manual") {
    return { send: false, held: true, reason: HELD_CPO_LABEL };
  }
  if (!autosendEnabled(env)) {
    return { send: false, held: true, reason: HELD_CPO_LABEL };
  }
  if (opts.template && !templateAutoSend(opts.template)) {
    return { send: false, held: true, reason: HELD_CPO_LABEL };
  }
  return { send: true, held: false, reason: null };
}

export { parseAllowlist, sendGateForEmail } from "./prA";
