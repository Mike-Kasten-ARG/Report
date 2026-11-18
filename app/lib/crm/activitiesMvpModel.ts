/**
 * CRM #2 follow-up model — client-safe. No CRM_DATABASE_URL, no neon.
 * Persistence lives in activitiesMvp.ts.
 * Hard rule: no commission fields or copy. Not a CRM object.
 */

import { polishStoredText } from "../format/quality";
import { crmAccountHref } from "./accountsRoutes";
import { crmOpportunityHref } from "./opportunityRoutes";
import { crmRouteStatus } from "./schemaErrors";
import { todayItemTitle as salespersonTodayTitle } from "./todayPresentation";

export const CRM_ACTIVITIES_TABLE = "public.crm_activities";
export const CRM_TODAY_HREF = "/crm/today";
export const CRM_TODAY_API = "/api/crm/today";
export const CRM_TODAY_TZ = "America/New_York";
export const CRM_ACTIVITY_TYPES = ["call", "email", "note"] as const;
export type CrmActivityType = (typeof CRM_ACTIVITY_TYPES)[number];
export const DEFAULT_CRM_ACTIVITY_TYPE: CrmActivityType = "note";
export const CRM_TODAY_DUE_FILTERS = ["overdue", "today", "upcoming"] as const;
export type CrmTodayDueFilter = (typeof CRM_TODAY_DUE_FILTERS)[number];

export type CrmFollowUp = {
  id: string;
  tenantId: string;
  accountCustNum: string;
  accountId: string;
  nteCustomerId: string;
  account_id: string;
  opportunityId: string;
  type: CrmActivityType | "next_action" | "meeting";
  body: string;
  followUpAt: string;
  follow_up_at: string;
  date: string;
  createdBy: string;
  createdAt: string;
  href: string;
  source?: string;
  externalId?: string;
  provider?: string;
  subject?: string;
};

export type CrmTodayKind = CrmActivityType | "activity" | "opportunity" | "next_action" | "meeting";

export type CrmTodayItem = CrmFollowUp & {
  kind: CrmTodayKind;
  label: string;
  due: CrmTodayDueFilter;
  /** Real crm_activities.id when this card came from an activity reminder. */
  activityId?: string;
  nextAction?: string;
  next_action?: string;
  /** Live public.crm_opportunities.stage — same source as opp detail. */
  stage?: string;
  title?: string;
  name?: string;
  accountName?: string;
  account_name?: string;
  opportunityName?: string;
  opportunity_name?: string;
  contactId?: string;
  contact_id?: string;
  contactName?: string;
  contact_name?: string;
  phone?: string;
  phoneNumber?: string;
  phone_number?: string;
};

const TYPE_ALIASES: Record<string, CrmActivityType> = {
  call: "call",
  call_log: "call",
  calllog: "call",
  phone: "call",
  email: "email",
  mail: "email",
  note: "note",
  notes: "note",
};

function text(value: unknown, fallback = ""): string {
  const out = String(value == null ? "" : value).trim();
  return out || fallback;
}

export function crmMissingColumnError(table: string, column: string, ddl: string): string {
  return (
    "TODO(backend): ADD COLUMN " +
    column +
    " on " +
    table +
    " (see app/lib/crm/schema.sql — " +
    ddl +
    "). Do not ALTER NTE_* tables. App does not ADD COLUMN at request time."
  );
}

export function parseCrmActivityType(
  value: unknown,
  fallback: CrmActivityType = DEFAULT_CRM_ACTIVITY_TYPE
): CrmActivityType {
  const raw = text(value)
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  return TYPE_ALIASES[raw] || fallback;
}

export function requireCrmActivityType(value: unknown): CrmActivityType {
  const raw = text(value)
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  const parsed = TYPE_ALIASES[raw];
  if (!parsed) throw new Error("type must be call, email, or note");
  return parsed;
}

export function requireCrmFollowUpBody(value: unknown): string {
  const body = String(value == null ? "" : value).trim();
  if (!body) throw new Error("body is required");
  if (body.length > 8000) throw new Error("body is too long");
  return body;
}

export function requireAccountCustNum(value: unknown): string {
  const id = text(value).slice(0, 160);
  if (!id) throw new Error("accountCustNum is required");
  return id;
}

export function requireOpportunityId(value: unknown): string {
  const id = text(value).slice(0, 160);
  if (!id) throw new Error("opportunityId is required");
  return id;
}

export const CRM_FOLLOW_UP_CLIENT_400 = new Set([
  "Select a tenant",
  "type must be call, email, or note",
  "body is required",
  "body is too long",
  "accountCustNum is required",
  "opportunityId is required",
  "followUpAt must be an ISO date",
  "due must be overdue, today, or upcoming",
  "opportunity has no account",
  "opportunity does not belong to this account",
]);

export const CRM_FOLLOW_UP_CLIENT_404 = new Set(["Account not found", "Opportunity not found"]);

export function crmFollowUpClientError(msg: string): boolean {
  return CRM_FOLLOW_UP_CLIENT_400.has(String(msg || ""));
}

export function crmFollowUpHttpStatus(msg: string): number {
  const text = String(msg || "");
  if (crmRouteStatus(text) === 503) return 503;
  if (CRM_FOLLOW_UP_CLIENT_404.has(text)) return 404;
  return crmFollowUpClientError(text) ? 400 : 500;
}

export function parseFollowUpAt(value: unknown): string | null {
  const raw = text(value);
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw + "T12:00:00.000Z";
  const d = new Date(raw);
  if (!isNaN(d.getTime())) return d.toISOString();
  throw new Error("followUpAt must be an ISO date");
}

export function crmLocalIsoDate(now?: Date): string {
  const d = now || new Date();
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: CRM_TODAY_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

export function parseCrmTodayDueFilter(value: unknown): CrmTodayDueFilter | "all" | null {
  const raw = text(value)
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (!raw) return null;
  if (raw === "all") return "all";
  if (raw === "overdue") return "overdue";
  if (raw === "today" || raw === "due_today" || raw === "due") return "today";
  if (raw === "upcoming" || raw === "future") return "upcoming";
  throw new Error("due must be overdue, today, or upcoming");
}

export function crmNyDateKey(value: unknown): string {
  const raw = text(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const iso = isoStamp(value);
  if (iso) {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: CRM_TODAY_TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(iso));
  }
  return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
}

export function classifyCrmTodayDue(followUpAt: unknown, asOf?: string | null): CrmTodayDueFilter {
  const day = crmNyDateKey(followUpAt);
  const today = text(asOf) || crmLocalIsoDate();
  if (day && day < today) return "overdue";
  if (day && day > today) return "upcoming";
  return "today";
}

export function compareCrmTodayItems(
  a: Pick<CrmTodayItem, "followUpAt" | "createdAt" | "id" | "kind">,
  b: Pick<CrmTodayItem, "followUpAt" | "createdAt" | "id" | "kind">
): number {
  const leftDay = crmNyDateKey(a.followUpAt);
  const rightDay = crmNyDateKey(b.followUpAt);
  if (leftDay < rightDay) return -1;
  if (leftDay > rightDay) return 1;
  const leftAt = isoStamp(a.followUpAt) || a.followUpAt || "";
  const rightAt = isoStamp(b.followUpAt) || b.followUpAt || "";
  if (leftAt < rightAt) return -1;
  if (leftAt > rightAt) return 1;
  if (a.createdAt < b.createdAt) return -1;
  if (a.createdAt > b.createdAt) return 1;
  if (a.id < b.id) return -1;
  if (a.id > b.id) return 1;
  if (a.kind < b.kind) return -1;
  if (a.kind > b.kind) return 1;
  return 0;
}

export function crmFollowUpHref(opts: { accountCustNum?: string | null; opportunityId?: string | null }): string {
  const opportunityId = text(opts.opportunityId);
  if (opportunityId) return crmOpportunityHref(opportunityId);
  const accountCustNum = text(opts.accountCustNum);
  if (accountCustNum) return crmAccountHref(accountCustNum);
  return CRM_TODAY_HREF;
}

export function accountActivitiesApiHref(accountCustNum?: string | null): string {
  const id = text(accountCustNum);
  if (!id) return "/api/crm/accounts";
  return "/api/crm/accounts/" + encodeURIComponent(id) + "/activities";
}

export function opportunityActivitiesApiHref(opportunityId?: string | null): string {
  const id = text(opportunityId);
  if (!id) return "/api/crm/opportunities";
  return "/api/crm/opportunities/" + encodeURIComponent(id) + "/activities";
}

export function isoStamp(value: unknown): string {
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const d = new Date(String(value || ""));
  if (!isNaN(d.getTime())) return d.toISOString();
  return "";
}

export function followUpDateKey(value: unknown): string {
  const iso = isoStamp(value);
  if (iso) return iso.slice(0, 10);
  const raw = text(value);
  return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
}

export function mapCrmFollowUpRow(row: Record<string, unknown> | null | undefined): CrmFollowUp | null {
  if (!row) return null;
  const id = text(row.id);
  if (!id) return null;
  const accountCustNum = text(
    row.account_cust_num != null
      ? row.account_cust_num
      : row.accountCustNum != null
        ? row.accountCustNum
        : row.customer_id != null
          ? row.customer_id
          : row.customerId
  );
  const opportunityId = text(row.opportunity_id != null ? row.opportunity_id : row.opportunityId);
  const followUpAt = isoStamp(row.follow_up_at != null ? row.follow_up_at : row.followUpAt);
  const rawType = text(row.type != null ? row.type : row.note_type != null ? row.note_type : row.noteType)
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  return withLiveFollowUpAliases({
    id: id,
    tenantId: text(row.tenant_id != null ? row.tenant_id : row.tenantId),
    accountCustNum: accountCustNum,
    opportunityId: opportunityId,
    type: rawType === "meeting" || rawType === "meet" ? ("meeting" as const) : parseCrmActivityType(rawType),
    body: polishStoredText(row.body == null ? (row.note == null ? "" : row.note) : row.body),
    followUpAt: followUpAt,
    createdBy: text(row.created_by != null ? row.created_by : row.createdBy),
    createdAt: isoStamp(row.created_at != null ? row.created_at : row.createdAt),
    href: crmFollowUpHref({ accountCustNum: accountCustNum, opportunityId: opportunityId }),
    source: text(row.source),
    externalId: text(row.external_id != null ? row.external_id : row.externalId),
    provider: text(row.provider),
    subject: text(row.subject),
  });
}

/** LIVE /crm/today parser reads accountId / nteCustomerId / follow_up_at, not only accountCustNum. */
export function withLiveFollowUpAliases<T extends { accountCustNum: string; followUpAt: string }>(
  row: T
): T & { accountId: string; nteCustomerId: string; account_id: string; follow_up_at: string; date: string } {
  const accountId = text(row.accountCustNum);
  return {
    ...row,
    accountId: accountId,
    nteCustomerId: accountId,
    account_id: accountId,
    follow_up_at: row.followUpAt,
    date: followUpDateKey(row.followUpAt),
  };
}

export function todayEmptyCopy(): { title: string; body: string } {
  return {
    title: "Nothing due today",
    body: "Follow-ups from Account and Opportunity activity, plus opportunity next actions, land here when they are due.",
  };
}

export function crmActivityTypeLabel(value: unknown): string {
  const raw = text(value)
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (raw === "meeting" || raw === "meet") return "Meeting";
  const type = parseCrmActivityType(value);
  if (type === "call") return "Call";
  if (type === "email") return "Email";
  return "Note";
}

export function crmActivityComposePlaceholder(type: CrmActivityType): string {
  if (type === "call") return "What did you discuss?";
  if (type === "email") return "What did you send or receive?";
  return "Add a note or next step";
}

export function crmActivityComposeSubmit(type: CrmActivityType): string {
  if (type === "call") return "Log call";
  if (type === "email") return "Log email";
  return "Add note";
}

export function formatCrmDay(value: unknown): string {
  const key = followUpDateKey(value);
  if (!key) return "—";
  const d = new Date(key + "T12:00:00.000Z");
  if (isNaN(d.getTime())) return key;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(d);
}

export function formatCrmStamp(value: unknown): string {
  const iso = isoStamp(value);
  if (!iso) return "Never";
  const day = formatCrmDay(iso);
  const time = iso.length >= 16 ? iso.slice(11, 16) : "";
  return time ? day + " · " + time : day;
}

export function latestTouchAt(rows: CrmFollowUp[]): string {
  let latest = "";
  for (let i = 0; i < rows.length; i++) {
    const stamp = isoStamp(rows[i].createdAt);
    if (stamp && stamp > latest) latest = stamp;
  }
  return latest;
}

export function nextOpenFollowUpAt(rows: CrmFollowUp[], asOf?: string): string {
  const today = followUpDateKey(asOf) || crmLocalIsoDate();
  let next = "";
  for (let i = 0; i < rows.length; i++) {
    const due = followUpDateKey(rows[i].followUpAt);
    if (!due || due < today) continue;
    if (!next || due < next) next = due;
  }
  return next;
}

export function sortFollowUpsNewestFirst(rows: CrmFollowUp[]): CrmFollowUp[] {
  const out = rows.slice();
  out.sort(function (a, b) {
    if (a.createdAt < b.createdAt) return 1;
    if (a.createdAt > b.createdAt) return -1;
    return 0;
  });
  return out;
}

export function splitTodayFollowUps(
  rows: CrmTodayItem[],
  asOf?: string
): { overdue: CrmTodayItem[]; dueToday: CrmTodayItem[]; upcoming: CrmTodayItem[] } {
  const overdue: CrmTodayItem[] = [];
  const dueToday: CrmTodayItem[] = [];
  const upcoming: CrmTodayItem[] = [];
  for (let i = 0; i < rows.length; i++) {
    const bucket = rows[i].due || classifyCrmTodayDue(rows[i].followUpAt, asOf);
    if (bucket === "overdue") overdue.push(rows[i]);
    else if (bucket === "upcoming") upcoming.push(rows[i]);
    else dueToday.push(rows[i]);
  }
  return { overdue: overdue, dueToday: dueToday, upcoming: upcoming };
}

export function todayItemEntityKind(row: Pick<CrmTodayItem, "kind" | "opportunityId">): "account" | "opportunity" {
  if (row.kind === "opportunity" || row.kind === "next_action" || text(row.opportunityId)) return "opportunity";
  return "account";
}

export function lookupLiveOpportunityStage(stages: Record<string, string>, opportunityId?: string | null): string {
  const id = text(opportunityId);
  if (!id) return "";
  const direct = text(stages[id]);
  if (direct) return direct;
  const lower = id.toLowerCase();
  const folded = text(stages[lower]);
  if (folded) return folded;
  const keys = Object.keys(stages);
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === lower) return text(stages[keys[i]]);
  }
  return "";
}

/** Stamp current opportunity stage onto Today cards so chips do not default to Lead. */
export function applyLiveOpportunityStages<T extends { opportunityId?: string | null; stage?: string }>(
  items: T[],
  stages: Record<string, string>
): T[] {
  if (!items.length) return items;
  const out: T[] = [];
  for (let i = 0; i < items.length; i++) {
    const row = items[i];
    const stage = lookupLiveOpportunityStage(stages, row.opportunityId);
    if (!stage) {
      out.push(row);
      continue;
    }
    out.push({ ...row, stage: stage });
  }
  return out;
}

export function todayItemTitle(
  row: Pick<CrmTodayItem, "opportunityId" | "accountCustNum"> &
    Partial<
      Pick<
        CrmTodayItem,
        | "title"
        | "name"
        | "accountName"
        | "account_name"
        | "opportunityName"
        | "opportunity_name"
        | "contactName"
        | "contact_name"
      >
    >
): string {
  return salespersonTodayTitle(row);
}

export function todaySummaryCopy(opts: { asOf?: string; overdue: number; dueToday: number }): string {
  const parts: string[] = [];
  if (opts.asOf) parts.push("Due " + formatCrmDay(opts.asOf));
  if (opts.overdue) parts.push(opts.overdue === 1 ? "1 overdue" : String(opts.overdue) + " overdue");
  if (opts.dueToday) parts.push(opts.dueToday === 1 ? "1 today" : String(opts.dueToday) + " today");
  return parts.join(" · ");
}
