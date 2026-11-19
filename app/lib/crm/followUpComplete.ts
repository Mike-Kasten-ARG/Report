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
import { crmRouteStatus } from "./schemaErrors";

export const CRM_FOLLOW_UPS_COMPLETE_API = "/api/crm/follow-ups/complete";
export const CRM_FOLLOW_UP_COMPLETE_NOTE = "Completed — no further follow-up";
export const CRM_FOLLOW_UP_RESCHEDULE_NOTE = "Rescheduled follow-up";
export const CRM_FOLLOWUP_COMPLETED_EVENT = "followup.completed";
export const CRM_FOLLOWUP_RESCHEDULED_EVENT = "followup.rescheduled";
export const CRM_FOLLOW_UP_NOT_FOUND = "Follow-up not found";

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

export type CrmFollowUpLoadedActivity = {
  id: string;
  accountCustNum: string;
  opportunityId: string;
};

export type CrmFollowUpLoadedOpportunity = {
  id: string;
  nteCustomerId: string;
};

export type CrmFollowUpSqlStatement = {
  text: string;
  params: unknown[];
  kind?: "clear" | "persist";
};

export class CrmFollowUpClientError extends Error {
  readonly status: number;
  readonly name = "CrmFollowUpClientError";
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function crmFollowUpNotFound(): CrmFollowUpClientError {
  return new CrmFollowUpClientError(404, CRM_FOLLOW_UP_NOT_FOUND);
}

export function crmFollowUpBadRequest(message: string): CrmFollowUpClientError {
  return new CrmFollowUpClientError(400, message);
}

export function isCrmFollowUpClientError(value: unknown): value is CrmFollowUpClientError {
  if (!value || typeof value !== "object") return false;
  const row = value as { name?: unknown; status?: unknown; message?: unknown };
  return row.name === "CrmFollowUpClientError" && typeof row.status === "number";
}

/** Typed 4xx only. Setup messages stay 503. Everything else is 500 — never regex the text. */
export function crmFollowUpCompleteHttpStatus(error: unknown): number {
  if (isCrmFollowUpClientError(error)) return error.status;
  const orig =
    error && typeof error === "object" && "message" in error
      ? String((error as { message?: unknown }).message || "")
      : "";
  return crmRouteStatus(orig);
}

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

export function isNextActionTodayItem(row: Pick<CrmTodayItem, "id" | "kind" | "type">): boolean {
  return row.kind === "next_action" || row.type === "next_action" || isOppNextFollowUpId(row.id);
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
      followUpAt = parsed ? crmNyDateKey(parsed) : "";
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
 * Never prefer a client-supplied account over the row.
 */
export function preferCrmFollowUpAccountId(opts: {
  opportunityAccount?: string | null;
  writeAccount?: string | null;
  activityAccount?: string | null;
}): string {
  const opportunityAccount = text(opts.opportunityAccount);
  const activityAccount = text(opts.activityAccount);
  if (isCrmAccountLookupId(opportunityAccount)) return opportunityAccount;
  if (isCrmAccountLookupId(activityAccount)) return activityAccount;
  return opportunityAccount || activityAccount || text(opts.writeAccount);
}

export function followUpAccountsAgree(
  bodyAccount: string,
  activityAccount?: string | null,
  opportunityAccount?: string | null
): boolean {
  const body = text(bodyAccount).toLowerCase();
  if (!body) return true;
  const aliases = [activityAccount, opportunityAccount].map(function (value) {
    return text(value).toLowerCase();
  });
  return aliases.indexOf(body) >= 0;
}

/**
 * Derive account/opp from the loaded rows. Scope-check client account first.
 * Missing, out-of-scope, and body-mismatch all throw the same 404.
 */
export function resolveCrmFollowUpCompleteTargetFromRows(opts: {
  write: CrmFollowUpCompleteWrite;
  scope?: CrmBookScope | null;
  activity?: CrmFollowUpLoadedActivity | null;
  opportunity?: CrmFollowUpLoadedOpportunity | null;
}): CrmFollowUpCompleteTarget {
  const write = opts.write;
  const bodyAccount = text(write.accountId);
  const bodyOpp = text(write.opportunityId);
  if (bodyAccount && !followUpCompleteAllowed({ scope: opts.scope, accountCustNum: bodyAccount })) {
    throw crmFollowUpNotFound();
  }

  if (write.activityId) {
    if (!opts.activity) throw crmFollowUpNotFound();
    const activityAccount = text(opts.activity.accountCustNum);
    const activityOpp = text(opts.activity.opportunityId);
    if (!activityAccount || !followUpCompleteAllowed({ scope: opts.scope, accountCustNum: activityAccount })) {
      throw crmFollowUpNotFound();
    }
    if (bodyOpp && bodyOpp !== activityOpp) throw crmFollowUpNotFound();
    if (bodyAccount && !followUpAccountsAgree(bodyAccount, activityAccount, opts.opportunity && opts.opportunity.nteCustomerId)) {
      throw crmFollowUpNotFound();
    }
    if (activityOpp && !opts.opportunity) throw crmFollowUpNotFound();
    if (opts.opportunity && opts.opportunity.id !== activityOpp) throw crmFollowUpNotFound();
    const accountCustNum = preferCrmFollowUpAccountId({
      opportunityAccount: opts.opportunity && opts.opportunity.nteCustomerId,
      activityAccount: activityAccount,
    });
    if (!accountCustNum) throw crmFollowUpNotFound();
    return {
      activityId: opts.activity.id,
      opportunityId: activityOpp,
      accountCustNum: accountCustNum,
    };
  }

  if (bodyOpp) {
    if (!opts.opportunity) throw crmFollowUpNotFound();
    const oppAccount = text(opts.opportunity.nteCustomerId);
    if (!oppAccount || !followUpCompleteAllowed({ scope: opts.scope, accountCustNum: oppAccount })) {
      throw crmFollowUpNotFound();
    }
    if (bodyAccount && !followUpAccountsAgree(bodyAccount, "", oppAccount)) throw crmFollowUpNotFound();
    return { activityId: "", opportunityId: opts.opportunity.id, accountCustNum: oppAccount };
  }

  if (!bodyAccount) throw crmFollowUpNotFound();
  return { activityId: "", opportunityId: "", accountCustNum: bodyAccount };
}

export function todayDedupeKey(row: Pick<CrmTodayItem, "id" | "opportunityId" | "followUpAt" | "kind" | "type">): string {
  const opportunityId = text(row.opportunityId).toLowerCase();
  const day = crmNyDateKey(row.followUpAt);
  if (opportunityId && day && isNextActionTodayItem(row)) return "opp-next:" + opportunityId + "|" + day;
  return "id:" + text(row.id);
}

function oppDayKey(row: Pick<CrmTodayItem, "opportunityId" | "followUpAt">): string {
  const opportunityId = text(row.opportunityId).toLowerCase();
  const day = crmNyDateKey(row.followUpAt);
  if (!opportunityId || !day) return "";
  return opportunityId + "|" + day;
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

/** Merge one activity reminder with one opp-next card on the same opportunity + due day. */
export function dedupeTodayFollowUps(items: CrmTodayItem[]): CrmTodayItem[] {
  const stamped: CrmTodayItem[] = [];
  for (let i = 0; i < items.length; i++) {
    const row = items[i];
    stamped.push({
      ...row,
      activityId: followUpActivityIdFromRow(row) || row.activityId || "",
    });
  }
  const nextAt: Record<string, number> = {};
  for (let i = 0; i < stamped.length; i++) {
    if (!isNextActionTodayItem(stamped[i])) continue;
    const key = oppDayKey(stamped[i]);
    if (key && nextAt[key] == null) nextAt[key] = i;
  }
  const skip: Record<number, true> = {};
  const merged: Record<number, CrmTodayItem> = {};
  const pairedNext: Record<string, true> = {};
  for (let i = 0; i < stamped.length; i++) {
    const row = stamped[i];
    if (isNextActionTodayItem(row)) continue;
    const key = oppDayKey(row);
    if (!key || pairedNext[key]) continue;
    const nextIndex = nextAt[key];
    if (nextIndex == null) continue;
    merged[nextIndex] = preferTodaySurvivor(stamped[nextIndex], row);
    skip[i] = true;
    pairedNext[key] = true;
  }
  const out: CrmTodayItem[] = [];
  for (let i = 0; i < stamped.length; i++) {
    if (skip[i]) continue;
    out.push(merged[i] || stamped[i]);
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

export function requireTenantMatchers(matchers: string[]): string[] {
  if (!matchers || !matchers.length) {
    throw new Error("CRM follow-up writes require a tenant matcher");
  }
  return matchers;
}

/** Blank tenant ids must not fall through to the YB matcher list. */
export function requireCrmFollowUpTenantId(tenantId: unknown): string {
  const id = text(tenantId);
  if (!id) {
    return requireTenantMatchers([])[0];
  }
  return id;
}

function tenantInSql(column: string, matchers: string[], params: unknown[]): string {
  const list = requireTenantMatchers(matchers);
  const placeholders: string[] = [];
  for (let i = 0; i < list.length; i++) {
    params.push(list[i]);
    placeholders.push("$" + params.length);
  }
  return "TRIM(" + ident(column) + "::text) IN (" + placeholders.join(", ") + ")";
}

function followUpAtNyDateSql(followUpAtColumn: string, timezone: string): string {
  return (
    "(" +
    ident(followUpAtColumn) +
    "::timestamptz AT TIME ZONE '" +
    timezone.replace(/'/g, "") +
    "')::date"
  );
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
    orParts.push("(" + oppMatch + " AND " + followUpAtNyDateSql(opts.followUpAtColumn, opts.timezone) + " <= $" + params.length + "::date)");
  }
  if (!orParts.length) {
    parts.push("FALSE");
  } else {
    parts.push("(" + orParts.join(" OR ") + ")");
  }
  return {
    kind: "clear",
    text:
      "UPDATE public.crm_activities SET " +
      ident(opts.followUpAtColumn) +
      " = NULL WHERE " +
      parts.join(" AND ") +
      " RETURNING " +
      ident(opts.idColumn),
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
  mode?: CrmFollowUpWriteMode;
}): CrmFollowUpSqlStatement {
  if (!opts.tenantColumn) {
    throw new Error("CRM follow-up writes require an opportunity tenant column");
  }
  const params: unknown[] = [];
  const sets: string[] = [];
  if (opts.nextActionColumn) {
    params.push(opts.nextAction || null);
    sets.push(ident(opts.nextActionColumn) + " = $" + params.length);
  }
  params.push(opts.nextActionDue || null);
  const duePlaceholder = "$" + params.length;
  sets.push(ident(opts.nextActionDueColumn) + " = " + duePlaceholder);
  const where = [ident(opts.idColumn) + "::text = $" + (params.push(opts.opportunityId), params.length)];
  where.push(tenantInSql(opts.tenantColumn, opts.tenantMatchers, params));
  if (opts.mode === "reschedule") {
    const change: string[] = [ident(opts.nextActionDueColumn) + " IS DISTINCT FROM " + duePlaceholder];
    if (opts.nextActionColumn) {
      change.push(ident(opts.nextActionColumn) + " IS DISTINCT FROM $1");
    }
    where.push("(" + change.join(" OR ") + ")");
  } else {
    const open: string[] = [ident(opts.nextActionDueColumn) + " IS NOT NULL"];
    if (opts.nextActionColumn) open.push(ident(opts.nextActionColumn) + " IS NOT NULL");
    where.push("(" + open.join(" OR ") + ")");
  }
  return {
    kind: "clear",
    text: "UPDATE public.crm_opportunities SET " + sets.join(", ") + " WHERE " + where.join(" AND ") + " RETURNING " + ident(opts.idColumn),
    params: params,
  };
}

export function followUpShouldPersistNote(clearedRows: unknown): boolean {
  const list = Array.isArray(clearedRows) ? clearedRows : [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i] as { length?: unknown; rows?: unknown } | null;
    if (row && typeof row.length === "number" && row.length > 0) return true;
    if (row && Array.isArray(row.rows) && row.rows.length > 0) return true;
  }
  return false;
}

export function followUpCompleteAuditSummary(opts: { opportunityId?: string; activityId?: string }): string {
  if (opts.opportunityId) return "Follow-up completed: " + opts.opportunityId;
  if (opts.activityId) return "Follow-up completed: " + opts.activityId;
  return "Follow-up completed";
}

export function followUpRescheduleAuditSummary(opts: { opportunityId?: string; activityId?: string }): string {
  if (opts.opportunityId) return "Follow-up rescheduled: " + opts.opportunityId;
  if (opts.activityId) return "Follow-up rescheduled: " + opts.activityId;
  return "Follow-up rescheduled";
}
