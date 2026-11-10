/**
 * Mobile field path contracts for Coder 4 (#2) activity / follow-up APIs.
 * Do not invent a second activity store. Paths stay owned by Coder 4.
 */

import {
  crmActivityEntityHref,
  crmActivityNoteTypeLabel,
  parseCrmActivityNoteType,
  type CrmActivityNote,
} from "./activityModel";
import { CRM_ACCOUNTS_HREF, CRM_ACTIVITY_HREF, CRM_FIELD_HREF, CRM_TODAY_HREF } from "./nav";
import {
  CRM_OPPORTUNITY_STAGES,
  isCrmOpportunityStage,
  parseOpportunityStage,
  type CrmOpportunity,
  type CrmOpportunityStage,
} from "./opportunityModel";
import { crmOpportunityHref } from "./opportunityRoutes";
import { applyTodaySalespersonLabels, isDateOnlyStamp, todayWarehouseAccountNumber } from "./todayPresentation";

export { CRM_FIELD_HREF, CRM_TODAY_HREF };

/** Coder 4 #2 today feed. Try this before the older sales/follow-ups path. */
export const CRM_TODAY_FOLLOW_UPS_API = "/api/crm/today";
export const CRM_FIELD_FOLLOW_UPS_API = "/api/crm/sales/follow-ups";
export const CRM_FIELD_ACTIVITY_API = "/api/crm/activities";

/** MVP write types — call | email | note. Meeting is not on the Coder 4 #2 contract. */
export const CRM_FIELD_ACTIVITY_TYPES = ["call", "email", "note"] as const;
export type CrmFieldActivityType = (typeof CRM_FIELD_ACTIVITY_TYPES)[number];

export const CRM_FIELD_FOLLOW_UP_KINDS = ["call", "email", "note", "next_action"] as const;
export type CrmFieldFollowUpKind = (typeof CRM_FIELD_FOLLOW_UP_KINDS)[number];

export type CrmFieldSource = "coder4" | "fallback";

export type CrmFieldActivity = {
  id: string;
  type: CrmFieldActivityType;
  subject: string;
  body: string;
  completed: boolean;
  completedAt: string;
  followUpAt: string;
  dueAt: string;
  entityType: "account" | "contact" | "opportunity";
  entityId: string;
  accountId: string;
  accountName: string;
  opportunityId: string;
  opportunityName: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  href: string;
};

export type CrmFieldFollowUp = {
  id: string;
  date: string;
  followUpAt: string;
  dueAt: string;
  kind: CrmFieldFollowUpKind;
  title: string;
  body: string;
  completed: boolean;
  accountId: string;
  /** Warehouse inform_customer_id / account_number for the visible "#". UUID stays on accountId. */
  accountCustNum?: string;
  accountName: string;
  opportunityId: string;
  opportunityName: string;
  stage: string;
  nextAction: string;
  contactId: string;
  contactName: string;
  phone: string;
  href: string;
  activityId: string;
  distanceMiles?: number | null;
  /** Original follow-up stamp (ISO) so Today can show due time. */
  dueStamp?: string;
};

export type CrmFieldNextActionWrite = {
  stage?: CrmOpportunityStage;
  nextAction?: string;
  nextActionAt?: string;
  lostReason?: string;
};

export type CrmFieldActivityWrite = {
  type: CrmFieldActivityType;
  body: string;
  subject?: string;
  followUpAt?: string;
  dueAt?: string;
  completed?: boolean;
};

function text(value: unknown, fallback = ""): string {
  const out = String(value == null ? "" : value).trim();
  return out || fallback;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function firstText(row: Record<string, unknown>, keys: string[]): string {
  for (let i = 0; i < keys.length; i++) {
    const value = text(row[keys[i]]);
    if (value) return value;
  }
  return "";
}

function boolish(value: unknown): boolean {
  if (value === true || value === 1) return true;
  const raw = text(value).toLowerCase();
  return raw === "true" || raw === "t" || raw === "yes" || raw === "y" || raw === "1" || raw === "completed" || raw === "done";
}

export function localIsoDate(now?: Date): string {
  const d = now || new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + day;
}

export function parseIsoDateParam(value: unknown, fallback?: string): string {
  const raw = text(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  if (/^\d{4}-\d{2}-\d{2}T/.test(raw)) return raw.slice(0, 10);
  return fallback || "";
}

export function crmFieldHref(opts?: { date?: string | null; log?: boolean; accountId?: string | null; opportunityId?: string | null }): string {
  const params = new URLSearchParams();
  const date = parseIsoDateParam(opts && opts.date);
  if (date) params.set("date", date);
  if (opts && opts.log) params.set("log", "1");
  const accountId = text(opts && opts.accountId);
  const opportunityId = text(opts && opts.opportunityId);
  if (accountId) params.set("account", accountId);
  if (opportunityId) params.set("opp", opportunityId);
  const qs = params.toString();
  return qs ? CRM_TODAY_HREF + "?" + qs : CRM_TODAY_HREF;
}

export function crmAccountActivitiesApi(accountId: string): string {
  return "/api/crm/accounts/" + encodeURIComponent(text(accountId)) + "/activities";
}

export function crmOpportunityActivitiesApi(opportunityId: string): string {
  return "/api/crm/opportunities/" + encodeURIComponent(text(opportunityId)) + "/activities";
}

export function crmActivityPatchApi(activityId: string): string {
  return CRM_FIELD_ACTIVITY_API + "/" + encodeURIComponent(text(activityId));
}

export function crmOpportunityNextActionApi(opportunityId: string): string {
  return "/api/crm/opportunities/" + encodeURIComponent(text(opportunityId)) + "/next-action";
}

export function crmFollowUpsCompleteApi(): string {
  return "/api/crm/follow-ups/complete";
}

export function crmTodayFollowUpsApi(date: string): string {
  return CRM_TODAY_FOLLOW_UPS_API + "?date=" + encodeURIComponent(parseIsoDateParam(date, date));
}

export function crmFollowUpsApi(date: string): string {
  return CRM_FIELD_FOLLOW_UPS_API + "?date=" + encodeURIComponent(parseIsoDateParam(date, date));
}

function followUpActivityIdFromFieldId(id: string): string {
  const raw = text(id);
  if (!raw || /^(opp-next:|opp:|follow-up:|followup:)/i.test(raw)) return "";
  return raw.replace(/^(act:|activity:)/i, "");
}

export function parseFollowUpAt(row: Record<string, unknown> | null | undefined, fallback = ""): string {
  if (!row) return fallback;
  return parseIsoDateParam(
    row.follow_up_at != null
      ? row.follow_up_at
      : row.followUpAt != null
        ? row.followUpAt
        : row.dueAt != null
          ? row.dueAt
          : row.due_at,
    fallback
  );
}

export function isMissingCoder4Route(status: number): boolean {
  return status === 404 || status === 405 || status === 501;
}

export function parseCrmFieldActivityType(value: unknown): CrmFieldActivityType {
  const type = parseCrmActivityNoteType(value);
  if (type === "call" || type === "email" || type === "note") return type;
  return "note";
}

export function crmFieldActivityTypeLabel(value: unknown): string {
  return crmActivityNoteTypeLabel(value);
}

export function parseCrmFieldFollowUpKind(value: unknown): CrmFieldFollowUpKind {
  const raw = text(value)
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (raw === "call" || raw === "phone" || raw === "call_log") return "call";
  if (raw === "email" || raw === "mail") return "email";
  if (raw === "meeting" || raw === "meet") return "note";
  if (raw === "activity") return "note";
  if (
    raw === "next_action" ||
    raw === "nextaction" ||
    raw === "follow_up" ||
    raw === "followup" ||
    raw === "action" ||
    raw === "opportunity"
  ) {
    return "next_action";
  }
  if (raw === "note" || raw === "notes") return "note";
  return "next_action";
}

/** Chip value for Today stage radios. Empty must not become Lead. */
export function todayStageChipValue(stage: unknown): CrmOpportunityStage | "" {
  const raw = text(stage);
  if (!raw) return "";
  return parseOpportunityStage(raw);
}

export function crmFieldFollowUpKindLabel(value: unknown): string {
  const kind = parseCrmFieldFollowUpKind(value);
  if (kind === "call") return "Call";
  if (kind === "email") return "Email";
  if (kind === "note") return "Note";
  return "Follow-up";
}

export function parseCrmFieldActivity(value: unknown): CrmFieldActivity | null {
  const row = asRecord(value);
  if (!row) return null;
  const id = firstText(row, ["id", "activityId", "activity_id"]);
  const accountId = firstText(row, [
    "accountId",
    "account_id",
    "accountCustNum",
    "account_cust_num",
    "nteCustomerId",
    "nte_customer_id",
    "customerId",
    "customer_id",
  ]);
  const opportunityId = firstText(row, ["opportunityId", "opportunity_id", "oppId", "opp_id"]);
  const contactId = firstText(row, ["contactId", "contact_id"]);
  let entityType = text(row.entityType || row.entity_type).toLowerCase();
  let entityId = firstText(row, ["entityId", "entity_id"]);
  if (entityType === "opportunity" || opportunityId) {
    entityType = entityType || "opportunity";
    entityId = entityId || opportunityId;
  } else if (entityType === "contact" || (contactId && !accountId)) {
    entityType = "contact";
    entityId = entityId || contactId;
  } else {
    entityType = "account";
    entityId = entityId || accountId;
  }
  if (!id && !entityId) return null;
  const type = parseCrmFieldActivityType(row.type != null ? row.type : row.noteType != null ? row.noteType : row.note_type);
  const href =
    entityType === "opportunity"
      ? crmOpportunityHref(entityId)
      : entityType === "contact"
        ? crmActivityEntityHref("contact", entityId)
        : accountId
          ? CRM_ACCOUNTS_HREF + "/" + encodeURIComponent(accountId)
          : CRM_ACTIVITY_HREF;
  return {
    id: id,
    type: type,
    subject: firstText(row, ["subject", "title"]),
    body: firstText(row, ["body", "note", "text"]),
    completed: boolish(row.completed != null ? row.completed : row.status),
    completedAt: firstText(row, ["completedAt", "completed_at"]),
    followUpAt: parseFollowUpAt(row),
    dueAt: parseFollowUpAt(row),
    entityType: entityType === "opportunity" || entityType === "contact" ? entityType : "account",
    entityId: entityId,
    accountId: accountId,
    accountName: firstText(row, ["accountName", "account_name", "entityName", "entity_name"]),
    opportunityId: opportunityId,
    opportunityName: firstText(row, ["opportunityName", "opportunity_name"]),
    createdAt: firstText(row, ["createdAt", "created_at"]),
    updatedAt: firstText(row, ["updatedAt", "updated_at"]),
    createdBy: firstText(row, ["createdBy", "created_by"]),
    href: text(row.href, href),
  };
}

export function parseCrmFieldActivityList(value: unknown): CrmFieldActivity[] {
  const row = asRecord(value);
  const raw = row
    ? Array.isArray(row.activities)
      ? row.activities
      : Array.isArray(row.notes)
        ? row.notes
        : []
    : Array.isArray(value)
      ? value
      : [];
  const out: CrmFieldActivity[] = [];
  for (let i = 0; i < raw.length; i++) {
    const mapped = parseCrmFieldActivity(raw[i]);
    if (mapped) out.push(mapped);
  }
  return out;
}

export function parseCrmFieldFollowUp(value: unknown): CrmFieldFollowUp | null {
  const row = asRecord(value);
  if (!row) return null;
  const accountId = firstText(row, [
    "accountId",
    "account_id",
    "accountCustNum",
    "account_cust_num",
    "nteCustomerId",
    "nte_customer_id",
    "customerId",
  ]);
  const opportunityId = firstText(row, ["opportunityId", "opportunity_id", "oppId", "opp_id"]);
  const id = firstText(row, ["id", "followUpId", "follow_up_id"]) || opportunityId || accountId;
  if (!id) return null;
  const followUpAt = parseFollowUpAt(row, parseIsoDateParam(row.date != null ? row.date : row.asOf));
  const date = parseIsoDateParam(row.date != null ? row.date : row.asOf, followUpAt);
  const href = opportunityId
    ? crmOpportunityHref(opportunityId)
    : accountId
      ? CRM_ACCOUNTS_HREF + "/" + encodeURIComponent(accountId)
      : CRM_TODAY_HREF;
  const milesRaw = row.distanceMiles != null ? row.distanceMiles : row.distance_miles;
  const miles = milesRaw == null || milesRaw === "" ? NaN : Number(milesRaw);
  const rawKind = text(row.kind)
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  const kindSource =
    rawKind === "activity" || rawKind === ""
      ? row.type != null
        ? row.type
        : row.noteType != null
          ? row.noteType
          : row.kind
      : rawKind === "opportunity"
        ? "next_action"
        : row.kind != null
          ? row.kind
          : row.type != null
            ? row.type
            : row.noteType;
  const rawDue =
    firstText(row, ["dueAt", "due_at", "followUpAt", "follow_up_at", "dueStamp", "due_stamp"]) || followUpAt || date;
  const dueDay = followUpAt || date;
  const accountCustNum =
    todayWarehouseAccountNumber(
      firstText(row, [
        "accountCustNum",
        "account_cust_num",
        "informCustomerId",
        "inform_customer_id",
        "accountNumber",
        "account_number",
      ])
    ) || todayWarehouseAccountNumber(accountId);
  const stamped = applyTodaySalespersonLabels({
    id: id,
    kind: parseCrmFieldFollowUpKind(kindSource),
    title: firstText(row, ["title", "name", "subject"]),
    name: firstText(row, ["name", "opportunityName", "opportunity_name"]),
    body: firstText(row, ["body", "nextAction", "next_action", "notes"]),
    nextAction: firstText(row, ["nextAction", "next_action"]),
    accountName: firstText(row, ["accountName", "account_name"]),
    opportunityName: firstText(row, ["opportunityName", "opportunity_name"]),
    contactName: firstText(row, ["contactName", "contact_name"]),
    phone: firstText(row, ["phone", "phoneNumber", "phone_number"]),
    accountCustNum: accountCustNum,
    opportunityId: opportunityId,
    followUpAt: rawDue,
    dueAt: rawDue,
  });
  const followUp: CrmFieldFollowUp = {
    id: id,
    date: date,
    followUpAt: dueDay,
    dueAt: dueDay,
    kind: parseCrmFieldFollowUpKind(kindSource),
    title: stamped.title,
    body: firstText(row, ["body", "nextAction", "next_action", "notes"]),
    completed: boolish(row.completed != null ? row.completed : row.status),
    accountId: accountId,
    accountCustNum: accountCustNum,
    accountName: stamped.accountName,
    opportunityId: opportunityId,
    opportunityName: stamped.opportunityName,
    stage: firstText(row, ["stage", "opp_stage", "oppStage", "pipeline_stage"]),
    nextAction: stamped.nextAction,
    contactId: firstText(row, ["contactId", "contact_id"]),
    contactName: stamped.contactName,
    phone: stamped.phone,
    href: text(row.href, href),
    activityId: firstText(row, ["activityId", "activity_id"]) || followUpActivityIdFromFieldId(id),
  };
  if (rawDue && !isDateOnlyStamp(rawDue)) followUp.dueStamp = rawDue;
  if (Number.isFinite(miles)) followUp.distanceMiles = miles;
  return followUp;
}

export function parseCrmFieldFollowUpList(value: unknown): { date: string; followUps: CrmFieldFollowUp[] } {
  const row = asRecord(value);
  const raw = row
    ? Array.isArray(row.followUps)
      ? row.followUps
      : Array.isArray(row.follow_ups)
        ? row.follow_ups
        : Array.isArray(row.items)
          ? row.items
          : Array.isArray(row.activities)
            ? row.activities
            : []
    : Array.isArray(value)
      ? value
      : [];
  const followUps: CrmFieldFollowUp[] = [];
  for (let i = 0; i < raw.length; i++) {
    const mapped = parseCrmFieldFollowUp(raw[i]);
    if (mapped) followUps.push(mapped);
  }
  return {
    date: parseIsoDateParam(row && (row.date != null ? row.date : row.asOf != null ? row.asOf : row.forDate)),
    followUps: followUps,
  };
}

export function parseCrmFieldNextActionWrite(body: unknown): CrmFieldNextActionWrite | { error: string } {
  const row = asRecord(body);
  if (!row) return { error: "Invalid body" };
  const out: CrmFieldNextActionWrite = {};
  if (row.stage != null && text(row.stage)) {
    const stage = parseOpportunityStage(row.stage);
    if (!isCrmOpportunityStage(stage)) return { error: "Invalid stage" };
    out.stage = stage;
  }
  if (row.nextAction != null || row.next_action != null) {
    out.nextAction = text(row.nextAction != null ? row.nextAction : row.next_action);
  }
  if (row.nextActionAt != null || row.next_action_at != null) {
    out.nextActionAt = parseIsoDateParam(row.nextActionAt != null ? row.nextActionAt : row.next_action_at);
  }
  if (row.lostReason != null || row.lost_reason != null) {
    out.lostReason = text(row.lostReason != null ? row.lostReason : row.lost_reason);
  }
  return out;
}

export function fieldActivityFromNote(note: CrmActivityNote): CrmFieldActivity {
  return {
    id: note.id,
    type: parseCrmFieldActivityType(note.noteType),
    subject: note.subject,
    body: note.body,
    completed: false,
    completedAt: "",
    followUpAt: parseIsoDateParam(note.createdAt),
    dueAt: parseIsoDateParam(note.createdAt),
    entityType: note.entityType,
    entityId: note.entityId,
    accountId: note.nteCustomerId,
    accountName: note.entityType === "account" ? note.entityName : "",
    opportunityId: note.opportunityId,
    opportunityName: note.entityType === "opportunity" ? note.entityName : "",
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
    createdBy: note.createdBy,
    href: note.href,
  };
}

export function followUpFromOpportunity(opp: CrmOpportunity, today: string): CrmFieldFollowUp {
  const due = parseIsoDateParam(opp.closeDate, today);
  const stamped = applyTodaySalespersonLabels({
    accountName: opp.accountName,
    opportunityName: opp.name,
    name: opp.name,
    nextAction: opp.nextAction || opp.notes,
    body: opp.notes,
    followUpAt: due || today,
  });
  return {
    id: "opp:" + opp.id,
    date: due || today,
    followUpAt: due || today,
    dueAt: due,
    kind: "next_action",
    title: stamped.title,
    body: opp.notes,
    completed: false,
    accountId: opp.nteCustomerId,
    accountCustNum:
      todayWarehouseAccountNumber(opp.informCustomerId) ||
      todayWarehouseAccountNumber(opp.accountNumber) ||
      todayWarehouseAccountNumber(opp.nteCustomerId),
    accountName: stamped.accountName,
    opportunityId: opp.id,
    opportunityName: stamped.opportunityName,
    stage: opp.stage,
    nextAction: stamped.nextAction || opp.notes,
    contactId: opp.contactId,
    contactName: "",
    phone: "",
    href: crmOpportunityHref(opp.id),
    activityId: "",
  };
}

export function followUpFromActivity(note: CrmActivityNote, today: string): CrmFieldFollowUp {
  const date = parseIsoDateParam(note.createdAt, today);
  return {
    id: "act:" + note.id,
    date: date,
    followUpAt: date,
    dueAt: date,
    kind: parseCrmFieldFollowUpKind(note.noteType),
    title: applyTodaySalespersonLabels({
      accountName: note.entityType === "account" ? note.entityName : "",
      opportunityName: note.entityType === "opportunity" ? note.entityName : "",
      contactName: note.entityType === "contact" ? note.entityName : "",
      subject: note.subject,
      body: note.body,
    }).title,
    body: note.body,
    completed: false,
    accountId: note.nteCustomerId,
    accountName: note.entityType === "account" ? note.entityName : "",
    opportunityId: note.opportunityId,
    opportunityName: note.entityType === "opportunity" ? note.entityName : "",
    stage: "",
    nextAction: "",
    contactId: note.contactId,
    contactName: note.entityType === "contact" ? note.entityName : "",
    phone: "",
    href: note.href,
    activityId: note.id,
  };
}

export function isOpenFieldStage(stage: string): boolean {
  return stage === "Lead" || stage === "Quote" || !stage;
}

export function opportunityDueOnOrBefore(closeDate: string, today: string): boolean {
  const due = parseIsoDateParam(closeDate);
  if (!due) return true;
  return due <= today;
}

export function composeFallbackFollowUps(opts: {
  today: string;
  opportunities?: CrmOpportunity[] | null;
  notes?: CrmActivityNote[] | null;
}): CrmFieldFollowUp[] {
  const seen: Record<string, true> = {};
  const out: CrmFieldFollowUp[] = [];
  const opps = opts.opportunities || [];
  for (let i = 0; i < opps.length; i++) {
    const opp = opps[i];
    if (!isOpenFieldStage(opp.stage)) continue;
    if (!opportunityDueOnOrBefore(opp.closeDate, opts.today)) continue;
    const row = followUpFromOpportunity(opp, opts.today);
    seen[row.id] = true;
    out.push(row);
  }
  const notes = opts.notes || [];
  for (let i = 0; i < notes.length; i++) {
    const note = notes[i];
    if (note.noteType !== "call") continue;
    const date = parseIsoDateParam(note.createdAt);
    if (date && date !== opts.today) continue;
    const row = followUpFromActivity(note, opts.today);
    if (seen[row.id]) continue;
    seen[row.id] = true;
    out.push(row);
  }
  return sortFieldFollowUps(out);
}

export function applyNearMeDistances(
  rows: CrmFieldFollowUp[],
  distances: Record<string, number>
): CrmFieldFollowUp[] {
  return rows.map(function (row) {
    const miles = distances[row.accountId];
    if (miles == null || !Number.isFinite(miles)) return row;
    return { ...row, distanceMiles: miles };
  });
}

export function sortFieldFollowUps(rows: CrmFieldFollowUp[], nearMe?: boolean): CrmFieldFollowUp[] {
  const copy = rows.slice();
  copy.sort(function (a, b) {
    if (nearMe) {
      const aMiles = a.distanceMiles == null || !Number.isFinite(a.distanceMiles) ? Number.POSITIVE_INFINITY : a.distanceMiles;
      const bMiles = b.distanceMiles == null || !Number.isFinite(b.distanceMiles) ? Number.POSITIVE_INFINITY : b.distanceMiles;
      if (aMiles !== bMiles) return aMiles - bMiles;
    }
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    const aDue = a.dueAt || a.date;
    const bDue = b.dueAt || b.date;
    if (aDue !== bDue) return aDue < bDue ? -1 : 1;
    return (a.title || "").localeCompare(b.title || "");
  });
  return copy;
}

export function formatFieldMiles(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  if (value < 10) return value.toFixed(1) + " mi";
  return Math.round(value) + " mi";
}

export function formatFieldDateLabel(isoDate: string, now?: Date): string {
  const raw = parseIsoDateParam(isoDate);
  if (!raw) return "Today";
  if (raw === localIsoDate(now)) return "Today";
  const parts = raw.split("-");
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (isNaN(d.getTime())) return raw;
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

export function fieldEmptyCopy(): { title: string; body: string } {
  return {
    title: "Nothing on the list yet",
    body: "Today’s calls and follow-ups land here. Open Activity to log a note, or open an opportunity to set the next action.",
  };
}

export { CRM_OPPORTUNITY_STAGES };
