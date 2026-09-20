/**
 * Mailbox + calendar OAuth (Microsoft Graph + Google).
 * Separate from Auth.js credentials login. Tokens land on crm_mailbox_connections.
 */

import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "crypto";
import {
  crmCaptureProviderLabel,
  parseCrmCaptureProvider,
  type CrmCaptureProvider,
} from "./captureModel";

export const MICROSOFT_AUTH_URL = "https://login.microsoftonline.com/common/oauth2/v2.0/authorize";
export const MICROSOFT_TOKEN_URL = "https://login.microsoftonline.com/common/oauth2/v2.0/token";
export const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";

export const MICROSOFT_SCOPES = ["offline_access", "User.Read", "Mail.Read", "Calendars.Read"];
export const GOOGLE_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/calendar.readonly",
];

export type CaptureOAuthState = {
  tenantId: string;
  userId: string;
  provider: CrmCaptureProvider;
  nonce: string;
  exp: number;
};

export type CaptureTokenSet = {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  mailboxEmail: string;
  scopes: string;
};

function secret(): string {
  return String(process.env.AUTH_SECRET || "").trim() || "crm-capture";
}

function keyBuf(): Buffer {
  return createHash("sha256").update(secret()).digest();
}

export function configuredCaptureProviders(): CrmCaptureProvider[] {
  const out: CrmCaptureProvider[] = [];
  if (process.env.MICROSOFT_CLIENT_ID && process.env.MICROSOFT_CLIENT_SECRET) out.push("microsoft");
  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) out.push("google");
  return out;
}

export function captureProviderConfigured(provider: CrmCaptureProvider): boolean {
  return configuredCaptureProviders().indexOf(provider) >= 0;
}

export function captureRedirectUri(): string {
  const explicit = String(process.env.CRM_CAPTURE_REDIRECT_URL || "").trim();
  if (explicit) return explicit;
  const base = String(process.env.AUTH_URL || process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "");
  if (!base) return "/api/crm/integrations/callback";
  return base + "/api/crm/integrations/callback";
}

export function sealSecret(plain: string): string {
  const value = String(plain || "");
  if (!value) return "";
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyBuf(), iv);
  const enc = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return "v1." + Buffer.concat([iv, tag, enc]).toString("base64url");
}

export function openSecret(sealed: string): string {
  const raw = String(sealed || "");
  if (!raw) return "";
  if (raw.indexOf("v1.") !== 0) return raw;
  const buf = Buffer.from(raw.slice(3), "base64url");
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const enc = buf.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", keyBuf(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString("utf8");
}

export function signCaptureState(payload: CaptureOAuthState): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", secret()).update(body).digest("base64url");
  return body + "." + sig;
}

export function readCaptureState(value: unknown): CaptureOAuthState {
  const raw = String(value || "");
  const dot = raw.lastIndexOf(".");
  if (dot < 1) throw new Error("Invalid OAuth state");
  const body = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  const expected = createHmac("sha256", secret()).update(body).digest("base64url");
  if (sig !== expected) throw new Error("Invalid OAuth state");
  const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as CaptureOAuthState;
  const provider = parseCrmCaptureProvider(parsed && parsed.provider);
  if (!provider) throw new Error("Invalid OAuth state");
  if (!parsed.tenantId || !parsed.userId) throw new Error("Invalid OAuth state");
  if (!parsed.exp || parsed.exp < Date.now()) throw new Error("OAuth state expired");
  return {
    tenantId: String(parsed.tenantId),
    userId: String(parsed.userId),
    provider: provider,
    nonce: String(parsed.nonce || ""),
    exp: Number(parsed.exp),
  };
}

export function buildCaptureAuthorizeUrl(opts: {
  provider: CrmCaptureProvider;
  state: string;
  redirectUri?: string;
}): string {
  const redirectUri = opts.redirectUri || captureRedirectUri();
  if (opts.provider === "microsoft") {
    const clientId = String(process.env.MICROSOFT_CLIENT_ID || "").trim();
    if (!clientId) throw new Error("MICROSOFT_CLIENT_ID is not set");
    const params = new URLSearchParams({
      client_id: clientId,
      response_type: "code",
      redirect_uri: redirectUri,
      response_mode: "query",
      scope: MICROSOFT_SCOPES.join(" "),
      state: opts.state,
    });
    return MICROSOFT_AUTH_URL + "?" + params.toString();
  }
  const clientId = String(process.env.GOOGLE_CLIENT_ID || "").trim();
  if (!clientId) throw new Error("GOOGLE_CLIENT_ID is not set");
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirectUri,
    scope: GOOGLE_SCOPES.join(" "),
    state: opts.state,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
  });
  return GOOGLE_AUTH_URL + "?" + params.toString();
}

function tokenExpiresAt(expiresIn: unknown): string {
  const seconds = Number(expiresIn);
  const ms = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 50 * 60 * 1000;
  return new Date(Date.now() + ms).toISOString();
}

async function postForm(url: string, body: Record<string, string>): Promise<Record<string, unknown>> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
  });
  const json = (await res.json().catch(function () {
    return {};
  })) as Record<string, unknown>;
  if (!res.ok) {
    const err = String(json.error_description || json.error || "OAuth token exchange failed");
    throw new Error(err);
  }
  return json;
}

export async function exchangeCaptureCode(opts: {
  provider: CrmCaptureProvider;
  code: string;
  redirectUri?: string;
}): Promise<CaptureTokenSet> {
  const redirectUri = opts.redirectUri || captureRedirectUri();
  if (opts.provider === "microsoft") {
    const json = await postForm(MICROSOFT_TOKEN_URL, {
      client_id: String(process.env.MICROSOFT_CLIENT_ID || ""),
      client_secret: String(process.env.MICROSOFT_CLIENT_SECRET || ""),
      grant_type: "authorization_code",
      code: opts.code,
      redirect_uri: redirectUri,
      scope: MICROSOFT_SCOPES.join(" "),
    });
    const mailbox = await fetchMicrosoftMailbox(String(json.access_token || ""));
    return {
      accessToken: String(json.access_token || ""),
      refreshToken: String(json.refresh_token || ""),
      expiresAt: tokenExpiresAt(json.expires_in),
      mailboxEmail: mailbox,
      scopes: String(json.scope || MICROSOFT_SCOPES.join(" ")),
    };
  }
  const json = await postForm(GOOGLE_TOKEN_URL, {
    client_id: String(process.env.GOOGLE_CLIENT_ID || ""),
    client_secret: String(process.env.GOOGLE_CLIENT_SECRET || ""),
    grant_type: "authorization_code",
    code: opts.code,
    redirect_uri: redirectUri,
  });
  const mailbox = await fetchGoogleMailbox(String(json.access_token || ""));
  return {
    accessToken: String(json.access_token || ""),
    refreshToken: String(json.refresh_token || ""),
    expiresAt: tokenExpiresAt(json.expires_in),
    mailboxEmail: mailbox,
    scopes: String(json.scope || GOOGLE_SCOPES.join(" ")),
  };
}

export async function refreshCaptureToken(opts: {
  provider: CrmCaptureProvider;
  refreshToken: string;
}): Promise<CaptureTokenSet> {
  if (!opts.refreshToken) throw new Error("Missing refresh token for " + crmCaptureProviderLabel(opts.provider));
  if (opts.provider === "microsoft") {
    const json = await postForm(MICROSOFT_TOKEN_URL, {
      client_id: String(process.env.MICROSOFT_CLIENT_ID || ""),
      client_secret: String(process.env.MICROSOFT_CLIENT_SECRET || ""),
      grant_type: "refresh_token",
      refresh_token: opts.refreshToken,
      scope: MICROSOFT_SCOPES.join(" "),
    });
    return {
      accessToken: String(json.access_token || ""),
      refreshToken: String(json.refresh_token || opts.refreshToken),
      expiresAt: tokenExpiresAt(json.expires_in),
      mailboxEmail: "",
      scopes: String(json.scope || MICROSOFT_SCOPES.join(" ")),
    };
  }
  const json = await postForm(GOOGLE_TOKEN_URL, {
    client_id: String(process.env.GOOGLE_CLIENT_ID || ""),
    client_secret: String(process.env.GOOGLE_CLIENT_SECRET || ""),
    grant_type: "refresh_token",
    refresh_token: opts.refreshToken,
  });
  return {
    accessToken: String(json.access_token || ""),
    refreshToken: String(json.refresh_token || opts.refreshToken),
    expiresAt: tokenExpiresAt(json.expires_in),
    mailboxEmail: "",
    scopes: String(json.scope || GOOGLE_SCOPES.join(" ")),
  };
}

async function fetchMicrosoftMailbox(accessToken: string): Promise<string> {
  if (!accessToken) return "";
  const res = await fetch("https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName", {
    headers: { Authorization: "Bearer " + accessToken },
  });
  const json = (await res.json().catch(function () {
    return {};
  })) as Record<string, unknown>;
  return String(json.mail || json.userPrincipalName || "").trim();
}

async function fetchGoogleMailbox(accessToken: string): Promise<string> {
  if (!accessToken) return "";
  const res = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: "Bearer " + accessToken },
  });
  const json = (await res.json().catch(function () {
    return {};
  })) as Record<string, unknown>;
  return String(json.email || "").trim();
}
