/**
 * D invoice email uses the repo Resend helper in app/lib/briefing/mailer.ts
 * (sendBriefEmail / mailerConfigured). Env: RESEND_API_KEY, RESEND_FROM
 * (fallback EMAIL_FROM). Missing key → no-op, never throws.
 */

import { mailerFromAddress, sendBriefEmail, type MailAttachment } from "../briefing/mailer";

export type ServiceMailSend = {
  to: string[];
  subject: string;
  html: string;
  text: string;
  attachments?: MailAttachment[];
};

export type ServiceMailer = {
  configured: (env?: NodeJS.Dict<string>) => boolean;
  send: (opts: ServiceMailSend) => Promise<unknown>;
};

export function serviceMailConfigured(): boolean {
  return getServiceMailer().configured();
}

const defaultMailer: ServiceMailer = {
  configured: function () {
    return !!(process.env.RESEND_API_KEY || "").trim() && !!mailerFromAddress();
  },
  send: function (opts) {
    return sendBriefEmail(opts);
  },
};

let override: ServiceMailer | null = null;

export function setServiceMailerForTests(mailer: ServiceMailer | null): void {
  override = mailer;
}

export function getServiceMailer(): ServiceMailer {
  return override || defaultMailer;
}

export const EMAIL_NOT_CONFIGURED = "Email isn't configured.";

export type ServiceMailResult =
  | { sent: true; configured: true }
  | { sent: false; configured: false; error: string }
  | { sent: false; configured: true; error: string };

export async function sendServiceMail(opts: ServiceMailSend): Promise<ServiceMailResult> {
  const mailer = getServiceMailer();
  if (!mailer.configured()) {
    return { sent: false, configured: false, error: EMAIL_NOT_CONFIGURED };
  }
  try {
    await mailer.send(opts);
    return { sent: true, configured: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Email send failed";
    return { sent: false, configured: true, error: msg || "Email send failed" };
  }
}
