import type { CrmAuditEvent } from "./auditModel";
import { CRM_AUDIT_API, mapCrmAuditEventRow } from "./auditModel";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export async function fetchCrmAudit(
  filters: { eventType?: string; limit?: number; offset?: number },
  fetcher: typeof fetch = fetch
): Promise<{
  events: CrmAuditEvent[];
  total: number;
  limit: number;
  offset: number;
  derived: boolean;
  eventTypes: { value: string; label: string }[];
  error?: string;
  status: number;
}> {
  const params = new URLSearchParams();
  if (filters.eventType) params.set("event_type", filters.eventType);
  if (filters.limit) params.set("limit", String(filters.limit));
  if (filters.offset) params.set("offset", String(filters.offset));
  const qs = params.toString();
  const res = await fetcher(CRM_AUDIT_API + (qs ? "?" + qs : ""), { cache: "no-store" });
  const body = await res.json().catch(function () {
    return {};
  });
  const record = asRecord(body) || {};
  const rows = Array.isArray(record.events) ? record.events : [];
  const events: CrmAuditEvent[] = [];
  for (let i = 0; i < rows.length; i++) {
    const mapped = mapCrmAuditEventRow(asRecord(rows[i]));
    if (mapped) events.push(mapped);
  }
  const eventTypes: { value: string; label: string }[] = [];
  const typeRows = Array.isArray(record.eventTypes) ? record.eventTypes : [];
  for (let i = 0; i < typeRows.length; i++) {
    const row = asRecord(typeRows[i]);
    if (!row) continue;
    const value = text(row.value);
    const label = text(row.label) || value;
    if (value) eventTypes.push({ value: value, label: label });
  }
  return {
    events: events,
    total: Number(record.total) || 0,
    limit: Number(record.limit) || filters.limit || 50,
    offset: Number(record.offset) || 0,
    derived: record.derived === true,
    eventTypes: eventTypes,
    error: text(record.error) || (res.ok ? "" : "Failed to load CRM audit"),
    status: res.status,
  };
}
