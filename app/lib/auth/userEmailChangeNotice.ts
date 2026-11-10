/**
 * Notice to the OLD profile email after a successful self-serve change or clear.
 * Uses the shared Resend path (sendBriefEmail). No-op when RESEND_API_KEY is
 * empty (mailerConfigured). Send failure must not fail the email change.
 * Logs only masked addresses.
 */

import { mailerConfigured, sendBriefEmail } from "../briefing/mailer";
import { maskUserEmail, storedUserEmail } from "./userEmail";

export const USER_EMAIL_CHANGE_NOTICE_SUBJECT_CHANGED = "Your Ask Mike email address was changed";
export const USER_EMAIL_CHANGE_NOTICE_SUBJECT_CLEARED = "Your Ask Mike email address was cleared";

function esc(value: unknown) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function redactEmails(value: unknown) {
  return String(value == null ? "" : value).replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[redacted]");
}

export type UserEmailChangeNoticeMail = {
  to: string;
  subject: string;
  html: string;
  text: string;
  at: string;
  maskedNew: string | null;
  cleared: boolean;
};

export function composeUserEmailChangeNotice(opts: {
  oldEmail: unknown;
  newEmail: unknown;
  changedAt?: Date;
}): UserEmailChangeNoticeMail | null {
  const oldEmail = storedUserEmail(opts.oldEmail);
  if (!oldEmail) return null;
  const newEmail = storedUserEmail(opts.newEmail);
  if (oldEmail === newEmail) return null;
  const atDate = opts.changedAt && !isNaN(opts.changedAt.getTime()) ? opts.changedAt : new Date();
  const at = atDate.toISOString();
  const maskedNew = maskUserEmail(newEmail);
  const cleared = !newEmail;
  const subject = cleared ? USER_EMAIL_CHANGE_NOTICE_SUBJECT_CLEARED : USER_EMAIL_CHANGE_NOTICE_SUBJECT_CHANGED;
  const what = cleared
    ? "Your Ask Mike profile email was cleared at " + at + " UTC."
    : "Your Ask Mike profile email was changed at " + at + " UTC.";
  const nextLine = cleared
    ? "No email is on file now."
    : "The new address on file is " + (maskedNew || "hidden") + ".";
  const notYou = "Not you? If you did not make this change, contact your administrator immediately.";
  const text = what + "\n\n" + nextLine + "\n\n" + notYou;
  const html =
    "<!doctype html><html><body style=\"font-family:Arial,sans-serif;color:#102033;font-size:14px;line-height:1.5;\">" +
    "<p>" +
    esc(what) +
    "</p><p>" +
    esc(nextLine) +
    "</p><p>" +
    esc(notYou) +
    "</p></body></html>";
  return {
    to: oldEmail,
    subject: subject,
    html: html,
    text: text,
    at: at,
    maskedNew: maskedNew,
    cleared: cleared,
  };
}

export type NotifyOldAddressResult =
  | { sent: true }
  | { sent: false; skipped: "no_old_email" | "unchanged" | "mailer_unconfigured" | "send_failed" };

export async function notifyOldAddressOfEmailChange(opts: {
  oldEmail: unknown;
  newEmail: unknown;
  changedAt?: Date;
}): Promise<NotifyOldAddressResult> {
  const mail = composeUserEmailChangeNotice(opts);
  if (!mail) {
    return { sent: false, skipped: storedUserEmail(opts.oldEmail) ? "unchanged" : "no_old_email" };
  }
  if (!mailerConfigured()) {
    return { sent: false, skipped: "mailer_unconfigured" };
  }
  try {
    await sendBriefEmail({
      to: [mail.to],
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
    });
    return { sent: true };
  } catch (e) {
    const msg = e && (e as { message?: unknown }).message;
    console.error(
      "[profile-email] old-address notice failed",
      maskUserEmail(opts.oldEmail),
      maskUserEmail(opts.newEmail),
      redactEmails(msg)
    );
    return { sent: false, skipped: "send_failed" };
  }
}
