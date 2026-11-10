import { sendGateForEmail, type SendGate } from "../mcubedAr";
import { HELD_CPO_LABEL, MCUBED_AR_AUTOSEND_ENV } from "./types";

export type GateEnv = NodeJS.Dict<string> | Record<string, string | undefined>;

export type SendGateResult = {
  send: boolean;
  held: boolean;
  reason: string | null;
};

function text(value: unknown) {
  return String(value == null ? "" : value).trim();
}

export function autosendEnabled(env: GateEnv = process.env) {
  return env[MCUBED_AR_AUTOSEND_ENV] === "true";
}

export function recipientOnAllowlist(email: string, env: GateEnv = process.env) {
  return sendGateForEmail(email, env) === "allowed";
}

function templateIsActive(template?: { active?: boolean } | null) {
  if (!template) return false;
  return template.active !== false;
}

function templateAutoSend(template?: { auto_send?: boolean; autoSend?: boolean } | null) {
  if (!template) return false;
  if (template.autoSend === false || template.auto_send === false) return false;
  return !!(template.autoSend || template.auto_send);
}

/**
 * Cron / auto path: allowlist (A) + AUTOSEND + template.auto_send (B, claim-time).
 * Explicit send: allowlist only. Manual-source invoices never auto-email.
 */
export function evaluateSendGates(opts: {
  env?: GateEnv;
  template?: {
    auto_send?: boolean;
    autoSend?: boolean;
    active?: boolean;
    recipient_email?: string;
    recipientEmail?: string;
  } | null;
  invoice?: { source?: string } | null;
  recipientEmail: string;
  explicit?: boolean;
}): SendGateResult {
  const env = opts.env || process.env;
  const email =
    text(opts.recipientEmail) ||
    text(opts.template && (opts.template.recipientEmail || opts.template.recipient_email));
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
  if (!opts.template || !templateIsActive(opts.template) || !templateAutoSend(opts.template)) {
    return { send: false, held: true, reason: HELD_CPO_LABEL };
  }
  return { send: true, held: false, reason: null };
}

export { parseAllowlist, sendGateForEmail } from "../mcubedAr";
