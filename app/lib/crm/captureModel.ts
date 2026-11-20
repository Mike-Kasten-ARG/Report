/**
 * Email + calendar capture — client-safe model.
 * Persistence / OAuth live in capture.ts + captureOAuth.ts.
 * Do not import Neon or CRM_DATABASE_URL from "use client".
 * Hard rule: no commission fields. Never ALTER NTE_*.
 */

import { isOpenOpportunityStage, parseOpportunityStage } from "./opportunityModel";

export const CRM_CAPTURE_HREF = "/crm/integrations";
export const CRM_CAPTURE_API = "/api/crm/integrations";
export const CRM_CAPTURE_TABLE = "public.crm_activities";
export const CRM_MAILBOX_TABLE = "public.crm_mailbox_connections";
export const CRM_SYNC_PUBLIC_ERROR = "Mailbox sync failed. Try again or reconnect Outlook or Google.";
export const CRM_CAPTURE_CONNECT_PUBLIC_ERROR = "Mailbox connect failed. Try again or reconnect Outlook or Google.";

const CRM_CAPTURE_QUERY_COPY: Record<string, string> = {
  "not-configured": "Mailbox capture is not configured.",
  "state-mismatch": "Mailbox connect could not be verified. Try again.",
  "missing-code": "Mailbox connect did not finish. Try again.",
  access_denied: "Mailbox connect was cancelled or denied.",
  "connect-failed": CRM_CAPTURE_CONNECT_PUBLIC_ERROR,
};

/** Stable query-string token. Unknown provider text becomes connect-failed. */
export function captureQueryErrorCode(raw: unknown): string {
  const text = String(raw == null ? "" : raw).trim();
  if (!text) return "";
  if (CRM_CAPTURE_QUERY_COPY[text]) return text;
  const keys = Object.keys(CRM_CAPTURE_QUERY_COPY);
  for (let i = 0; i < keys.length; i++) {
    if (CRM_CAPTURE_QUERY_COPY[keys[i]] === text) return keys[i];
  }
  return "connect-failed";
}

/** Query-string ?error= from OAuth/callback. Known codes only — never reflect provider text. */
export function publicCaptureQueryError(raw: unknown): string {
  const text = String(raw == null ? "" : raw).trim();
  if (!text) return "";
  const code = captureQueryErrorCode(text);
  return CRM_CAPTURE_QUERY_COPY[code] || CRM_CAPTURE_CONNECT_PUBLIC_ERROR;
}

export function publicMailboxLastError(raw: unknown): string {
  return String(raw == null ? "" : raw).trim() ? CRM_SYNC_PUBLIC_ERROR : "";
}

export const CRM_CAPTURE_PROVIDERS = ["microsoft", "google"] as const;
export type CrmCaptureProvider = (typeof CRM_CAPTURE_PROVIDERS)[number];

export const CRM_CAPTURE_SOURCES = ["email", "meeting"] as const;
export type CrmCaptureSource = (typeof CRM_CAPTURE_SOURCES)[number];

export type CrmMailboxStatus = {
  provider: CrmCaptureProvider;
  mailboxEmail: string;
  status: "connected" | "error" | "disconnected";
  lastSyncAt: string;
  lastError: string;
};

export type CrmCaptureItem = {
  source: CrmCaptureSource;
  provider: CrmCaptureProvider;
  externalId: string;
  threadId: string;
  subject: string;
  body: string;
  occurredAt: string;
  emails: string[];
  createdBy: string;
};

export type CrmCaptureContactHint = {
  id: string;
  email: string;
  nteCustomerId: string;
};

export type CrmCaptureAccountHint = {
  nteCustomerId: string;
  email: string;
  informCustomerId: string;
  accountNumber: string;
  name: string;
};

export type CrmCaptureOpportunityHint = {
  id: string;
  nteCustomerId: string;
  name: string;
  stage: string;
  updatedAt: string;
};

export type CrmCaptureMatch = {
  accountCustNum: string;
  opportunityId: string;
  contactId: string;
  matchedEmails: string[];
};

function text(value: unknown, fallback = ""): string {
  const out = String(value == null ? "" : value).trim();
  return out || fallback;
}

export function normalizeCaptureEmail(value: unknown): string {
  return text(value).toLowerCase();
}

export function parseCrmCaptureProvider(value: unknown): CrmCaptureProvider | null {
  const raw = text(value).toLowerCase();
  if (raw === "microsoft" || raw === "outlook" || raw === "graph") return "microsoft";
  if (raw === "google" || raw === "gmail") return "google";
  return null;
}

export function requireCrmCaptureProvider(value: unknown): CrmCaptureProvider {
  const parsed = parseCrmCaptureProvider(value);
  if (!parsed) throw new Error("provider must be microsoft or google");
  return parsed;
}

export function parseCrmCaptureSource(value: unknown): CrmCaptureSource | null {
  const raw = text(value)
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (raw === "email" || raw === "mail" || raw === "message") return "email";
  if (raw === "meeting" || raw === "meet" || raw === "event" || raw === "calendar") return "meeting";
  return null;
}

export function requireCrmCaptureSource(value: unknown): CrmCaptureSource {
  const parsed = parseCrmCaptureSource(value);
  if (!parsed) throw new Error("source must be email or meeting");
  return parsed;
}

export function crmCaptureProviderLabel(value: unknown): string {
  const provider = parseCrmCaptureProvider(value);
  if (provider === "microsoft") return "Outlook";
  if (provider === "google") return "Google";
  return "Mailbox";
}

export function crmCaptureSourceLabel(value: unknown): string {
  return parseCrmCaptureSource(value) === "meeting" ? "Meeting" : "Email";
}

export function uniqueCaptureEmails(values: unknown): string[] {
  const raw = Array.isArray(values) ? values : [values];
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < raw.length; i++) {
    const email = normalizeCaptureEmail(raw[i]);
    if (!email || email.indexOf("@") < 1 || seen[email]) continue;
    seen[email] = true;
    out.push(email);
  }
  return out;
}

export function captureItemKey(item: Pick<CrmCaptureItem, "provider" | "externalId">): string {
  return text(item.provider) + ":" + text(item.externalId);
}

export function formatCapturedActivityBody(item: CrmCaptureItem): string {
  const lines: string[] = [];
  if (item.source === "meeting") {
    if (item.occurredAt) lines.push("When: " + item.occurredAt);
    if (item.emails.length) lines.push("Attendees: " + item.emails.join(", "));
  } else {
    if (item.emails.length) lines.push("Participants: " + item.emails.join(", "));
  }
  if (item.subject) lines.push("Subject: " + item.subject);
  if (item.body) {
    if (lines.length) lines.push("");
    lines.push(item.body);
  }
  const out = lines.join("\n").trim();
  return out || crmCaptureSourceLabel(item.source);
}

export function matchCaptureTargets(
  item: Pick<CrmCaptureItem, "emails" | "subject">,
  contacts: CrmCaptureContactHint[],
  accounts: CrmCaptureAccountHint[],
  opportunities: CrmCaptureOpportunityHint[]
): CrmCaptureMatch | null {
  const emails = uniqueCaptureEmails(item.emails);
  if (!emails.length) return null;
  const emailSet: Record<string, boolean> = {};
  for (let i = 0; i < emails.length; i++) emailSet[emails[i]] = true;

  const matchedEmails: string[] = [];
  const contactIds: string[] = [];
  const accountIds: string[] = [];
  const seenAccount: Record<string, boolean> = {};
  const seenContact: Record<string, boolean> = {};

  function addAccount(id: unknown) {
    const key = text(id);
    if (!key || seenAccount[key]) return;
    seenAccount[key] = true;
    accountIds.push(key);
  }

  for (let i = 0; i < contacts.length; i++) {
    const email = normalizeCaptureEmail(contacts[i].email);
    if (!email || !emailSet[email]) continue;
    matchedEmails.push(email);
    const contactId = text(contacts[i].id);
    if (contactId && !seenContact[contactId]) {
      seenContact[contactId] = true;
      contactIds.push(contactId);
    }
    addAccount(contacts[i].nteCustomerId);
  }

  for (let i = 0; i < accounts.length; i++) {
    const email = normalizeCaptureEmail(accounts[i].email);
    if (!email || !emailSet[email]) continue;
    matchedEmails.push(email);
    addAccount(accounts[i].nteCustomerId);
  }

  if (!accountIds.length) return null;

  const subject = text(item.subject).toLowerCase();
  const openForAccount: CrmCaptureOpportunityHint[] = [];
  for (let i = 0; i < opportunities.length; i++) {
    const opp = opportunities[i];
    if (!seenAccount[text(opp.nteCustomerId)]) continue;
    if (!isOpenOpportunityStage(parseOpportunityStage(opp.stage))) continue;
    openForAccount.push(opp);
  }

  let opportunityId = "";
  if (openForAccount.length === 1) {
    opportunityId = text(openForAccount[0].id);
  } else if (openForAccount.length > 1) {
    let named: CrmCaptureOpportunityHint | null = null;
    if (subject) {
      for (let i = 0; i < openForAccount.length; i++) {
        const name = text(openForAccount[i].name).toLowerCase();
        if (name && subject.indexOf(name) >= 0) {
          named = openForAccount[i];
          break;
        }
      }
    }
    const pick = named || newestOpportunity(openForAccount);
    opportunityId = pick ? text(pick.id) : "";
  }

  const uniqueMatched = uniqueCaptureEmails(matchedEmails);
  return {
    accountCustNum: accountIds[0],
    opportunityId: opportunityId,
    contactId: contactIds[0] || "",
    matchedEmails: uniqueMatched,
  };
}

function newestOpportunity(rows: CrmCaptureOpportunityHint[]): CrmCaptureOpportunityHint | null {
  let best: CrmCaptureOpportunityHint | null = null;
  for (let i = 0; i < rows.length; i++) {
    if (!best || text(rows[i].updatedAt) > text(best.updatedAt)) best = rows[i];
  }
  return best;
}

export function captureStatusCopy(opts: {
  configured: boolean;
  connected: boolean;
  providers: string[];
}): { title: string; body: string } {
  if (!opts.configured) {
    return {
      title: "Mailbox + calendar is not configured",
      body: "Ask a manager to turn on Outlook or Google capture, then connect a mailbox. Emails and meetings will link to accounts and opportunities from contact emails.",
    };
  }
  if (!opts.connected) {
    return {
      title: "Connect mailbox + calendar",
      body: "Capture Outlook or Google mail and meetings onto Account and Opportunity activity. Nothing is ingested until a mailbox is connected.",
    };
  }
  return {
    title: "Mailbox connected",
    body: "Mail and meetings that match a contact or account email land on that account timeline, and on the open opportunity when one is clear.",
  };
}

export function captureTimelineEmptyCopy(connected: boolean): { title: string; body: string } {
  if (!connected) {
    return {
      title: "No captured mail or meetings",
      body: "Connect Outlook or Google to pull threads and calendar events onto this timeline.",
    };
  }
  return {
    title: "No captured mail or meetings yet",
    body: "Connected. Threads and meetings appear here when a participant email matches a contact or account.",
  };
}

export function isCapturedActivity(row: { source?: string | null; type?: string | null }): boolean {
  const source = parseCrmCaptureSource(row.source);
  if (source) return true;
  const type = text(row.type).toLowerCase();
  return type === "meeting" || type === "email";
}
