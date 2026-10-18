import {
  HELD_CPO_LABEL,
  MCUBED_AR_ALLOWLIST_ENV,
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

export function sendAllowlist(env: GateEnv = process.env) {
  const raw = text(env[MCUBED_AR_ALLOWLIST_ENV]);
  if (!raw) return [] as string[];
  const parts = raw.split(",");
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

export function recipientOnAllowlist(email: string, env: GateEnv = process.env) {
  const want = text(email).toLowerCase();
  if (!want) return false;
  const list = sendAllowlist(env);
  for (let i = 0; i < list.length; i++) {
    if (list[i] === want) return true;
  }
  return false;
}

/**
 * Cron / auto path: AUTOSEND + allowlist + template.auto_send.
 * Explicit manual send: allowlist only. Manual-source invoices never auto-email.
 */
export function evaluateSendGates(opts: {
  env?: GateEnv;
  template?: Pick<ArTemplate, "auto_send" | "recipient_email"> | null;
  invoice?: Pick<ArInvoice, "source"> | null;
  recipientEmail: string;
  explicit?: boolean;
}): SendGateResult {
  const env = opts.env || process.env;
  const email = text(opts.recipientEmail) || text(opts.template && opts.template.recipient_email);
  if (!opts.explicit && opts.invoice && opts.invoice.source === "manual") {
    return { send: false, held: true, reason: HELD_CPO_LABEL };
  }
  if (!opts.explicit && !autosendEnabled(env)) {
    return { send: false, held: true, reason: HELD_CPO_LABEL };
  }
  if (!opts.explicit && opts.template && !opts.template.auto_send) {
    return { send: false, held: true, reason: HELD_CPO_LABEL };
  }
  if (!recipientOnAllowlist(email, env)) {
    return { send: false, held: true, reason: HELD_CPO_LABEL };
  }
  return { send: true, held: false, reason: null };
}
