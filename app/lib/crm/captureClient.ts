/**
 * Browser client for mailbox + calendar capture.
 * Import captureModel only — never capture.ts (Neon / tokens).
 */

import {
  CRM_CAPTURE_API,
  parseCrmCaptureProvider,
  publicMailboxLastError,
  type CrmCaptureProvider,
  type CrmMailboxStatus,
} from "./captureModel";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function mapMailbox(value: unknown): CrmMailboxStatus | null {
  const row = asRecord(value);
  if (!row) return null;
  const provider = parseCrmCaptureProvider(row.provider);
  if (!provider) return null;
  const statusRaw = text(row.status).toLowerCase();
  return {
    provider: provider,
    mailboxEmail: text(row.mailboxEmail || row.mailbox_email),
    status: statusRaw === "error" ? "error" : statusRaw === "disconnected" ? "disconnected" : "connected",
    lastSyncAt: text(row.lastSyncAt || row.last_sync_at),
    lastError: publicMailboxLastError(row.lastError || row.last_error),
  };
}

export type CrmCaptureStatus = {
  configured: boolean;
  connected: boolean;
  providers: CrmCaptureProvider[];
  mailboxes: CrmMailboxStatus[];
  error?: string;
  status: number;
};

export async function fetchCrmCaptureStatus(fetcher: typeof fetch = fetch): Promise<CrmCaptureStatus> {
  const res = await fetcher(CRM_CAPTURE_API, { cache: "no-store" });
  const body = await res.json().catch(function () {
    return {};
  });
  const record = asRecord(body) || {};
  const rawProviders = Array.isArray(record.providers) ? record.providers : [];
  const providers: CrmCaptureProvider[] = [];
  for (let i = 0; i < rawProviders.length; i++) {
    const provider = parseCrmCaptureProvider(rawProviders[i]);
    if (provider) providers.push(provider);
  }
  const rawMailboxes = Array.isArray(record.mailboxes) ? record.mailboxes : [];
  const mailboxes: CrmMailboxStatus[] = [];
  for (let i = 0; i < rawMailboxes.length; i++) {
    const mailbox = mapMailbox(rawMailboxes[i]);
    if (mailbox) mailboxes.push(mailbox);
  }
  const connected = record.connected === true || mailboxes.some(function (row) {
    return row.status === "connected";
  });
  return {
    configured: record.configured === true || providers.length > 0,
    connected: connected,
    providers: providers,
    mailboxes: mailboxes,
    error: text(record.error) || (res.ok ? "" : "Failed to load mailbox status"),
    status: res.status,
  };
}

export function crmCaptureConnectHref(provider: CrmCaptureProvider): string {
  return CRM_CAPTURE_API + "/connect?provider=" + encodeURIComponent(provider);
}

export async function postCrmCaptureSync(
  provider?: string | null,
  fetcher: typeof fetch = fetch
): Promise<{ ok: boolean; error?: string; inserted?: number; linked?: number; skipped?: number }> {
  const res = await fetcher(CRM_CAPTURE_API + "/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ provider: provider || undefined }),
  });
  const body = await res.json().catch(function () {
    return {};
  });
  const record = asRecord(body) || {};
  return {
    ok: !!record.ok && res.ok,
    error: text(record.error) || (res.ok ? "" : "Sync failed"),
    inserted: Number(record.inserted || 0),
    linked: Number(record.linked || 0),
    skipped: Number(record.skipped || 0),
  };
}

export async function postCrmCaptureDisconnect(
  provider?: string | null,
  fetcher: typeof fetch = fetch
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetcher(CRM_CAPTURE_API + "/disconnect", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ provider: provider || undefined }),
  });
  const body = await res.json().catch(function () {
    return {};
  });
  const record = asRecord(body) || {};
  return {
    ok: !!record.ok && res.ok,
    error: text(record.error) || (res.ok ? "" : "Disconnect failed"),
  };
}
