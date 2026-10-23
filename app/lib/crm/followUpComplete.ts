/**
 * Today follow-up complete / reschedule — client-safe.
 * Persistence lives in followUpCompleteStore.ts.
 * Completing clears crm_activities.follow_up_at and crm_opportunities.next_action_due.
 * No stage move. Never ALTER NTE_*.
 */

import { crmScopeAllowsCustomer, type CrmBookScope } from "../auth/crmRoles";
import {
  classifyCrmTodayDue,
  crmNyDateKey,
  parseFollowUpAt,
  type CrmTodayItem,
} from "./activitiesMvpModel";

export const CRM_FOLLOW_UPS_COMPLETE_API = "/api/crm/follow-ups/complete";
export const CRM_FOLLOW_UP_COMPLETE_NOTE = "Completed — no further follow-up";
export const CRM_FOLLOW_UP_RESCHEDULE_NOTE = "Rescheduled follow-up";
export const CRM_FOLLOWUP_COMPLETED_EVENT = "followup.completed";
export const CRM_FOLLOWUP_RESCHEDULED_EVENT = "followup.rescheduled";

export const CRM_FOLLOW_UP_WRITE_MODES = ["complete", "reschedule"] as const;
export type CrmFollowUpWriteMode = (typeof CRM_FOLLOW_UP_WRITE_MODES)[number];

export type CrmFollowUpCompleteWrite = {
  mode: CrmFollowUpWriteMode;
  activityId: string;
  opportunityId: string;
  accountId: string;
  note: string;
  followUpAt: string;
  nextAction: string;
};

export type CrmFollowUpCompleteTarget = {
  activityId: string;
  opportunityId: string;
  accountCustNum: string;
};

export type CrmFollowUpSqlStatement = {
  text: string;
  params: unknown[];
};

function text(value: unknown, fallback = ""): string {
  const out = String(value == null ? "" : value).trim();
  return out || fallback;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function parseCrmFollowUpWriteMode(value: unknown): CrmFollowUpWriteMode {
  return text(value).toLowerCase() === "reschedule" ? "reschedule" : "complete";
}

export function isOppNextFollowUpId(value: unknown): boolean {
  return /^opp-next:/i.test(text(value));
}

export function followUpActivityIdFromRow(row: {
  id?: string | null;
  activityId?: string | null;
  activity_id?: string | null;
  kind?: string | null;
}): string {
  const explicit = text(row.activityId != null ? row.activityId : row.activity_id);
  if (explicit && !isOppNextFollowUpId(explicit)) {
    return explicit.replace(/^act:/i, "");
  }
  const id = text(row.id);
  if (!id || isOppNextFollowUpId(id)) return "";
  if (/^act:/i.test(id)) return id.slice(4);
  return id;
}

export function parseCrmFollowUpCompleteWrite(body: unknown): CrmFollowUpCompleteWrite | { error: string } {
  const row = asRecord(body);
  if (!row) return { error: "Invalid body" };
  const mode = parseCrmFollowUpWriteMode(row.mode);
  const activityId = followUpActivityIdFromRow({
    id: text(row.activityId != null ? row.activityId : row.activity_id),
    activityId: text(row.activityId != null ? row.activityId : row.activity_id),
  });
  const opportunityId = text(row.opportunityId != null ? row.opportunityId : row.opportunity_id);
  const accountId = text(
    row.accountId != null
      ? row.accountId
      : row.account_id != null
        ? row.account_id
        : row.accountCustNum != null
          ? row.accountCustNum
          : row.account_cust_num
  );
  if (!activityId && !opportunityId && !accountId) {
    return { error: "activityId or opportunityId is required" };
  }
  let followUpAt = "";
  if (row.followUpAt != null || row.follow_up_at != null || row.nextActionAt != null || row.next_action_at != null) {
    try {
      const parsed = parseFollowUpAt(
        row.followUpAt != null
          ? row.followUpAt
          : row.follow_up_at != null
            ? row.follow_up_at
            : row.nextActionAt != null
              ? row.nextActionAt
              : row.next_action_at
      );
      followUpAt = parsed ? parsed.slice(0, 10) : "";
    } catch {
      return { error: "followUpAt must be an ISO date" };
    }
  }
  if (mode === "reschedule" && !followUpAt) {
    return { error: "followUpAt is required to reschedule" };
  }
  const note = text(row.note != null ? row.note : row.body);
  const nextAction = text(row.nextAction != null ? row.nextAction : row.next_action);
  return {
    mode: mode,
    activityId: activityId,
    opportunityId: opportunityId,
    accountId: accountId,
    note: note,
    followUpAt: mode === "complete" ? "" : followUpAt,
    nextAction: mode === "complete" ? "" : nextAction,
  };
}

export function followUpCompleteNote(note?: string): string {
  const extra = text(note);
  if (!extra) return CRM_FOLLOW_UP_COMPLETE_NOTE;
  if (extra.indexOf(CRM_FOLLOW_UP_COMPLETE_NOTE) === 0) return extra;
  return CRM_FOLLOW_UP_COMPLETE_NOTE + "\n" + extra;
}

export function followUpRescheduleNote(nextAction?: string): string {
  const extra = text(nextAction);
  return extra ? CRM_FOLLOW_UP_RESCHEDULE_NOTE + ": " + extra : CRM_FOLLOW_UP_RESCHEDULE_NOTE;
}

export function followUpCompleteAllowed(opts: {
  scope?: CrmBookScope | null;
  accountCustNum?: string | null;
}): boolean {
  return crmScopeAllowsCustomer(opts.scope, opts.accountCustNum);
}

/** nte_customer.id is uuid on Hermes; activity.account_cust_num may be a padded cust num. */
export function isCrmAccountLookupId(value: unknown): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text(value));
}

/**
 * Parent checks look up nte_customer.id. Prefer the opportunity uuid over a
 * customer-number stamped on the activity so Complete does not 404.
 */
export function preferCrmFollowUpAccountId(opts: {
  opportunityAccount?: string | null;
  writeAccount?: string | null;
  activityAccount?: string | null;
}): string {
  const opportunityAccount = text(opts.opportunityAccount);
  const writeAccount = text(opts.writeAccount);
  const activityAccount = text(opts.activityAccount);
  if (isCrmAccountLookupId(opportunityAccount)) return opportunityAccount;
  if (isCrmAccountLookupId(writeAccount)) return writeAccount;
  if (isCrmAccountLookupId(activityAccount)) return activityAccount;
  return opportunityAccount || writeAccount || activityAccount;
}

export function todayDedupeKey(row: Pick<CrmTodayItem, "id" | "opportunityId" | "followUpAt">): string {
  const opportunityId = text(row.opportunityId).toLowerCase();
  const day = crmNyDateKey(row.followUpAt);
  if (opportunityId && day) return "opp:" + opportunityId + "|" + day;
  return "id:" + text(row.id);
}

function preferTodaySurvivor(current: CrmTodayItem, incoming: CrmTodayItem): CrmTodayItem {
  const currentActivity = followUpActivityIdFromRow(current);
  const incomingActivity = followUpActivityIdFromRow(incoming);
  const base = currentActivity ? current : incomingActivity ? incoming : current;
  const activityId = currentActivity || incomingActivity || "";
  const opportunityId = text(base.opportunityId) || text(current.opportunityId) || text(incoming.opportunityId);
  return {
    ...base,
    activityId: activityId,
    opportunityId: opportunityId,
    nextAction: text(base.nextAction) || text(current.nextAction) || text(incoming.nextAction) || base.nextAction,
    next_action: text(base.next_action) || text(current.next_action) || text(incoming.next_action) || base.next_action,
  };
}

/** Collapse an activity reminder and opp-next card that share opportunity + due day. */
export function dedupeTodayFollowUps(items: CrmTodayItem[]): CrmTodayItem[] {
  const out: CrmTodayItem[] = [];
  const indexByKey: Record<string, number> = {};
  for (let i = 0; i < items.length; i++) {
    const row = items[i];
    const stamped: CrmTodayItem = {
      ...row,
      activityId: followUpActivityIdFromRow(row) || row.activityId || "",
    };
    const key = todayDedupeKey(stamped);
    const existing = indexByKey[key];
    if (existing == null) {
      indexByKey[key] = out.length;
      out.push(stamped);
      continue;
    }
    out[existing] = preferTodaySurvivor(out[existing], stamped);
  }
  return out;
}

export function followUpDueOnOrBefore(followUpAt: unknown, asOf: string): boolean {
  const day = crmNyDateKey(followUpAt);
  if (!day) return false;
  return day <= asOf;
}

export function completeClearsTodayItem(
  row: Pick<CrmTodayItem, "id" | "activityId" | "opportunityId" | "followUpAt" | "kind" | "accountCustNum">,
  target: CrmFollowUpCompleteTarget,
  asOf: string
): boolean {
  const activityId = followUpActivityIdFromRow(row);
  if (target.activityId && activityId && activityId === target.activityId) return true;
  if (target.opportunityId && text(row.opportunityId) === target.opportunityId) {
    if (row.kind === "next_action" || isOppNextFollowUpId(row.id)) return true;
    return followUpDueOnOrBefore(row.followUpAt, asOf);
  }
  return false;
}

export function applyFollowUpCompleteToToday(
  items: CrmTodayItem[],
  target: CrmFollowUpCompleteTarget,
  asOf: string
): CrmTodayItem[] {
  return items.filter(function (row) {
    return !completeClearsTodayItem(row, target, asOf);
  });
}

export function applyFollowUpRescheduleToToday(
  items: CrmTodayItem[],
  target: CrmFollowUpCompleteTarget,
  nextDue: string,
  asOf: string
): CrmTodayItem[] {
  const remaining = applyFollowUpCompleteToToday(items, target, asOf);
  const due = text(nextDue);
  if (!due) return remaining;
  const moved: CrmTodayItem = {
    id: target.activityId ? "act:" + target.activityId : "opp-next:" + target.opportunityId,
    tenantId: "",
    accountCustNum: target.accountCustNum,
    accountId: target.accountCustNum,
    nteCustomerId: target.accountCustNum,
    account_id: target.accountCustNum,
    opportunityId: target.opportunityId,
    activityId: target.activityId,
    type: target.opportunityId ? "next_action" : "note",
    body: followUpRescheduleNote(),
    followUpAt: due,
    follow_up_at: due,
    date: due,
    createdBy: "",
    createdAt: due,
    href: "",
    kind: target.opportunityId ? "next_action" : "note",
    label: "Follow-up",
    due: classifyCrmTodayDue(due, asOf),
  };
  remaining.push(moved);
  return remaining;
}

function ident(name: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error("Invalid CRM column");
  }
  return '"' + name.replace(/"/g, '""') + '"';
}

function tenantInSql(column: string, matchers: string[], params: unknown[]): string {
  if (!matchers.length) return "TRUE";
  const placeholders: string[] = [];
  for (let i = 0; i < matchers.length; i++) {
    params.push(matchers[i]);
    placeholders.push("$" + params.length);
  }
  return "TRIM(" + ident(column) + "::text) IN (" + placeholders.join(", ") + ")";
}

export function buildClearActivityFollowUpSql(opts: {
  tenantColumn: string;
  idColumn: string;
  followUpAtColumn: string;
  opportunityColumn?: string | null;
  tenantMatchers: string[];
  activityId?: string | null;
  opportunityId?: string | null;
  asOf: string;
  timezone: string;
}): CrmFollowUpSqlStatement {
  const params: unknown[] = [];
  const parts = [tenantInSql(opts.tenantColumn, opts.tenantMatchers, params)];
  parts.push(ident(opts.followUpAtColumn) + " IS NOT NULL");
  const orParts: string[] = [];
  const activityId = text(opts.activityId);
  const opportunityId = text(opts.opportunityId);
  if (activityId) {
    params.push(activityId);
    orParts.push(ident(opts.idColumn) + "::text = $" + params.length);
  }
  if (opportunityId && opts.opportunityColumn) {
    params.push(opportunityId);
    const oppMatch = ident(opts.opportunityColumn) + "::text = $" + params.length;
    params.push(opts.asOf);
    orParts.push(
      "(" +
        oppMatch +
        " AND (" +
        ident(opts.followUpAtColumn) +
        " AT TIME ZONE '" +
        opts.timezone.replace(/'/g, "") +
        "')::date <= $" +
        params.length +
        "::date)"
    );
  }
  if (!orParts.length) {
    parts.push("FALSE");
  } else {
    parts.push("(" + orParts.join(" OR ") + ")");
  }
  return {
    text:
      "UPDATE public.crm_activities SET " +
      ident(opts.followUpAtColumn) +
      " = NULL WHERE " +
      parts.join(" AND "),
    params: params,
  };
}

export function buildClearOpportunityNextActionSql(opts: {
  tenantColumn?: string | null;
  idColumn: string;
  nextActionColumn?: string | null;
  nextActionDueColumn: string;
  tenantMatchers: string[];
  opportunityId: string;
  nextAction?: string | null;
  nextActionDue?: string | null;
}): CrmFollowUpSqlStatement {
  const params: unknown[] = [];
  const sets: string[] = [];
  if (opts.nextActionColumn) {
    params.push(opts.nextAction || null);
    sets.push(ident(opts.nextActionColumn) + " = $" + params.length);
  }
  params.push(opts.nextActionDue || null);
  sets.push(ident(opts.nextActionDueColumn) + " = $" + params.length);
  const where = [ident(opts.idColumn) + "::text = $" + (params.push(opts.opportunityId), params.length)];
  if (opts.tenantColumn) where.push(tenantInSql(opts.tenantColumn, opts.tenantMatchers, params));
  return {
    text: "UPDATE public.crm_opportunities SET " + sets.join(", ") + " WHERE " + where.join(" AND "),
    params: params,
  };
}

export function followUpCompleteAuditSummary(opts: { opportunityId?: string; activityId?: string }): string {
  if (opts.opportunityId) return "Follow-up completed: " + opts.opportunityId;
  if (opts.activityId) return "Follow-up completed: " + opts.activityId;
  return "Follow-up completed";
}
