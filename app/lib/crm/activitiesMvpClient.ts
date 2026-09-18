/**
 * Browser client for CRM #2 follow-up APIs.
 * Import activitiesMvpModel only — never activitiesMvp.ts (Neon / CRM_DATABASE_URL).
 */

import {
  accountActivitiesApiHref,
  mapCrmFollowUpRow,
  opportunityActivitiesApiHref,
  parseCrmActivityType,
  type CrmActivityType,
  type CrmFollowUp,
} from "./activitiesMvpModel";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function mapActivities(value: unknown): CrmFollowUp[] {
  const rows = Array.isArray(value) ? value : [];
  const out: CrmFollowUp[] = [];
  for (let i = 0; i < rows.length; i++) {
    const mapped = mapCrmFollowUpRow(asRecord(rows[i]));
    if (mapped) out.push(mapped);
  }
  return out;
}

function activitiesHref(opts: { accountCustNum?: string; opportunityId?: string; limit?: number }): string {
  const opportunityId = text(opts.opportunityId);
  const href = opportunityId
    ? opportunityActivitiesApiHref(opportunityId)
    : accountActivitiesApiHref(opts.accountCustNum);
  if (!opts.limit) return href;
  return href + "?limit=" + encodeURIComponent(String(opts.limit));
}

export async function fetchCrmFollowUps(
  opts: { accountCustNum?: string; opportunityId?: string; limit?: number },
  fetcher: typeof fetch = fetch
): Promise<{ activities: CrmFollowUp[]; error?: string; status: number }> {
  const res = await fetcher(activitiesHref(opts), { cache: "no-store" });
  const body = await res.json().catch(function () {
    return {};
  });
  const record = asRecord(body) || {};
  return {
    activities: mapActivities(record.activities),
    error: text(record.error) || (res.ok ? "" : "Failed to load activity"),
    status: res.status,
  };
}

export async function postCrmFollowUp(
  opts: {
    accountCustNum?: string;
    opportunityId?: string;
    type?: CrmActivityType | string;
    body: string;
    followUpAt?: string;
  },
  fetcher: typeof fetch = fetch
): Promise<{ activity: CrmFollowUp | null; error?: string; status: number }> {
  const opportunityId = text(opts.opportunityId);
  const href = opportunityId
    ? opportunityActivitiesApiHref(opportunityId)
    : accountActivitiesApiHref(opts.accountCustNum);
  const res = await fetcher(href, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      accountCustNum: text(opts.accountCustNum) || undefined,
      opportunityId: opportunityId || undefined,
      type: parseCrmActivityType(opts.type),
      body: opts.body,
      followUpAt: text(opts.followUpAt) || undefined,
    }),
  });
  const body = await res.json().catch(function () {
    return {};
  });
  const record = asRecord(body) || {};
  return {
    activity: mapCrmFollowUpRow(asRecord(record.activity)),
    error: text(record.error) || (res.ok ? "" : "Failed to add activity"),
    status: res.status,
  };
}
