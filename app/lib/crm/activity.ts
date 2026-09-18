/**
 * Lightweight CRM activity against existing public.crm_activities on CRM_DATABASE_URL.
 * Schema: tenant, customer/contact/opportunity FKs, type/subject/body/created_by, timestamps.
 * Do not CREATE. Do not rebuild Hermes. Do not own /crm/opportunities pages.
 */

import { crmTenantMatchers } from "./accountsModel";
import {
  CRM_ACTIVITY_TABLE,
  crmActivitySubjectFromBody,
  isoStamp,
  mapCrmActivityRow,
  parseCrmActivityEntityType,
  parseCrmActivityNoteType,
  requireCrmActivityBody,
  requireCrmActivityEntityId,
  requireCrmActivityWriteEntityType,
  type CrmActivityNote,
  type CrmActivityNoteType,
} from "./activityModel";
import { getCrmSql } from "./db";
import { requireCrmTable, wrapCrmDb } from "./schemaErrors";
import { composeCrmActivitySubject, parseIsoDate, textValue } from "./salesWorkflow";

export {
  CRM_ACTIVITY_API,
  CRM_ACTIVITY_HREF,
  CRM_ACTIVITY_TABLE,
  crmActivityHref,
  crmActivityNoteTypeLabel,
  lastTouchFromNotes,
  lastTouchesFromNotes,
} from "./activityModel";
export type { CrmActivityNote, CrmLastTouch } from "./activityModel";

type ActivityColumns = {
  id: string;
  tenant: string;
  customer: string | null;
  contact: string | null;
  opportunity: string | null;
  type: string;
  subject: string | null;
  body: string;
  followUpAt: string | null;
  nextAction: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string | null;
};

const ID_CANDIDATES = ["id"];
const TENANT_CANDIDATES = ["tenant_id", "tenant"];
const CUSTOMER_CANDIDATES = ["customer_id", "nte_customer_id", "account_id"];
const CONTACT_CANDIDATES = ["contact_id", "nte_contact_id"];
const OPPORTUNITY_CANDIDATES = ["opportunity_id", "opp_id"];
const TYPE_CANDIDATES = ["type", "activity_type", "note_type"];
const SUBJECT_CANDIDATES = ["subject", "title"];
const BODY_CANDIDATES = ["body", "note", "notes", "text", "description"];
const FOLLOW_UP_CANDIDATES = ["follow_up_at", "followup_at", "due_at", "due_date"];
const NEXT_ACTION_CANDIDATES = ["next_action", "nextaction"];
const CREATED_BY_CANDIDATES = ["created_by", "createdby", "author"];
const CREATED_AT_CANDIDATES = ["created_at", "createdat", "inserted_at"];
const UPDATED_AT_CANDIDATES = ["updated_at", "updatedat"];

let cachedColumns: ActivityColumns | null = null;

function ident(name: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error("Invalid crm_activities column");
  }
  return name;
}

function pickColumn(available: Set<string>, candidates: string[]): string | null {
  for (let i = 0; i < candidates.length; i++) {
    if (available.has(candidates[i])) return candidates[i];
  }
  return null;
}

function requireColumn(available: Set<string>, candidates: string[], label: string): string {
  const col = pickColumn(available, candidates);
  if (!col) {
    throw new Error("public.crm_activities is missing " + label + " (tried " + candidates.join(", ") + ")");
  }
  return col;
}

function wrapDb<T>(fn: () => Promise<T>): Promise<T> {
  return wrapCrmDb(CRM_ACTIVITY_TABLE, "SELECT, INSERT, UPDATE", fn);
}

async function queryRows(sql: any, text: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  const result = typeof sql.query === "function" ? await sql.query(text, params) : await sql(text, params);
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  if (result && Array.isArray(result.rows)) return result.rows as Record<string, unknown>[];
  return [];
}

function newId(): string {
  const cryptoObj = typeof globalThis !== "undefined" ? (globalThis as { crypto?: Crypto }).crypto : undefined;
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") {
    return cryptoObj.randomUUID();
  }
  return "00000000-0000-4000-8000-" + String(Date.now()).padStart(12, "0").slice(-12);
}

async function loadActivityColumns(sql: any): Promise<ActivityColumns> {
  if (cachedColumns) return cachedColumns;
  const rows = await queryRows(
    sql,
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'crm_activities'
     ORDER BY ordinal_position`
  );
  const available = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const name = String(rows[i].column_name || "").trim().toLowerCase();
    if (name) available.add(name);
  }
  if (!available.size) {
    await requireCrmTable(sql, "crm_activities", "SELECT, INSERT, UPDATE");
    throw new Error("public.crm_activities was not found on CRM_DATABASE_URL");
  }
  cachedColumns = {
    id: requireColumn(available, ID_CANDIDATES, "id"),
    tenant: requireColumn(available, TENANT_CANDIDATES, "tenant"),
    customer: pickColumn(available, CUSTOMER_CANDIDATES),
    contact: pickColumn(available, CONTACT_CANDIDATES),
    opportunity: pickColumn(available, OPPORTUNITY_CANDIDATES),
    type: requireColumn(available, TYPE_CANDIDATES, "type"),
    subject: pickColumn(available, SUBJECT_CANDIDATES),
    body: requireColumn(available, BODY_CANDIDATES, "body"),
    followUpAt: pickColumn(available, FOLLOW_UP_CANDIDATES),
    nextAction: pickColumn(available, NEXT_ACTION_CANDIDATES),
    createdBy: pickColumn(available, CREATED_BY_CANDIDATES),
    createdAt: requireColumn(available, CREATED_AT_CANDIDATES, "created_at"),
    updatedAt: pickColumn(available, UPDATED_AT_CANDIDATES),
  };
  return cachedColumns;
}

function tenantInSql(cols: ActivityColumns, matchers: string[], params: unknown[]): string {
  if (!matchers.length) return "TRUE";
  const placeholders: string[] = [];
  for (let i = 0; i < matchers.length; i++) {
    params.push(matchers[i]);
    placeholders.push("$" + params.length);
  }
  return "TRIM(" + ident(cols.tenant) + "::text) IN (" + placeholders.join(", ") + ")";
}

function selectList(cols: ActivityColumns): string {
  const parts = [
    ident(cols.id) + "::text AS id",
    ident(cols.tenant) + "::text AS tenant_id",
    ident(cols.type) + "::text AS type",
    ident(cols.body) + "::text AS body",
    ident(cols.createdAt) + " AS created_at",
  ];
  parts.push((cols.subject ? ident(cols.subject) + "::text" : "NULL") + " AS subject");
  parts.push((cols.customer ? ident(cols.customer) + "::text" : "NULL") + " AS customer_id");
  parts.push((cols.contact ? ident(cols.contact) + "::text" : "NULL") + " AS contact_id");
  parts.push((cols.opportunity ? ident(cols.opportunity) + "::text" : "NULL") + " AS opportunity_id");
  parts.push((cols.createdBy ? ident(cols.createdBy) + "::text" : "NULL") + " AS created_by");
  parts.push((cols.updatedAt ? ident(cols.updatedAt) : "NULL") + " AS updated_at");
  parts.push((cols.followUpAt ? ident(cols.followUpAt) + "::text" : "NULL") + " AS follow_up_at");
  parts.push((cols.nextAction ? ident(cols.nextAction) + "::text" : "NULL") + " AS next_action");
  return parts.join(",\n        ");
}

export type ListCrmActivityOpts = {
  tenantId: string;
  entityType?: string | null;
  entityId?: string | null;
  nteCustomerId?: string | null;
  limit?: number;
};

function listWhere(cols: ActivityColumns, opts: ListCrmActivityOpts, params: unknown[]): string {
  const parts = [tenantInSql(cols, crmTenantMatchers(opts.tenantId), params)];
  const entityType = parseCrmActivityEntityType(opts.entityType);
  const entityId = String(opts.entityId || "").trim();
  const nteCustomerId = String(opts.nteCustomerId || "").trim();
  if (entityType && entityId) {
    params.push(entityId);
    const idP = "$" + params.length;
    if (entityType === "contact" && cols.contact) {
      parts.push(ident(cols.contact) + "::text = " + idP);
    } else if (entityType === "opportunity" && cols.opportunity) {
      parts.push(ident(cols.opportunity) + "::text = " + idP);
    } else if (entityType === "account" && cols.customer) {
      parts.push(ident(cols.customer) + "::text = " + idP);
    } else if (entityType === "prospect" && cols.subject) {
      parts.push(ident(cols.subject) + " ILIKE ('%prospect:' || " + idP + " || '%')");
    } else {
      parts.push("FALSE");
    }
  } else if (entityType === "contact" && cols.contact) {
    parts.push(ident(cols.contact) + " IS NOT NULL");
  } else if (entityType === "account" && cols.customer) {
    parts.push(ident(cols.customer) + " IS NOT NULL");
  } else if (entityType === "opportunity" && cols.opportunity) {
    parts.push(ident(cols.opportunity) + " IS NOT NULL");
  } else if (entityType === "prospect" && cols.subject) {
    parts.push(ident(cols.subject) + " ILIKE '%prospect:%'");
  }
  if (nteCustomerId && cols.customer && !(entityType === "account" && entityId === nteCustomerId)) {
    params.push(nteCustomerId);
    parts.push(ident(cols.customer) + "::text = $" + params.length);
  }
  return parts.join(" AND ");
}

export async function listCrmActivity(opts: ListCrmActivityOpts): Promise<CrmActivityNote[]> {
  return wrapDb(async function () {
    const sql = getCrmSql();
    const cols = await loadActivityColumns(sql);
    const params: unknown[] = [];
    const where = listWhere(cols, opts, params);
    const limit = Number.isFinite(opts.limit) && (opts.limit as number) > 0 ? Math.min(Math.floor(opts.limit as number), 200) : 100;
    params.push(limit);
    const rows = await queryRows(
      sql,
      `SELECT ${selectList(cols)}
       FROM ${CRM_ACTIVITY_TABLE}
       WHERE ${where}
       ORDER BY ${ident(cols.createdAt)} DESC
       LIMIT $${params.length}`,
      params
    );
    const notes: CrmActivityNote[] = [];
    for (let i = 0; i < rows.length; i++) {
      const note = mapCrmActivityRow(rows[i]);
      if (note) notes.push(note);
    }
    return notes;
  });
}

export async function crmActivityLastTouch(opts: ListCrmActivityOpts): Promise<string> {
  return wrapDb(async function () {
    const sql = getCrmSql();
    const cols = await loadActivityColumns(sql);
    const params: unknown[] = [];
    const where = listWhere(cols, opts, params);
    const stamp = cols.updatedAt
      ? "GREATEST(" + ident(cols.createdAt) + ", " + ident(cols.updatedAt) + ")"
      : ident(cols.createdAt);
    const rows = await queryRows(
      sql,
      `SELECT MAX(${stamp}) AS last_touch_at
       FROM ${CRM_ACTIVITY_TABLE}
       WHERE ${where}`,
      params
    );
    return isoStamp(rows[0] && (rows[0].last_touch_at != null ? rows[0].last_touch_at : rows[0].lastTouchAt));
  });
}

export async function createCrmActivity(input: {
  tenantId: string;
  createdBy?: string | null;
  entityType: unknown;
  entityId: unknown;
  entityName?: unknown;
  nteCustomerId?: unknown;
  opportunityId?: unknown;
  noteType?: unknown;
  subject?: unknown;
  body: unknown;
  followUpAt?: unknown;
  nextAction?: unknown;
}): Promise<CrmActivityNote> {
  const entityType = requireCrmActivityWriteEntityType(input.entityType);
  const entityId = requireCrmActivityEntityId(input.entityId);
  const body = requireCrmActivityBody(input.body);
  const noteType: CrmActivityNoteType = parseCrmActivityNoteType(input.noteType);
  const title =
    String(input.subject == null ? "" : input.subject).trim() ||
    String(input.entityName == null ? "" : input.entityName).trim() ||
    crmActivitySubjectFromBody(body, noteType);
  const subject = composeCrmActivitySubject({
    followUpAt: parseIsoDate(input.followUpAt),
    nextAction: textValue(input.nextAction),
    title: title,
  });
  const nteCustomerId =
    String(input.nteCustomerId == null ? "" : input.nteCustomerId).trim() ||
    (entityType === "account" ? entityId : "");
  const opportunityId =
    String(input.opportunityId == null ? "" : input.opportunityId).trim() ||
    (entityType === "opportunity" ? entityId : "");
  const createdBy = String(input.createdBy == null ? "" : input.createdBy).trim() || null;
  const id = newId();
  return wrapDb(async function () {
    const sql = getCrmSql();
    const cols = await loadActivityColumns(sql);
    const names: string[] = [ident(cols.id), ident(cols.tenant), ident(cols.type), ident(cols.body)];
    const values: unknown[] = [id, input.tenantId, noteType, body];
    if (cols.subject) {
      names.push(ident(cols.subject));
      values.push(subject);
    }
    if (cols.customer) {
      names.push(ident(cols.customer));
      values.push(entityType === "account" ? entityId : nteCustomerId || null);
    }
    if (cols.contact) {
      names.push(ident(cols.contact));
      values.push(entityType === "contact" ? entityId : null);
    }
    if (cols.opportunity) {
      names.push(ident(cols.opportunity));
      values.push(entityType === "opportunity" ? entityId : opportunityId || null);
    }
    if (cols.createdBy) {
      names.push(ident(cols.createdBy));
      values.push(createdBy);
    }
    if (cols.updatedAt) {
      names.push(ident(cols.updatedAt));
      values.push(new Date().toISOString());
    }
    if (cols.followUpAt) {
      names.push(ident(cols.followUpAt));
      values.push(parseIsoDate(input.followUpAt) || null);
    }
    if (cols.nextAction) {
      names.push(ident(cols.nextAction));
      values.push(textValue(input.nextAction) || null);
    }
    const placeholders: string[] = [];
    for (let i = 0; i < values.length; i++) placeholders.push("$" + (i + 1));
    const rows = await queryRows(
      sql,
      `INSERT INTO ${CRM_ACTIVITY_TABLE} (${names.join(", ")})
       VALUES (${placeholders.join(", ")})
       RETURNING ${selectList(cols)}`,
      values
    );
    const note = mapCrmActivityRow(rows[0]);
    if (!note) throw new Error("Failed to save CRM activity");
    return note;
  });
}

export async function listCrmFollowUps(opts: { tenantId: string; limit?: number }): Promise<CrmActivityNote[]> {
  return wrapDb(async function () {
    const sql = getCrmSql();
    const cols = await loadActivityColumns(sql);
    const params: unknown[] = [];
    const where = [tenantInSql(cols, crmTenantMatchers(opts.tenantId), params)];
    const dueParts: string[] = [];
    if (cols.subject) dueParts.push(ident(cols.subject) + " ILIKE 'due:%'");
    if (cols.followUpAt) dueParts.push(ident(cols.followUpAt) + " IS NOT NULL");
    where.push(dueParts.length ? "(" + dueParts.join(" OR ") + ")" : "FALSE");
    const limit = Number.isFinite(opts.limit) && (opts.limit as number) > 0 ? Math.min(Math.floor(opts.limit as number), 400) : 250;
    params.push(limit);
    const rows = await queryRows(
      sql,
      `SELECT ${selectList(cols)}
       FROM ${CRM_ACTIVITY_TABLE}
       WHERE ${where.join(" AND ")}
       ORDER BY ${ident(cols.createdAt)} DESC
       LIMIT $${params.length}`,
      params
    );
    const notes: CrmActivityNote[] = [];
    for (let i = 0; i < rows.length; i++) {
      const note = mapCrmActivityRow(rows[i]);
      if (note) notes.push(note);
    }
    return notes;
  });
}

export type { CrmActivityNoteType };
