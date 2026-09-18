import type { CrmActivityNote } from "./activityModel";
import { mapCrmActivityRow } from "./activityModel";
import { buildCrmQuickLogPayload, CRM_ACTIVITIES_API, type CrmQuickLogPayload } from "./quickLog";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

/** POST /api/crm/activities (alias of /api/crm/activity). */
export async function postCrmQuickLog(
  input: {
    entityType: string;
    entityId: string;
    entityName?: string;
    nteCustomerId?: string;
    noteType?: string;
    body: string;
  },
  fetcher: typeof fetch = fetch
): Promise<{
  note: CrmActivityNote | null;
  lastTouchAt: string;
  payload: CrmQuickLogPayload;
  error?: string;
  status: number;
}> {
  const payload = buildCrmQuickLogPayload(input);
  const res = await fetcher(CRM_ACTIVITIES_API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(function () {
    return {};
  });
  const record = asRecord(body) || {};
  return {
    note: mapCrmActivityRow(asRecord(record.note)),
    lastTouchAt: text(record.lastTouchAt),
    payload: payload,
    error: text(record.error) || (res.ok ? "" : "Failed to log activity"),
    status: res.status,
  };
}
