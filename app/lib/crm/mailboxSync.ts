import { captureMailboxItems } from "./mailboxCapture";
import type { CrmMailboxItem, CrmMailboxProvider } from "./mailboxModel";
import { loadMailboxSecret, markMailboxSync } from "./mailboxStore";

function headerList(payload: Record<string, unknown>, name: string): string[] {
  const headers = Array.isArray(payload.payload)
    ? []
    : ((payload.payload as Record<string, unknown> | undefined)?.headers as Array<Record<string, unknown>> | undefined);
  const list = headers || (payload.headers as Array<Record<string, unknown>> | undefined) || [];
  const out: string[] = [];
  for (let i = 0; i < list.length; i++) {
    if (String(list[i].name || "").toLowerCase() !== name) continue;
    const raw = String(list[i].value || "");
    const parts = raw.split(",");
    for (let p = 0; p < parts.length; p++) {
      const match = parts[p].match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
      if (match) out.push(match[0]);
    }
  }
  return out;
}

async function googleItems(accessToken: string): Promise<CrmMailboxItem[]> {
  const items: CrmMailboxItem[] = [];
  const listRes = await fetch(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=15&q=newer_than:7d",
    { headers: { Authorization: "Bearer " + accessToken } }
  );
  const list = (await listRes.json()) as { messages?: Array<{ id: string }> };
  const messages = list.messages || [];
  for (let i = 0; i < messages.length; i++) {
    const res = await fetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/" +
        encodeURIComponent(messages[i].id) +
        "?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Subject&metadataHeaders=Date",
      { headers: { Authorization: "Bearer " + accessToken } }
    );
    const msg = (await res.json()) as Record<string, unknown>;
    const participants = headerList(msg, "from")
      .concat(headerList(msg, "to"))
      .concat(headerList(msg, "cc"));
    items.push({
      kind: "email",
      subject: headerList(msg, "subject")[0] || String(msg.snippet || "Email"),
      body: String(msg.snippet || ""),
      occurredAt: headerList(msg, "date")[0] || "",
      participants: participants,
      source: "google",
      sourceId: String(messages[i].id),
    });
  }
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const calRes = await fetch(
    "https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=15&singleEvents=true&orderBy=startTime&timeMin=" +
      encodeURIComponent(since),
    { headers: { Authorization: "Bearer " + accessToken } }
  );
  const cal = (await calRes.json()) as { items?: Array<Record<string, unknown>> };
  const events = cal.items || [];
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const attendees = Array.isArray(ev.attendees) ? ev.attendees : [];
    const emails: string[] = [];
    for (let a = 0; a < attendees.length; a++) {
      const email = String((attendees[a] as Record<string, unknown>).email || "");
      if (email) emails.push(email);
    }
    const start = (ev.start as Record<string, unknown> | undefined) || {};
    items.push({
      kind: "meeting",
      subject: String(ev.summary || "Meeting"),
      body: String(ev.description || ev.location || ""),
      occurredAt: String(start.dateTime || start.date || ""),
      participants: emails,
      source: "google",
      sourceId: String(ev.id || "event-" + i),
    });
  }
  return items;
}

async function microsoftItems(accessToken: string): Promise<CrmMailboxItem[]> {
  const items: CrmMailboxItem[] = [];
  const mailRes = await fetch(
    "https://graph.microsoft.com/v1.0/me/messages?$top=15&$select=id,subject,bodyPreview,from,toRecipients,ccRecipients,receivedDateTime",
    { headers: { Authorization: "Bearer " + accessToken } }
  );
  const mail = (await mailRes.json()) as { value?: Array<Record<string, unknown>> };
  const messages = mail.value || [];
  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    const emails: string[] = [];
    const from = msg.from as Record<string, unknown> | undefined;
    const fromAddr = from && (from.emailAddress as Record<string, unknown> | undefined);
    if (fromAddr && fromAddr.address) emails.push(String(fromAddr.address));
    const buckets = [msg.toRecipients, msg.ccRecipients];
    for (let b = 0; b < buckets.length; b++) {
      const list = Array.isArray(buckets[b]) ? buckets[b] : [];
      for (let r = 0; r < list.length; r++) {
        const addr = (list[r] as Record<string, unknown>).emailAddress as Record<string, unknown> | undefined;
        if (addr && addr.address) emails.push(String(addr.address));
      }
    }
    items.push({
      kind: "email",
      subject: String(msg.subject || "Email"),
      body: String(msg.bodyPreview || ""),
      occurredAt: String(msg.receivedDateTime || ""),
      participants: emails,
      source: "microsoft",
      sourceId: String(msg.id || "mail-" + i),
    });
  }
  const evRes = await fetch(
    "https://graph.microsoft.com/v1.0/me/events?$top=15&$select=id,subject,bodyPreview,start,attendees",
    { headers: { Authorization: "Bearer " + accessToken } }
  );
  const evJson = (await evRes.json()) as { value?: Array<Record<string, unknown>> };
  const events = evJson.value || [];
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const attendees = Array.isArray(ev.attendees) ? ev.attendees : [];
    const emails: string[] = [];
    for (let a = 0; a < attendees.length; a++) {
      const addr = (attendees[a] as Record<string, unknown>).emailAddress as Record<string, unknown> | undefined;
      if (addr && addr.address) emails.push(String(addr.address));
    }
    const start = (ev.start as Record<string, unknown> | undefined) || {};
    items.push({
      kind: "meeting",
      subject: String(ev.subject || "Meeting"),
      body: String(ev.bodyPreview || ""),
      occurredAt: String(start.dateTime || ""),
      participants: emails,
      source: "microsoft",
      sourceId: String(ev.id || "event-" + i),
    });
  }
  return items;
}

export async function syncMailboxProvider(opts: {
  tenantId: string;
  userId: string;
  createdBy?: string | null;
  provider: CrmMailboxProvider;
}) {
  const secret = await loadMailboxSecret(opts.tenantId, opts.userId, opts.provider);
  if (!secret) throw new Error("Connect " + (opts.provider === "microsoft" ? "Outlook" : "Google") + " first.");
  try {
    const items = opts.provider === "microsoft" ? await microsoftItems(secret.accessToken) : await googleItems(secret.accessToken);
    const result = await captureMailboxItems({
      tenantId: opts.tenantId,
      createdBy: opts.createdBy,
      items: items,
    });
    await markMailboxSync(opts.tenantId, opts.userId, opts.provider);
    return result;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Sync failed";
    await markMailboxSync(opts.tenantId, opts.userId, opts.provider, msg);
    throw err;
  }
}
