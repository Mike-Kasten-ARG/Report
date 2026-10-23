/**
 * Today follow-up client. WD persist hooks (do not invent a second store):
 *   fetchFieldFollowUps(date)
 *   logFieldActivity({ accountId, opportunityId, type: "call"|"email"|"note", body, followUpAt })
 *   patchOpportunityNextAction(opportunityId, { stage, nextAction, nextActionAt })
 */
import { applyLiveOpportunityStages } from "./activitiesMvpModel";
import { followUpWithSalespersonLabels } from "./todayPresentation";
import { fetchCrmActivity, postCrmActivity } from "./activityClient";
import type { CrmActivityNote, CrmActivityNoteType } from "./activityModel";
import { mapCrmActivityRow } from "./activityModel";
import {
  composeFallbackFollowUps,
  crmAccountActivitiesApi,
  crmActivityPatchApi,
  crmFollowUpsApi,
  crmTodayFollowUpsApi,
  crmOpportunityActivitiesApi,
  crmFollowUpsCompleteApi,
  crmOpportunityNextActionApi,
  fieldActivityFromNote,
  isMissingCoder4Route,
  parseCrmFieldActivity,
  parseCrmFieldActivityList,
  parseCrmFieldFollowUpList,
  parseCrmFieldActivityType,
  parseIsoDateParam,
  todayStageChipValue,
  type CrmFieldActivity,
  type CrmFieldActivityWrite,
  type CrmFieldFollowUp,
  type CrmFieldNextActionWrite,
  type CrmFieldSource,
} from "./fieldPath";
import type { CrmOpportunity, CrmOpportunityStage } from "./opportunityModel";
import { parseOpportunityStage } from "./opportunityModel";
import { crmOpportunityApiHref, CRM_OPPORTUNITIES_API_HREF } from "./opportunityRoutes";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

async function readBody(res: Response): Promise<Record<string, unknown>> {
  const body = await res.json().catch(function () {
    return {};
  });
  return asRecord(body) || {};
}

function failMessage(record: Record<string, unknown>, fallback: string, ok: boolean): string {
  return text(record.error) || (ok ? "" : fallback);
}

export async function fetchFieldFollowUps(
  date: string,
  fetcher: typeof fetch = fetch
): Promise<{
  date: string;
  followUps: CrmFieldFollowUp[];
  source: CrmFieldSource;
  error: string;
  status: number;
}> {
  const day = parseIsoDateParam(date, date);
  const urls = [crmTodayFollowUpsApi(day), crmFollowUpsApi(day)];
  for (let i = 0; i < urls.length; i++) {
    const res = await fetcher(urls[i], { cache: "no-store" });
    const record = await readBody(res);
    if (res.ok) {
      const parsed = parseCrmFieldFollowUpList(record);
      let followUps = parsed.followUps;
      try {
        followUps = await stampFollowUpsWithLiveOpportunityStages(parsed.followUps, fetcher);
      } catch {
        followUps = parsed.followUps;
      }
      return {
        date: parsed.date || day,
        followUps: followUps,
        source: "coder4",
        error: "",
        status: res.status,
      };
    }
    if (!isMissingCoder4Route(res.status)) {
      return {
        date: day,
        followUps: [],
        source: "coder4",
        error: failMessage(record, "Failed to load follow-ups", false),
        status: res.status,
      };
    }
  }

  const [opps, activity] = await Promise.all([
    fetchOpenOpportunities(fetcher),
    fetchCrmActivity({ limit: 80 }, fetcher),
  ]);
  const followUps = composeFallbackFollowUps({
    today: day,
    opportunities: opps.opportunities,
    notes: activity.notes,
  });
  const error = opps.error && activity.error ? opps.error : "";
  return {
    date: day,
    followUps: followUps,
    source: "fallback",
    error: error,
    status: error ? Math.max(opps.status, activity.status) : 200,
  };
}

export async function fetchEntityActivities(
  opts: { accountId?: string; opportunityId?: string },
  fetcher: typeof fetch = fetch
): Promise<{ activities: CrmFieldActivity[]; source: CrmFieldSource; error: string; status: number }> {
  const opportunityId = text(opts.opportunityId);
  const accountId = text(opts.accountId);
  const url = opportunityId
    ? crmOpportunityActivitiesApi(opportunityId)
    : accountId
      ? crmAccountActivitiesApi(accountId)
      : "";
  if (url) {
    const res = await fetcher(url, { cache: "no-store" });
    const record = await readBody(res);
    if (res.ok) {
      return {
        activities: parseCrmFieldActivityList(record),
        source: "coder4",
        error: "",
        status: res.status,
      };
    }
    if (!isMissingCoder4Route(res.status)) {
      return {
        activities: [],
        source: "coder4",
        error: failMessage(record, "Failed to load activities", false),
        status: res.status,
      };
    }
  }

  const activity = await fetchCrmActivity(
    {
      entityType: opportunityId ? "opportunity" : accountId ? "account" : undefined,
      entityId: opportunityId || accountId,
      nteCustomerId: accountId,
      limit: 40,
    },
    fetcher
  );
  return {
    activities: activity.notes.map(fieldActivityFromNote),
    source: "fallback",
    error: activity.error || "",
    status: activity.status,
  };
}

export async function logFieldActivity(
  input: {
    accountId?: string;
    opportunityId?: string;
    entityName?: string;
    type: CrmActivityNoteType;
    body: string;
    subject?: string;
    followUpAt?: string;
  },
  fetcher: typeof fetch = fetch
): Promise<{ activity: CrmFieldActivity | null; source: CrmFieldSource; error: string; status: number }> {
  const opportunityId = text(input.opportunityId);
  const accountId = text(input.accountId);
  const payload: CrmFieldActivityWrite = {
    type: parseCrmFieldActivityType(input.type),
    body: input.body,
    subject: input.subject,
    followUpAt: input.followUpAt,
  };
  const url = opportunityId
    ? crmOpportunityActivitiesApi(opportunityId)
    : accountId
      ? crmAccountActivitiesApi(accountId)
      : "";
  if (url) {
    const res = await fetcher(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: payload.type,
        noteType: payload.type,
        body: payload.body,
        subject: payload.subject,
        follow_up_at: payload.followUpAt || undefined,
        followUpAt: payload.followUpAt || undefined,
      }),
    });
    const record = await readBody(res);
    if (res.ok) {
      return {
        activity: parseCrmFieldActivity(record.activity || record.note),
        source: "coder4",
        error: "",
        status: res.status,
      };
    }
    if (!isMissingCoder4Route(res.status)) {
      return {
        activity: null,
        source: "coder4",
        error: failMessage(record, "Failed to log activity", false),
        status: res.status,
      };
    }
  }

  if (!accountId && !opportunityId) {
    return { activity: null, source: "fallback", error: "Pick an account or opportunity", status: 400 };
  }
  if (!accountId && opportunityId) {
    return {
      activity: null,
      source: "fallback",
      error: "Logging on an opportunity waits on the sales activity API. Log on the account for now.",
      status: 404,
    };
  }

  const saved = await postCrmActivity(
    {
      entityType: "account",
      entityId: accountId,
      entityName: input.entityName,
      nteCustomerId: accountId,
      noteType: input.type,
      body: input.body,
    },
    fetcher
  );
  return {
    activity: saved.note ? fieldActivityFromNote(saved.note) : null,
    source: "fallback",
    error: saved.error || "",
    status: saved.status,
  };
}

export async function patchFieldActivity(
  activityId: string,
  write: { completed?: boolean; body?: string; subject?: string },
  fetcher: typeof fetch = fetch
): Promise<{ activity: CrmFieldActivity | null; source: CrmFieldSource; error: string; status: number }> {
  const id = text(activityId);
  if (!id) return { activity: null, source: "coder4", error: "activity id is required", status: 400 };
  const res = await fetcher(crmActivityPatchApi(id), {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(write),
  });
  const record = await readBody(res);
  if (res.ok) {
    return {
      activity: parseCrmFieldActivity(record.activity || record.note),
      source: "coder4",
      error: "",
      status: res.status,
    };
  }
  if (!isMissingCoder4Route(res.status)) {
    return {
      activity: null,
      source: "coder4",
      error: failMessage(record, "Failed to update activity", false),
      status: res.status,
    };
  }
  return {
    activity: null,
    source: "fallback",
    error: write.completed ? "Marked done on this phone. Completing in the book waits on the sales activity API." : "Edit waits on the sales activity API.",
    status: 200,
  };
}

export async function completeFieldFollowUp(
  input: {
    activityId?: string;
    opportunityId?: string;
    accountId?: string;
    note?: string;
    mode?: "complete" | "reschedule";
    followUpAt?: string;
    nextAction?: string;
  },
  fetcher: typeof fetch = fetch
): Promise<{ ok: boolean; error: string; status: number; queued?: boolean }> {
  const res = await fetcher(crmFollowUpsCompleteApi(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      activityId: text(input.activityId) || undefined,
      opportunityId: text(input.opportunityId) || undefined,
      accountId: text(input.accountId) || undefined,
      note: text(input.note) || undefined,
      mode: input.mode || "complete",
      followUpAt: text(input.followUpAt) || undefined,
      nextAction: text(input.nextAction) || undefined,
    }),
  });
  const record = await readBody(res);
  if (res.ok) {
    return { ok: true, error: "", status: res.status };
  }
  if (isMissingCoder4Route(res.status)) {
    return { ok: false, error: "Completing this follow-up waits on the sales follow-up API.", status: res.status };
  }
  return { ok: false, error: failMessage(record, "Failed to complete follow-up", false), status: res.status };
}

export async function patchOpportunityNextAction(
  opportunityId: string,
  write: CrmFieldNextActionWrite,
  fetcher: typeof fetch = fetch
): Promise<{
  stage: string;
  nextAction: string;
  source: CrmFieldSource;
  error: string;
  status: number;
}> {
  const id = text(opportunityId);
  if (!id) {
    return { stage: "", nextAction: "", source: "coder4", error: "opportunity id is required", status: 400 };
  }
  const res = await fetcher(crmOpportunityNextActionApi(id), {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      stage: write.stage,
      nextAction: write.nextAction,
      next_action: write.nextAction,
      nextActionAt: write.nextActionAt,
      next_action_at: write.nextActionAt,
      lostReason: write.lostReason,
      lost_reason: write.lostReason,
    }),
  });
  const record = await readBody(res);
  if (res.ok) {
    const opp = asRecord(record.opportunity) || record;
    return {
      stage: text(opp.stage) || text(write.stage),
      nextAction: text(opp.nextAction != null ? opp.nextAction : opp.next_action) || text(write.nextAction),
      source: "coder4",
      error: "",
      status: res.status,
    };
  }
  if (!isMissingCoder4Route(res.status)) {
    return {
      stage: "",
      nextAction: "",
      source: "coder4",
      error: failMessage(record, "Failed to update next action", false),
      status: res.status,
    };
  }

  const fallbackRes = await fetcher(crmOpportunityApiHref(id), {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      stage: write.stage,
      notes: write.nextAction,
      lostReason: write.lostReason,
    }),
  });
  const fallbackBody = await readBody(fallbackRes);
  const fallbackOpp = asRecord(fallbackBody.opportunity) || fallbackBody;
  return {
    stage: text(fallbackOpp.stage) || text(write.stage),
    nextAction: text(write.nextAction),
    source: "fallback",
    error: fallbackRes.ok ? "" : failMessage(fallbackBody, "Failed to update stage", false),
    status: fallbackRes.status,
  };
}

export async function fetchCrmOpportunity(
  opportunityId: string,
  fetcher: typeof fetch = fetch
): Promise<{ id: string; stage: string; error: string; status: number }> {
  const id = text(opportunityId);
  if (!id) return { id: "", stage: "", error: "opportunity id is required", status: 400 };
  const res = await fetcher(crmOpportunityApiHref(id), { cache: "no-store" });
  const record = await readBody(res);
  const opp = asRecord(record.opportunity) || record;
  return {
    id: text(opp.id) || id,
    stage: todayStageChipValue(opp.stage) || text(opp.stage),
    error: failMessage(record, "Failed to load opportunity", res.ok),
    status: res.status,
  };
}

async function stampFollowUpsWithLiveOpportunityStages(
  followUps: CrmFieldFollowUp[],
  fetcher: typeof fetch
): Promise<CrmFieldFollowUp[]> {
  const opportunityIds: string[] = [];
  const seen: Record<string, true> = {};
  for (let i = 0; i < followUps.length; i++) {
    const id = text(followUps[i].opportunityId);
    if (!id) continue;
    const key = id.toLowerCase();
    if (seen[key]) continue;
    seen[key] = true;
    opportunityIds.push(id);
  }
  if (!opportunityIds.length) return followUps;
  const stages: Record<string, string> = {};
  let listed: { opportunities: CrmOpportunity[] } = { opportunities: [] };
  try {
    listed = await fetchOpenOpportunities(fetcher);
  } catch {
    listed = { opportunities: [] };
  }
  const oppsById: Record<string, CrmOpportunity> = {};
  for (let i = 0; i < listed.opportunities.length; i++) {
    const opp = listed.opportunities[i];
    const id = text(opp.id);
    if (!id) continue;
    oppsById[id] = opp;
    oppsById[id.toLowerCase()] = opp;
    const stage = todayStageChipValue(opp.stage) || text(opp.stage);
    if (!stage) continue;
    stages[id] = parseOpportunityStage(stage);
    stages[id.toLowerCase()] = parseOpportunityStage(stage);
  }
  for (let i = 0; i < opportunityIds.length && i < 12; i++) {
    const id = opportunityIds[i];
    if (todayStageChipValue(stages[id]) || todayStageChipValue(stages[id.toLowerCase()])) continue;
    let one: { stage: string };
    try {
      one = await fetchCrmOpportunity(id, fetcher);
    } catch {
      continue;
    }
    if (!one.stage) continue;
    stages[id] = parseOpportunityStage(one.stage);
    stages[id.toLowerCase()] = parseOpportunityStage(one.stage);
  }
  const staged = applyLiveOpportunityStages(followUps, stages);
  return staged.map(function (row) {
    const opp = row.opportunityId ? oppsById[row.opportunityId] || oppsById[row.opportunityId.toLowerCase()] : null;
    if (!opp) return row;
    return followUpWithSalespersonLabels(row, {
      accountName: row.accountName || opp.accountName,
      opportunityName: row.opportunityName || opp.name,
      name: opp.name,
      contactId: row.contactId || opp.contactId,
      nextAction: row.nextAction || opp.nextAction || opp.notes,
    });
  });
}

export async function fetchOpenOpportunities(
  fetcher: typeof fetch = fetch
): Promise<{ opportunities: CrmOpportunity[]; error: string; status: number }> {
  const res = await fetcher(CRM_OPPORTUNITIES_API_HREF, { cache: "no-store" });
  const record = await readBody(res);
  const rows = Array.isArray(record.opportunities) ? record.opportunities : [];
  const opportunities: CrmOpportunity[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = asRecord(rows[i]);
    if (!row || !text(row.id)) continue;
    opportunities.push(row as unknown as CrmOpportunity);
  }
  return {
    opportunities: opportunities,
    error: failMessage(record, "Failed to load opportunities", res.ok),
    status: res.status,
  };
}

export function mapNoteRow(value: unknown): CrmActivityNote | null {
  return mapCrmActivityRow(asRecord(value));
}

export type { CrmOpportunityStage };
