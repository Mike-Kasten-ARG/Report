import type { CrmActivityNote, CrmActivityNoteType, CrmLastTouch } from "./activityModel";
import { CRM_ACTIVITY_API, mapCrmActivityRow, parseCrmActivityNoteType } from "./activityModel";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export async function fetchCrmActivity(
  filters: {
    entityType?: string;
    entityId?: string;
    nteCustomerId?: string;
    limit?: number;
  },
  fetcher: typeof fetch = fetch
): Promise<{
  notes: CrmActivityNote[];
  lastTouchAt: string;
  lastTouches: CrmLastTouch[];
  error?: string;
  status: number;
}> {
  const params = new URLSearchParams();
  if (filters.entityType) params.set("entityType", filters.entityType);
  if (filters.entityId) params.set("entityId", filters.entityId);
  if (filters.nteCustomerId) params.set("nteCustomerId", filters.nteCustomerId);
  if (filters.limit) params.set("limit", String(filters.limit));
  const qs = params.toString();
  const res = await fetcher(CRM_ACTIVITY_API + (qs ? "?" + qs : ""), { cache: "no-store" });
  const body = await res.json().catch(function () {
    return {};
  });
  const record = asRecord(body) || {};
  const rows = Array.isArray(record.notes) ? record.notes : [];
  const notes: CrmActivityNote[] = [];
  for (let i = 0; i < rows.length; i++) {
    const note = mapCrmActivityRow(rows[i] as Record<string, unknown>);
    if (note) notes.push(note);
  }
  const lastTouches: CrmLastTouch[] = [];
  const touchRows = Array.isArray(record.lastTouches) ? record.lastTouches : [];
  for (let i = 0; i < touchRows.length; i++) {
    const row = asRecord(touchRows[i]);
    if (!row) continue;
    const mapped = mapCrmActivityRow({
      entity_type: row.entityType,
      entity_id: row.entityId,
      entity_name: row.entityName,
      nte_customer_id: row.nteCustomerId,
      created_at: row.lastTouchAt,
      id: "touch",
      note_type: "note",
      body: "",
    });
    if (!mapped) continue;
    lastTouches.push({
      entityType: mapped.entityType,
      entityId: mapped.entityId,
      entityName: mapped.entityName,
      nteCustomerId: mapped.nteCustomerId,
      lastTouchAt: mapped.createdAt,
      href: mapped.href,
    });
  }
  return {
    notes: notes,
    lastTouchAt: text(record.lastTouchAt),
    lastTouches: lastTouches,
    error: text(record.error) || (res.ok ? "" : "Failed to load activity"),
    status: res.status,
  };
}

export async function postCrmActivity(
  input: {
    entityType: string;
    entityId: string;
    entityName?: string;
    nteCustomerId?: string;
    opportunityId?: string;
    noteType?: CrmActivityNoteType | string;
    body: string;
    followUpAt?: string;
    nextAction?: string;
  },
  fetcher: typeof fetch = fetch
): Promise<{ note: CrmActivityNote | null; lastTouchAt: string; error?: string; status: number }> {
  const res = await fetcher(CRM_ACTIVITY_API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      entityType: input.entityType,
      entityId: input.entityId,
      entityName: input.entityName,
      nteCustomerId: input.nteCustomerId,
      opportunityId: input.opportunityId,
      noteType: parseCrmActivityNoteType(input.noteType),
      body: input.body,
      followUpAt: input.followUpAt,
      nextAction: input.nextAction,
    }),
  });
  const body = await res.json().catch(function () {
    return {};
  });
  const record = asRecord(body) || {};
  return {
    note: mapCrmActivityRow(asRecord(record.note)),
    lastTouchAt: text(record.lastTouchAt),
    error: text(record.error) || (res.ok ? "" : "Failed to add note"),
    status: res.status,
  };
}
