import type { CrmMailboxProvider } from "./mailboxModel";

function originFromRequest(request: Request): string {
  const env = String(process.env.AUTH_URL || process.env.NEXTAUTH_URL || "").replace(/\/$/, "");
  if (env) return env;
  return new URL(request.url).origin;
}

export function mailboxCallbackUrl(request: Request): string {
  return originFromRequest(request) + "/api/crm/mailbox/callback";
}

export function mailboxClientId(provider: CrmMailboxProvider): string {
  if (provider === "microsoft") return String(process.env.MICROSOFT_CRM_CLIENT_ID || "").trim();
  return String(process.env.GOOGLE_CRM_CLIENT_ID || "").trim();
}

export function mailboxClientSecret(provider: CrmMailboxProvider): string {
  if (provider === "microsoft") return String(process.env.MICROSOFT_CRM_CLIENT_SECRET || "").trim();
  return String(process.env.GOOGLE_CRM_CLIENT_SECRET || "").trim();
}

export function mailboxOauthReady(provider: CrmMailboxProvider): boolean {
  return !!(mailboxClientId(provider) && mailboxClientSecret(provider));
}

export function mailboxAuthorizeUrl(opts: {
  request: Request;
  provider: CrmMailboxProvider;
  state: string;
}): string {
  const redirect = mailboxCallbackUrl(opts.request);
  if (opts.provider === "microsoft") {
    const url = new URL("https://login.microsoftonline.com/common/oauth2/v2.0/authorize");
    url.searchParams.set("client_id", mailboxClientId("microsoft"));
    url.searchParams.set("response_type", "code");
    url.searchParams.set("redirect_uri", redirect);
    url.searchParams.set("response_mode", "query");
    url.searchParams.set("scope", "offline_access User.Read Mail.Read Calendars.Read");
    url.searchParams.set("state", opts.state);
    return url.toString();
  }
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", mailboxClientId("google"));
  url.searchParams.set("redirect_uri", redirect);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set(
    "scope",
    "https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/userinfo.email"
  );
  url.searchParams.set("state", opts.state);
  return url.toString();
}

export async function exchangeMailboxCode(opts: {
  request: Request;
  provider: CrmMailboxProvider;
  code: string;
}): Promise<{ accessToken: string; refreshToken: string; expiresAt: string; email: string }> {
  const redirect = mailboxCallbackUrl(opts.request);
  if (opts.provider === "microsoft") {
    const body = new URLSearchParams({
      client_id: mailboxClientId("microsoft"),
      client_secret: mailboxClientSecret("microsoft"),
      code: opts.code,
      redirect_uri: redirect,
      grant_type: "authorization_code",
    });
    const res = await fetch("https://login.microsoftonline.com/common/oauth2/v2.0/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    const json = (await res.json()) as Record<string, unknown>;
    if (!res.ok) throw new Error(String(json.error_description || json.error || "Microsoft connect failed"));
    const meRes = await fetch("https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName", {
      headers: { Authorization: "Bearer " + String(json.access_token || "") },
    });
    const me = (await meRes.json()) as Record<string, unknown>;
    return {
      accessToken: String(json.access_token || ""),
      refreshToken: String(json.refresh_token || ""),
      expiresAt: json.expires_in ? new Date(Date.now() + Number(json.expires_in) * 1000).toISOString() : "",
      email: String(me.mail || me.userPrincipalName || ""),
    };
  }
  const body = new URLSearchParams({
    client_id: mailboxClientId("google"),
    client_secret: mailboxClientSecret("google"),
    code: opts.code,
    redirect_uri: redirect,
    grant_type: "authorization_code",
  });
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  const json = (await res.json()) as Record<string, unknown>;
  if (!res.ok) throw new Error(String(json.error_description || json.error || "Google connect failed"));
  const meRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: "Bearer " + String(json.access_token || "") },
  });
  const me = (await meRes.json()) as Record<string, unknown>;
  return {
    accessToken: String(json.access_token || ""),
    refreshToken: String(json.refresh_token || ""),
    expiresAt: json.expires_in ? new Date(Date.now() + Number(json.expires_in) * 1000).toISOString() : "",
    email: String(me.email || ""),
  };
}
