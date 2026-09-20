/**
 * Provider fetchers for captured mail + calendar events.
 * Normalize to CrmCaptureItem. No CRM writes here.
 */

import { uniqueCaptureEmails, type CrmCaptureItem, type CrmCaptureProvider } from "./captureModel";

type GraphPerson = { emailAddress?: { address?: string; name?: string } };
type GraphMessage = {
  id?: string;
  conversationId?: string;
  subject?: string;
  bodyPreview?: string;
  receivedDateTime?: string;
  from?: GraphPerson;
  toRecipients?: GraphPerson[];
  ccRecipients?: GraphPerson[];
};
type GraphEvent = {
  id?: string;
  subject?: string;
  bodyPreview?: string;
  start?: { dateTime?: string; timeZone?: string };
  organizer?: GraphPerson;
  attendees?: Array<{ emailAddress?: { address?: string } }>;
};
type GmailHeader = { name?: string; value?: string };
type GmailMessage = {
  id?: string;
  threadId?: string;
  internalDate?: string;
  snippet?: string;
  payload?: { headers?: GmailHeader[] };
};
type GoogleEvent = {
  id?: string;
  summary?: string;
  description?: string;
  start?: { dateTime?: string; date?: string };
  organizer?: { email?: string };
  attendees?: Array<{ email?: string }>;
};

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function graphAddress(person?: GraphPerson | null): string {
  return text(person && person.emailAddress && person.emailAddress.address);
}

function headerValue(headers: GmailHeader[] | undefined, name: string): string {
  const want = name.toLowerCase();
  const rows = Array.isArray(headers) ? headers : [];
  for (let i = 0; i < rows.length; i++) {
    if (text(rows[i].name).toLowerCase() === want) return text(rows[i].value);
  }
  return "";
}

function emailsFromHeader(value: string): string[] {
  const matches = String(value || "").match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi);
  return uniqueCaptureEmails(matches || []);
}

async function graphGet<T>(accessToken: string, path: string): Promise<T> {
  const res = await fetch("https://graph.microsoft.com/v1.0" + path, {
    headers: { Authorization: "Bearer " + accessToken },
  });
  const json = (await res.json().catch(function () {
    return {};
  })) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error((json.error && json.error.message) || "Microsoft Graph request failed");
  return json;
}

function mapGraphMessage(row: GraphMessage, mailboxEmail: string): CrmCaptureItem | null {
  const id = text(row.id);
  if (!id) return null;
  const emails = uniqueCaptureEmails(
    [graphAddress(row.from), mailboxEmail]
      .concat((row.toRecipients || []).map(graphAddress))
      .concat((row.ccRecipients || []).map(graphAddress))
  );
  return {
    source: "email",
    provider: "microsoft",
    externalId: id,
    threadId: text(row.conversationId),
    subject: text(row.subject),
    body: text(row.bodyPreview),
    occurredAt: text(row.receivedDateTime),
    emails: emails,
    createdBy: mailboxEmail || graphAddress(row.from),
  };
}

function mapGraphEvent(row: GraphEvent, mailboxEmail: string): CrmCaptureItem | null {
  const id = text(row.id);
  if (!id) return null;
  const attendeeEmails = (row.attendees || []).map(function (attendee) {
    return text(attendee && attendee.emailAddress && attendee.emailAddress.address);
  });
  return {
    source: "meeting",
    provider: "microsoft",
    externalId: id,
    threadId: id,
    subject: text(row.subject),
    body: text(row.bodyPreview),
    occurredAt: text(row.start && row.start.dateTime),
    emails: uniqueCaptureEmails([graphAddress(row.organizer), mailboxEmail].concat(attendeeEmails)),
    createdBy: mailboxEmail || graphAddress(row.organizer),
  };
}

export async function fetchMicrosoftCaptureItems(opts: {
  accessToken: string;
  mailboxEmail?: string;
  limit?: number;
}): Promise<CrmCaptureItem[]> {
  const top = Number.isFinite(opts.limit) && (opts.limit as number) > 0 ? Math.min(Math.floor(opts.limit as number), 50) : 25;
  const mailboxEmail = text(opts.mailboxEmail);
  const [mail, events] = await Promise.all([
    graphGet<{ value?: GraphMessage[] }>(
      opts.accessToken,
      "/me/messages?$top=" +
        top +
        "&$select=id,conversationId,subject,bodyPreview,from,toRecipients,ccRecipients,receivedDateTime&$orderby=receivedDateTime desc"
    ),
    graphGet<{ value?: GraphEvent[] }>(
      opts.accessToken,
      "/me/events?$top=" +
        top +
        "&$select=id,subject,bodyPreview,start,organizer,attendees&$orderby=start/dateTime desc"
    ),
  ]);
  const out: CrmCaptureItem[] = [];
  const messages = Array.isArray(mail.value) ? mail.value : [];
  for (let i = 0; i < messages.length; i++) {
    const item = mapGraphMessage(messages[i], mailboxEmail);
    if (item) out.push(item);
  }
  const rows = Array.isArray(events.value) ? events.value : [];
  for (let i = 0; i < rows.length; i++) {
    const item = mapGraphEvent(rows[i], mailboxEmail);
    if (item) out.push(item);
  }
  return out;
}

async function googleGet<T>(accessToken: string, url: string): Promise<T> {
  const res = await fetch(url, { headers: { Authorization: "Bearer " + accessToken } });
  const json = (await res.json().catch(function () {
    return {};
  })) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error((json.error && json.error.message) || "Google API request failed");
  return json;
}

function mapGmailMessage(row: GmailMessage, mailboxEmail: string): CrmCaptureItem | null {
  const id = text(row.id);
  if (!id) return null;
  const headers = row.payload && row.payload.headers;
  const emails = uniqueCaptureEmails(
    emailsFromHeader(headerValue(headers, "From"))
      .concat(emailsFromHeader(headerValue(headers, "To")))
      .concat(emailsFromHeader(headerValue(headers, "Cc")))
      .concat([mailboxEmail])
  );
  const internal = Number(row.internalDate);
  return {
    source: "email",
    provider: "google",
    externalId: id,
    threadId: text(row.threadId),
    subject: headerValue(headers, "Subject"),
    body: text(row.snippet),
    occurredAt: Number.isFinite(internal) && internal > 0 ? new Date(internal).toISOString() : "",
    emails: emails,
    createdBy: mailboxEmail,
  };
}

function mapGoogleEvent(row: GoogleEvent, mailboxEmail: string): CrmCaptureItem | null {
  const id = text(row.id);
  if (!id) return null;
  const attendeeEmails = (row.attendees || []).map(function (attendee) {
    return text(attendee && attendee.email);
  });
  return {
    source: "meeting",
    provider: "google",
    externalId: id,
    threadId: id,
    subject: text(row.summary),
    body: text(row.description).slice(0, 8000),
    occurredAt: text(row.start && (row.start.dateTime || row.start.date)),
    emails: uniqueCaptureEmails([text(row.organizer && row.organizer.email), mailboxEmail].concat(attendeeEmails)),
    createdBy: mailboxEmail,
  };
}

export async function fetchGoogleCaptureItems(opts: {
  accessToken: string;
  mailboxEmail?: string;
  limit?: number;
}): Promise<CrmCaptureItem[]> {
  const top = Number.isFinite(opts.limit) && (opts.limit as number) > 0 ? Math.min(Math.floor(opts.limit as number), 50) : 25;
  const mailboxEmail = text(opts.mailboxEmail);
  const list = await googleGet<{ messages?: Array<{ id?: string }> }>(
    opts.accessToken,
    "https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=" + top
  );
  const ids = Array.isArray(list.messages) ? list.messages : [];
  const out: CrmCaptureItem[] = [];
  const take = Math.min(ids.length, top);
  for (let i = 0; i < take; i++) {
    const id = text(ids[i].id);
    if (!id) continue;
    const message = await googleGet<GmailMessage>(
      opts.accessToken,
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/" + encodeURIComponent(id) + "?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Subject"
    );
    const item = mapGmailMessage(message, mailboxEmail);
    if (item) out.push(item);
  }
  const now = new Date();
  const windowStart = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const events = await googleGet<{ items?: GoogleEvent[] }>(
    opts.accessToken,
    "https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=" +
      top +
      "&singleEvents=true&orderBy=startTime&timeMin=" +
      encodeURIComponent(windowStart)
  );
  const rows = Array.isArray(events.items) ? events.items : [];
  for (let i = 0; i < rows.length; i++) {
    const item = mapGoogleEvent(rows[i], mailboxEmail);
    if (item) out.push(item);
  }
  return out;
}

export async function fetchCaptureItems(opts: {
  provider: CrmCaptureProvider;
  accessToken: string;
  mailboxEmail?: string;
  limit?: number;
}): Promise<CrmCaptureItem[]> {
  if (opts.provider === "microsoft") return fetchMicrosoftCaptureItems(opts);
  return fetchGoogleCaptureItems(opts);
}

export function parseCaptureIngestBody(body: unknown): CrmCaptureItem[] {
  const record = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const raw = Array.isArray(body)
    ? body
    : Array.isArray(record.items)
      ? record.items
      : Array.isArray(record.messages)
        ? record.messages
        : [];
  const out: CrmCaptureItem[] = [];
  for (let i = 0; i < raw.length; i++) {
    const row = raw[i] && typeof raw[i] === "object" ? (raw[i] as Record<string, unknown>) : null;
    if (!row) continue;
    const emails = uniqueCaptureEmails(
      row.emails != null ? row.emails : row.participants != null ? row.participants : row.attendees
    );
    const source = text(row.source || row.type || row.kind).toLowerCase();
    const provider = text(row.provider).toLowerCase();
    const externalId = text(row.externalId || row.external_id || row.id);
    if (!externalId) continue;
    out.push({
      source: source === "meeting" || source === "event" ? "meeting" : "email",
      provider: provider === "google" || provider === "gmail" ? "google" : "microsoft",
      externalId: externalId,
      threadId: text(row.threadId || row.thread_id || row.conversationId),
      subject: text(row.subject || row.title),
      body: text(row.body || row.preview || row.snippet),
      occurredAt: text(row.occurredAt || row.occurred_at || row.receivedAt || row.start),
      emails: emails,
      createdBy: text(row.createdBy || row.created_by),
    });
  }
  return out;
}
