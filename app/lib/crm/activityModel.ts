import { clientError } from "../http/clientError";
import { polishCompanyName, polishPersonName, polishStoredText } from "../format/quality";
import { CRM_ACCOUNTS_HREF, CRM_CONTACTS_HREF, CRM_OPPORTUNITIES_HREF } from "./nav";
import { crmTableSetupError } from "./schemaErrors";

/** Existing Hermes table on CRM_DATABASE_URL. Do not CREATE. */
export const CRM_ACTIVITY_TABLE = "public.crm_activities";
export const CRM_ACTIVITY_HREF = "/crm/activity";
export const CRM_ACTIVITY_API = "/api/crm/activity";

export const CRM_ACTIVITY_ENTITY_TYPES = ["account", "contact", "opportunity"] as const;
export type CrmActivityEntityType = (typeof CRM_ACTIVITY_ENTITY_TYPES)[number];

export const CRM_ACTIVITY_WRITE_ENTITY_TYPES = ["account", "contact"] as const;
export type CrmActivityWriteEntityType = (typeof CRM_ACTIVITY_WRITE_ENTITY_TYPES)[number];

export const CRM_ACTIVITY_NOTE_TYPES = ["note", "call", "email", "meeting"] as const;
export type CrmActivityNoteType = (typeof CRM_ACTIVITY_NOTE_TYPES)[number];

export const DEFAULT_CRM_ACTIVITY_NOTE_TYPE: CrmActivityNoteType = "note";

export type CrmActivityNote = {
  id: string;
  tenantId: string;
  entityType: CrmActivityEntityType;
  entityId: string;
  entityName: string;
  nteCustomerId: string;
  contactId: string;
  opportunityId: string;
  noteType: CrmActivityNoteType;
  subject: string;
  body: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  href: string;
};

export type CrmLastTouch = {
  entityType: CrmActivityEntityType;
  entityId: string;
  entityName: string;
  nteCustomerId: string;
  lastTouchAt: string;
  href: string;
};

function text(value: unknown, fallback = ""): string {
  const out = String(value == null ? "" : value).trim();
  return out || fallback;
}

export function parseCrmActivityEntityType(value: unknown): CrmActivityEntityType | null {
  const raw = text(value).toLowerCase();
  if (raw === "account" || raw === "accounts" || raw === "customer") return "account";
  if (raw === "contact" || raw === "contacts") return "contact";
  if (raw === "opportunity" || raw === "opportunities" || raw === "opp" || raw === "quote") return "opportunity";
  return null;
}

export function requireCrmActivityWriteEntityType(value: unknown): CrmActivityWriteEntityType {
  const parsed = parseCrmActivityEntityType(value);
  if (parsed === "account" || parsed === "contact") return parsed;
  throw clientError(400, "entityType must be account or contact");
}

const NOTE_TYPE_ALIASES: Record<string, CrmActivityNoteType> = {
  note: "note",
  notes: "note",
  call: "call",
  call_log: "call",
  calllog: "call",
  phone: "call",
  email: "email",
  mail: "email",
  meeting: "meeting",
  meet: "meeting",
};

export function parseCrmActivityNoteType(
  value: unknown,
  fallback: CrmActivityNoteType = DEFAULT_CRM_ACTIVITY_NOTE_TYPE
): CrmActivityNoteType {
  const raw = text(value)
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  return NOTE_TYPE_ALIASES[raw] || fallback;
}

export function crmActivityNoteTypeLabel(value: unknown): string {
  const type = parseCrmActivityNoteType(value);
  if (type === "call") return "Call";
  if (type === "email") return "Email";
  if (type === "meeting") return "Meeting";
  return "Note";
}

export function requireCrmActivityBody(value: unknown): string {
  const body = String(value == null ? "" : value).trim();
  if (!body) throw clientError(400, "Note text is required");
  if (body.length > 8000) throw clientError(400, "Note text is too long");
  return body;
}

export function requireCrmActivityEntityId(value: unknown): string {
  if (value != null && typeof value !== "string" && typeof value !== "number") {
    throw clientError(400, "entityId is invalid");
  }
  const id = text(value).slice(0, 160);
  if (!id) throw clientError(400, "entityId is required");
  const lower = id.toLowerCase();
  if (lower === "undefined" || lower === "null") throw clientError(400, "entityId is invalid");
  return id;
}

export function crmActivitySubjectFromBody(body: string, noteType?: unknown): string {
  const first = String(body || "")
    .trim()
    .split(/\n/)[0]
    .trim();
  if (first) return first.slice(0, 160);
  return crmActivityNoteTypeLabel(noteType);
}

export function crmActivityHref(opts?: {
  entityType?: string | null;
  entityId?: string | null;
  nteCustomerId?: string | null;
}): string {
  const params = new URLSearchParams();
  const entityType = parseCrmActivityEntityType(opts && opts.entityType);
  const entityId = text(opts && opts.entityId);
  const nteCustomerId = text(opts && opts.nteCustomerId);
  if (entityType) params.set("entityType", entityType);
  if (entityId) params.set("entityId", entityId);
  if (nteCustomerId) params.set("nteCustomerId", nteCustomerId);
  const qs = params.toString();
  return qs ? CRM_ACTIVITY_HREF + "?" + qs : CRM_ACTIVITY_HREF;
}

export function crmActivityEntityHref(entityType: CrmActivityEntityType, entityId: string): string {
  const id = text(entityId);
  if (entityType === "account") {
    if (!id) return CRM_ACCOUNTS_HREF;
    return CRM_ACCOUNTS_HREF + "/" + encodeURIComponent(id);
  }
  if (entityType === "opportunity") {
    if (!id) return CRM_OPPORTUNITIES_HREF;
    return CRM_OPPORTUNITIES_HREF + "/" + encodeURIComponent(id);
  }
  if (!id) return CRM_CONTACTS_HREF;
  return CRM_CONTACTS_HREF + "?id=" + encodeURIComponent(id);
}

export function isoStamp(value: unknown): string {
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const d = new Date(String(value || ""));
  if (!isNaN(d.getTime())) return d.toISOString();
  return "";
}

export function laterStamp(left: string, right: string): string {
  if (!left) return right;
  if (!right) return left;
  return left >= right ? left : right;
}

function firstText(row: Record<string, unknown>, keys: string[]): string {
  for (let i = 0; i < keys.length; i++) {
    const value = text(row[keys[i]]);
    if (value) return value;
  }
  return "";
}

export function inferCrmActivityEntity(row: Record<string, unknown>): {
  entityType: CrmActivityEntityType;
  entityId: string;
} | null {
  const explicit = parseCrmActivityEntityType(row.entity_type != null ? row.entity_type : row.entityType);
  const contactId = firstText(row, ["contact_id", "contactId", "nte_contact_id"]);
  const customerId = firstText(row, [
    "customer_id",
    "customerId",
    "nte_customer_id",
    "nteCustomerId",
    "account_id",
    "account_cust_num",
    "accountCustNum",
  ]);
  const opportunityId = firstText(row, ["opportunity_id", "opportunityId", "opp_id"]);
  const entityId = firstText(row, ["entity_id", "entityId"]);
  if (explicit === "contact" && (contactId || entityId)) return { entityType: "contact", entityId: contactId || entityId };
  if (explicit === "account" && (customerId || entityId)) return { entityType: "account", entityId: customerId || entityId };
  if (explicit === "opportunity" && (opportunityId || entityId)) {
    return { entityType: "opportunity", entityId: opportunityId || entityId };
  }
  if (contactId) return { entityType: "contact", entityId: contactId };
  if (customerId) return { entityType: "account", entityId: customerId };
  if (opportunityId) return { entityType: "opportunity", entityId: opportunityId };
  return null;
}

export function mapCrmActivityRow(row: Record<string, unknown> | null | undefined): CrmActivityNote | null {
  if (!row) return null;
  const inferred = inferCrmActivityEntity(row);
  if (!inferred) return null;
  const createdAt = isoStamp(row.created_at != null ? row.created_at : row.createdAt);
  const updatedAt = isoStamp(row.updated_at != null ? row.updated_at : row.updatedAt) || createdAt;
  const subject = polishCompanyName(firstText(row, ["subject", "title", "entity_name", "entityName"]));
  const body = polishStoredText(row.body == null ? row.note == null ? "" : row.note : row.body);
  // Inform cust_num for field-path / warehouse matching. Account links use
  // entityId/href, which prefer uuid customer_id via inferCrmActivityEntity.
  const nteCustomerId = firstText(row, [
    "account_cust_num",
    "accountCustNum",
    "customer_id",
    "customerId",
    "nte_customer_id",
    "nteCustomerId",
  ]);
  const contactId = firstText(row, ["contact_id", "contactId"]);
  const opportunityId = firstText(row, ["opportunity_id", "opportunityId"]);
  return {
    id: text(row.id),
    tenantId: firstText(row, ["tenant_id", "tenantId", "tenant"]),
    entityType: inferred.entityType,
    entityId: inferred.entityId,
    entityName: subject || inferred.entityId,
    nteCustomerId: nteCustomerId,
    contactId: contactId,
    opportunityId: opportunityId,
    noteType: parseCrmActivityNoteType(row.type != null ? row.type : row.note_type != null ? row.note_type : row.noteType),
    subject: subject,
    body: body,
    createdBy: polishPersonName(firstText(row, ["created_by", "createdBy"])),
    createdAt: createdAt,
    updatedAt: updatedAt,
    href: crmActivityEntityHref(inferred.entityType, inferred.entityId),
  };
}

/** Newest created_at first; equal timestamps break ties on id DESC. */
export function compareCrmActivityNotes(
  a: { createdAt?: string; id?: string },
  b: { createdAt?: string; id?: string }
): number {
  const aCreated = String(a && a.createdAt ? a.createdAt : "");
  const bCreated = String(b && b.createdAt ? b.createdAt : "");
  if (aCreated < bCreated) return 1;
  if (aCreated > bCreated) return -1;
  const aId = String(a && a.id ? a.id : "");
  const bId = String(b && b.id ? b.id : "");
  if (aId < bId) return 1;
  if (aId > bId) return -1;
  return 0;
}

export function lastTouchFromNotes(notes: CrmActivityNote[]): string {
  let latest = "";
  for (let i = 0; i < notes.length; i++) {
    latest = laterStamp(latest, laterStamp(notes[i].createdAt, notes[i].updatedAt));
  }
  return latest;
}

export function lastTouchesFromNotes(notes: CrmActivityNote[]): CrmLastTouch[] {
  const byKey: Record<string, CrmLastTouch> = {};
  for (let i = 0; i < notes.length; i++) {
    const note = notes[i];
    const key = note.entityType + ":" + note.entityId;
    const stamp = laterStamp(note.createdAt, note.updatedAt);
    const existing = byKey[key];
    if (!existing) {
      byKey[key] = {
        entityType: note.entityType,
        entityId: note.entityId,
        entityName: note.entityName || note.subject,
        nteCustomerId: note.nteCustomerId,
        lastTouchAt: stamp,
        href: note.href,
      };
      continue;
    }
    existing.lastTouchAt = laterStamp(existing.lastTouchAt, stamp);
    if (note.entityName) existing.entityName = note.entityName;
    if (note.nteCustomerId) existing.nteCustomerId = note.nteCustomerId;
  }
  const out = Object.keys(byKey).map(function (key) {
    return byKey[key];
  });
  out.sort(function (a, b) {
    if (a.lastTouchAt < b.lastTouchAt) return 1;
    if (a.lastTouchAt > b.lastTouchAt) return -1;
    if (a.entityType < b.entityType) return 1;
    if (a.entityType > b.entityType) return -1;
    if (a.entityId < b.entityId) return 1;
    if (a.entityId > b.entityId) return -1;
    return 0;
  });
  return out;
}

export function crmActivitySetupError(e: unknown): string {
  return crmTableSetupError({
    table: CRM_ACTIVITY_TABLE,
    privileges: "SELECT, INSERT, UPDATE",
    error: e,
  });
}
