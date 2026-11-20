/**
 * New-address confirmation for self-serve profile email changes.
 * Persistence is public.audit_events only (no new table or column).
 * The raw token is mailed to the NEW address and never stored; audit
 * rows keep only sha256(token) plus a masked address.
 */

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { absoluteAppHref } from "../briefing/appUrl";
import { mailerConfigured, sendBriefEmail } from "../briefing/mailer";
import {
  PROFILE_EMAIL_CONFIRM_HREF,
  SELF_EMAIL_CONFIRM_TTL_MS,
  maskUserEmail,
  storedUserEmail,
} from "./userEmail";

const TOKEN_INFO = "mcubed:profile-email-confirm:v1";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const USER_EMAIL_CONFIRM_SUBJECT = "Confirm your Ask Mike email address";

function confirmSecret() {
  const auth = String(process.env.AUTH_SECRET || "").trim();
  if (auth) return auth;
  return String(process.env.NEXTAUTH_SECRET || "").trim();
}

function b64url(buf: Buffer) {
  return buf
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function fromB64url(text: string) {
  const padded = text.replace(/-/g, "+").replace(/_/g, "/");
  const pad = padded.length % 4 === 0 ? "" : "=".repeat(4 - (padded.length % 4));
  return Buffer.from(padded + pad, "base64");
}

function hmacKey(secret: string) {
  return createHmac("sha256", secret).update(TOKEN_INFO, "utf8").digest();
}

export function hashEmailConfirmToken(token: string) {
  const text = String(token || "").trim();
  if (!text) return "";
  return createHash("sha256").update("email-confirm:" + text, "utf8").digest("hex");
}

export type EmailConfirmTokenClaims = {
  userId: string;
  email: string;
  expMs: number;
  nonce: string;
};

export function issueEmailConfirmToken(opts: {
  userId: string;
  email: string;
  now?: Date;
  ttlMs?: number;
}): { token: string; tokenHash: string; expMs: number } | null {
  const secret = confirmSecret();
  const userId = String(opts.userId || "").trim();
  const email = storedUserEmail(opts.email);
  if (!secret || !userId || !UUID_RE.test(userId) || !email) return null;
  const at = opts.now && !isNaN(opts.now.getTime()) ? opts.now : new Date();
  const ttl = typeof opts.ttlMs === "number" && opts.ttlMs > 0 ? opts.ttlMs : SELF_EMAIL_CONFIRM_TTL_MS;
  const expMs = at.getTime() + ttl;
  const payload = JSON.stringify({
    u: userId,
    e: email,
    x: expMs,
    n: b64url(randomBytes(16)),
  });
  const body = b64url(Buffer.from(payload, "utf8"));
  const sig = b64url(createHmac("sha256", hmacKey(secret)).update(body, "utf8").digest());
  const token = body + "." + sig;
  return { token: token, tokenHash: hashEmailConfirmToken(token), expMs: expMs };
}

export function parseEmailConfirmToken(token: unknown, now?: Date): EmailConfirmTokenClaims | null {
  const raw = String(token == null ? "" : token).trim();
  const secret = confirmSecret();
  if (!raw || !secret) return null;
  const dot = raw.indexOf(".");
  if (dot <= 0 || raw.indexOf(".", dot + 1) >= 0) return null;
  const body = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  if (!body || !sig) return null;
  let expected: Buffer;
  let given: Buffer;
  try {
    expected = createHmac("sha256", hmacKey(secret)).update(body, "utf8").digest();
    given = fromB64url(sig);
  } catch {
    return null;
  }
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let parsed: { u?: unknown; e?: unknown; x?: unknown; n?: unknown };
  try {
    parsed = JSON.parse(fromB64url(body).toString("utf8"));
  } catch {
    return null;
  }
  const userId = String(parsed && parsed.u != null ? parsed.u : "").trim();
  const email = storedUserEmail(parsed && parsed.e);
  const expMs = Number(parsed && parsed.x);
  const nonce = String(parsed && parsed.n != null ? parsed.n : "").trim();
  if (!userId || !UUID_RE.test(userId) || !email || !nonce || !Number.isFinite(expMs)) return null;
  const at = now && !isNaN(now.getTime()) ? now : new Date();
  if (at.getTime() > expMs) return null;
  return { userId: userId, email: email, expMs: expMs, nonce: nonce };
}

function esc(value: unknown) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export type UserEmailConfirmMail = {
  to: string;
  subject: string;
  html: string;
  text: string;
  href: string;
};

export function composeUserEmailConfirmMail(opts: {
  newEmail: unknown;
  token: string;
}): UserEmailConfirmMail | null {
  const newEmail = storedUserEmail(opts.newEmail);
  const token = String(opts.token || "").trim();
  if (!newEmail || !token) return null;
  const href = absoluteAppHref(PROFILE_EMAIL_CONFIRM_HREF + "?token=" + encodeURIComponent(token));
  const subject = USER_EMAIL_CONFIRM_SUBJECT;
  const what = "Confirm this email address for your Ask Mike profile.";
  const nextLine = "This change is not saved until you open the link. It expires in 2 hours.";
  const text = what + "\n\n" + href + "\n\n" + nextLine;
  const html =
    "<!doctype html><html><body style=\"font-family:Arial,sans-serif;color:#102033;font-size:14px;line-height:1.5;\">" +
    "<p>" +
    esc(what) +
    '</p><p><a href="' +
    esc(href) +
    '">Confirm email address</a></p><p>' +
    esc(nextLine) +
    "</p></body></html>";
  return { to: newEmail, subject: subject, html: html, text: text, href: href };
}

export type NotifyNewAddressConfirmResult =
  | { sent: true }
  | { sent: false; skipped: "no_new_email" | "mailer_unconfigured" | "send_failed" };

export async function notifyNewAddressToConfirm(opts: {
  newEmail: unknown;
  token: string;
}): Promise<NotifyNewAddressConfirmResult> {
  const mail = composeUserEmailConfirmMail(opts);
  if (!mail) return { sent: false, skipped: "no_new_email" };
  if (!mailerConfigured()) {
    console.warn("[profile-email] confirm mail skipped; mailer unconfigured", maskUserEmail(opts.newEmail));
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
  } catch {
    console.error("[profile-email] confirm mail failed", maskUserEmail(opts.newEmail));
    return { sent: false, skipped: "send_failed" };
  }
}

export function emailConfirmMailerReady() {
  return !!confirmSecret() && mailerConfigured();
}
