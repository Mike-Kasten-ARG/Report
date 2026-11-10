/**
 * Shared CRM audit helper + list for /crm/audit.
 *
 * Import path (Coder 1 / 3 / 4 create writers):
 *   import { writeCrmAuditEvent, CRM_AUDIT_EVENT_TYPES } from "../../lib/crm/audit";
 *     (from app/api/crm/<resource>/route.ts)
 *
 * Event types (dotted): prospect.created, contact.created, opportunity.created,
 * quote.created, opportunity.won, opportunity.lost, activity.note.created.
 *
 * Inserts into existing public.crm_audit_events. tenant_id uuid.
 * Prefer actor_id / actor_label. Non-blocking: catch/log, never fail the caller.
 * Do not CREATE / ALTER / GRANT. Do not call writeCrmAuditEvent twice on the same create.
 */

import { crmAuthenticatedActor } from "../auth/crmRoles";
import { crmTenantMatchers, resolveCrmTenantId } from "./accountsModel";
import {
  CRM_AUDIT_EVENT_TYPES,
  CRM_AUDIT_TABLE,
  clampCrmAuditLimit,
  crmAuditClosedStageEvent,
  crmAuditEventTypeAliases,
  clampCrmAuditOffset,
  crmAuditEntityHref,
  crmAuditSetupError,
  derivedCrmAuditEvent,
  filterCrmAuditEvents,
  isCrmAuditTenantUuid,
  isoAuditStamp,
  mapCrmAuditEventRow,
  paginateCrmAuditEvents,
  parseCrmAuditEventType,
  resolveCrmAuditFeed,
  sortCrmAuditEvents,
  type CrmAuditEvent,
  type WriteCrmAuditEventInput,
} from "./auditModel";
import { getCrmSql } from "./db";
import { wonAtByOpportunityId } from "./wonDate";
import { crmContactDetailHref } from "./routes";
import { crmOpportunityHref } from "./opportunityRoutes";
import { crmProspectHref } from "./prospectRoutes";

export {
  CRM_AUDIT_API,
  CRM_AUDIT_EVENT_LABELS,
  CRM_AUDIT_EVENT_OPTIONS,
  CRM_AUDIT_EVENT_TYPES,
  CRM_AUDIT_HREF_PATH as CRM_AUDIT_HREF,
  CRM_AUDIT_TABLE,
  crmAuditActorDisplay,
  crmAuditClosedStageEvent,
  crmAuditEmptyCopy,
  crmAuditEntityCta,
  crmAuditEntityHref,
  crmAuditEventLabel,
  crmAuditEventTypeAliases,
  isCrmAuditTenantUuid,
  parseCrmAuditEventType,
  toCrmAuditApiEvent,
} from "./auditModel";
export type { CrmAuditEvent, WriteCrmAuditEventInput } from "./auditModel";

type NeonSql = ((query: string, params?: unknown[]) => Promise<Record<string, unknown>[]>) & {
  query?: (query: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;
};

function asSql(sql: unknown): NeonSql {
  return sql as NeonSql;
}

async function queryRows(sql: NeonSql, text: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  const result = typeof sql.query === "function" ? await sql.query(text, params) : await sql(text, params);
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  if (result && Array.isArray((result as { rows?: unknown }).rows)) {
    return (result as { rows: Record<string, unknown>[] }).rows;
  }
  return [];
}

function isPermissionError(e: unknown) {
  const msg = String((e && (e as Error).message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: unknown) {
  const msg = String((e && (e as Error).message) || e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

function textField(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function ident(name: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error("Invalid crm_audit_events column");
  }
  return '"' + name.replace(/"/g, '""') + '"';
}

function tenantInSql(column: string, matchers: string[], params: unknown[]): string {
  if (!matchers.length) throw new Error("Select a tenant");
  const placeholders: string[] = [];
  for (let i = 0; i < matchers.length; i++) {
    params.push(matchers[i]);
    placeholders.push("$" + params.length);
  }
  return "TRIM(" + ident(column) + "::text) IN (" + placeholders.join(", ") + ")";
}

function tenantUuid(tenantId: string): string | null {
  const resolved = resolveCrmTenantId({ tenantId: tenantId });
  return isCrmAuditTenantUuid(resolved) ? resolved : null;
}

function metadataJson(value: unknown): string | null {
  if (value == null) return null;
  try {
    const text = JSON.stringify(value);
    if (!text || text === "undefined") return null;
    return text;
  } catch {
    return null;
  }
}

async function insertCrmAuditEvent(input: WriteCrmAuditEventInput): Promise<void> {
  const sql = asSql(getCrmSql());
  const tenantId = tenantUuid(input.tenantId);
  const eventType = parseCrmAuditEventType(input.eventType) || textField(input.eventType);
  if (!tenantId) throw new Error("tenant_id must be a uuid");
  if (!eventType) throw new Error("eventType is required");
  const available = await loadTableColumns(sql, "crm_audit_events");
  if (!available.size) throw new Error("crm_audit_events was not found on CRM_DATABASE_URL");
  const tenantCol = pickCol(available, ["tenant_id"]);
  const actorIdCol = pickCol(available, ["actor_id", "actor_user_id"]);
  const actorLabelCol = pickCol(available, ["actor_label", "actor_username", "actor", "actor_text"]);
  const eventTypeCol = pickCol(available, ["event_type", "action"]);
  const entityTypeCol = pickCol(available, ["entity_type"]);
  const entityIdCol = pickCol(available, ["entity_id"]);
  const entityHrefCol = pickCol(available, ["entity_href", "href"]);
  const summaryCol = pickCol(available, ["summary"]);
  const metadataCol = pickCol(available, ["metadata"]);
  const createdCol = pickCol(available, ["created_at"]);
  if (!tenantCol || !eventTypeCol || !summaryCol) {
    throw new Error("crm_audit_events is missing tenant_id, event_type, or summary");
  }
  const insertCols: string[] = [];
  const values: string[] = [];
  const params: unknown[] = [];
  const push = function (col: string | null, value: unknown, cast?: string) {
    if (!col) return;
    insertCols.push(ident(col));
    params.push(value);
    values.push("$" + params.length + (cast || ""));
  };
  const actor = crmAuthenticatedActor({ userId: input.actorId, username: input.actorLabel });
  const actorId = actor.actorId;
  const actorLabel = actor.actorLabel;
  push(tenantCol, tenantId, "::uuid");
  push(actorIdCol, actorId || null);
  if (actorIdCol !== "actor_user_id") push(pickCol(available, ["actor_user_id"]), actorId || null);
  push(actorLabelCol, actorLabel || null);
  if (actorLabelCol !== "actor_username") push(pickCol(available, ["actor_username"]), actorLabel || null);
  if (actorLabelCol !== "actor" && actorLabelCol !== "actor_text") {
    push(pickCol(available, ["actor"]), actorLabel || null);
  }
  if (actorLabelCol !== "actor_text") push(pickCol(available, ["actor_text"]), actorLabel || null);
  let metadataValue = input.metadata;
  if (metadataCol) {
    const baseMeta =
      input.metadata && typeof input.metadata === "object" && !Array.isArray(input.metadata)
        ? (input.metadata as Record<string, unknown>)
        : {};
    metadataValue = Object.assign({}, baseMeta, {
      actorId: actorId || baseMeta.actorId || null,
      actorLabel: actorLabel || baseMeta.actorLabel || null,
    });
  }
  push(eventTypeCol, eventType);
  push(entityTypeCol, textField(input.entityType) || null);
  push(entityIdCol, textField(input.entityId) || null);
  push(entityHrefCol, textField(input.entityHref) || null);
  push(summaryCol, textField(input.summary).slice(0, 2000) || null);
  if (metadataCol) {
    push(metadataCol, metadataJson(metadataValue), "::jsonb");
  }
  if (createdCol) {
    insertCols.push(ident(createdCol));
    values.push("NOW()");
  }
  await queryRows(
    sql,
    `INSERT INTO ${CRM_AUDIT_TABLE} (${insertCols.join(", ")})
     VALUES (${values.join(", ")})`,
    params
  );
}

/**
 * Append a CRM audit row on the existing Hermes table. Never CREATE.
 * Never throws to the caller — log and continue.
 */
export async function writeCrmAuditEvent(input: WriteCrmAuditEventInput): Promise<void> {
  try {
    await insertCrmAuditEvent(input);
  } catch (e: unknown) {
    console.error("[crm-audit] write failed", e && (e as Error).message ? (e as Error).message : e);
  }
}

/** Never throw — a failed audit write must not fail a successful CRM create/update. */
export async function ignoreCrmAuditWriteError(
  label: string,
  work: () => Promise<unknown>
): Promise<void> {
  try {
    await work();
  } catch (reason: unknown) {
    const message =
      reason && (reason as Error).message ? String((reason as Error).message) : String(reason);
    console.error("[crm-audit] " + label, message);
  }
}

/** opportunity.won / opportunity.lost when stage becomes Won/Lost, including create-as-Won. */
export async function emitOpportunityClosedStageAudit(opts: {
  tenantId: string;
  actorId?: string | null;
  actorLabel?: string | null;
  previousStage?: unknown;
  opportunity: { id: string; name?: string; stage?: string; amount?: unknown; lostReason?: string };
}): Promise<boolean> {
  const closed = crmAuditClosedStageEvent(opts.previousStage, opts.opportunity.stage);
  if (!closed || !opts.opportunity.id) return false;
  try {
    await writeCrmAuditEvent({
      tenantId: opts.tenantId,
      actorId: opts.actorId,
      actorLabel: opts.actorLabel,
      eventType: closed.eventType,
      entityType: "opportunity",
      entityId: opts.opportunity.id,
      entityHref: crmOpportunityHref(opts.opportunity.id),
      summary: closed.summaryPrefix + (opts.opportunity.name || opts.opportunity.id),
      metadata: {
        stage: opts.opportunity.stage,
        previousStage: opts.previousStage || "",
        amount: opts.opportunity.amount,
        lostReason: opts.opportunity.lostReason,
      },
    });
    return true;
  } catch (reason: unknown) {
    const message =
      reason && (reason as Error).message ? String((reason as Error).message) : String(reason);
    console.error("[crm-audit] closed-stage write failed", message);
    return false;
  }
}

async function loadTableColumns(sql: NeonSql, tableName: string): Promise<Set<string>> {
  const rows = await queryRows(
    sql,
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1`,
    [tableName]
  );
  const available = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const name = textField(rows[i].column_name).toLowerCase();
    if (name) available.add(name);
  }
  return available;
}

function pickCol(available: Set<string>, candidates: string[]): string | null {
  for (let i = 0; i < candidates.length; i++) {
    if (available.has(candidates[i])) return candidates[i];
  }
  return null;
}

async function derivedFromGenericTable(opts: {
  sql: NeonSql;
  table: string;
  eventType: string;
  entityType: string;
  tenantId: string;
  limit: number;
  hrefFor: (row: Record<string, unknown>) => string;
  summaryFor: (row: Record<string, unknown>, id: string) => string;
  stageEquals?: string;
  stampCandidates?: string[];
}): Promise<CrmAuditEvent[]> {
  const available = await loadTableColumns(opts.sql, opts.table);
  if (!available.size) return [];
  const idCol = pickCol(available, ["id", opts.entityType + "_id"]);
  const createdCol = pickCol(
    available,
    opts.stampCandidates && opts.stampCandidates.length
      ? opts.stampCandidates
      : ["created_at", "createdat", "inserted_at", "createdon"]
  );
  if (!idCol || !createdCol) return [];
  const tenantCol = pickCol(available, ["tenant_id", "tenant"]);
  const nameCol = pickCol(available, ["company_name", "name", "title", "quote_number", "quote_num", "subject"]);
  const opportunityCol = pickCol(available, ["opportunity_id", "opp_id"]);
  const actorIdCol = pickCol(available, ["created_by_id", "actor_id", "actor_user_id", "user_id"]);
  const actorLabelCol = pickCol(available, ["created_by", "createdby", "actor_label", "actor", "owner"]);
  const params: unknown[] = [];
  if (!tenantCol) return [];
  let where = tenantInSql(tenantCol, crmTenantMatchers(opts.tenantId), params);
  if (opts.stageEquals) {
    const stageCol = pickCol(available, ["stage", "pipeline_stage", "opp_stage", "status"]);
    if (!stageCol) return [];
    params.push(opts.stageEquals);
    where += " AND " + ident(stageCol) + "::text = $" + params.length;
  }
  params.push(opts.limit);
  const nameSql = nameCol ? ident(nameCol) + "::text AS name" : "NULL::text AS name";
  const oppSql = opportunityCol ? ident(opportunityCol) + "::text AS opportunity_id" : "NULL::text AS opportunity_id";
  const actorIdSql = actorIdCol ? ident(actorIdCol) + "::text AS actor_id" : "NULL::text AS actor_id";
  const actorLabelSql = actorLabelCol ? ident(actorLabelCol) + "::text AS actor_label" : "NULL::text AS actor_label";
  const rows = await queryRows(
    opts.sql,
    `SELECT ${ident(idCol)}::text AS id, ${nameSql}, ${oppSql}, ${actorIdSql}, ${actorLabelSql}, ${ident(createdCol)} AS created_at
     FROM public.${ident(opts.table)}
     WHERE ${where}
     ORDER BY ${ident(createdCol)} DESC NULLS LAST
     LIMIT $${params.length}`,
    params
  );
  const out: CrmAuditEvent[] = [];
  for (let i = 0; i < rows.length; i++) {
    const id = textField(rows[i].id);
    if (!id) continue;
    const actorId = textField(rows[i].actor_id);
    const actorLabel = textField(rows[i].actor_label);
    out.push(
      derivedCrmAuditEvent({
        eventType: opts.eventType,
        entityType: opts.entityType,
        entityId: id,
        entityHref: opts.hrefFor(rows[i]),
        summary: opts.summaryFor(rows[i], id),
        createdAt: isoAuditStamp(rows[i].created_at),
        tenantId: opts.tenantId,
        actorId: actorId,
        actorLabel: actorLabel,
      })
    );
  }
  return out;
}

async function loadDerivedCreates(tenantId: string, limit: number): Promise<CrmAuditEvent[]> {
  const sql = asSql(getCrmSql());
  const cap = Math.min(Math.max(limit, 50), 200);
  const groups = await Promise.all([
    derivedFromGenericTable({
      sql: sql,
      table: "crm_opportunities",
      eventType: CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_CREATE,
      entityType: "opportunity",
      tenantId: tenantId,
      limit: cap,
      hrefFor: function (row) {
        return crmOpportunityHref(textField(row.id));
      },
      summaryFor: function (row, id) {
        const name = textField(row.name);
        return name ? "Opportunity added: " + name : "Opportunity added: " + id;
      },
    }).catch(function () {
      return [] as CrmAuditEvent[];
    }),
    derivedFromGenericTable({
      sql: sql,
      table: "crm_quotes",
      eventType: CRM_AUDIT_EVENT_TYPES.QUOTE_CREATE,
      entityType: "quote",
      tenantId: tenantId,
      limit: cap,
      hrefFor: function (row) {
        return crmAuditEntityHref({
          entityType: "quote",
          entityId: textField(row.id),
          opportunityId: textField(row.opportunity_id),
        });
      },
      summaryFor: function (row, id) {
        const name = textField(row.name);
        return name ? "Quote added: " + name : "Quote added: " + id;
      },
    }).catch(function () {
      return [] as CrmAuditEvent[];
    }),
    derivedFromGenericTable({
      sql: sql,
      table: "nte_contacts",
      eventType: CRM_AUDIT_EVENT_TYPES.CONTACT_CREATE,
      entityType: "contact",
      tenantId: tenantId,
      limit: cap,
      hrefFor: function (row) {
        return crmContactDetailHref(textField(row.id));
      },
      summaryFor: function (row, id) {
        const name = textField(row.name);
        return name ? "Contact added: " + name : "Contact added: " + id;
      },
    }).catch(function () {
      return [] as CrmAuditEvent[];
    }),
    derivedFromGenericTable({
      sql: sql,
      table: "crm_prospects",
      eventType: CRM_AUDIT_EVENT_TYPES.PROSPECT_CREATE,
      entityType: "prospect",
      tenantId: tenantId,
      limit: cap,
      hrefFor: function (row) {
        return crmProspectHref(textField(row.id));
      },
      summaryFor: function (row, id) {
        const name = textField(row.name);
        return name ? "Prospect added: " + name : "Prospect added: " + id;
      },
    }).catch(function () {
      return [] as CrmAuditEvent[];
    }),
    derivedFromGenericTable({
      sql: sql,
      table: "crm_opportunities",
      eventType: CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_WON,
      entityType: "opportunity",
      tenantId: tenantId,
      limit: cap,
      stageEquals: "Won",
      stampCandidates: ["updated_at", "expected_close_date", "created_at"],
      hrefFor: function (row) {
        return crmOpportunityHref(textField(row.id));
      },
      summaryFor: function (row, id) {
        const name = textField(row.name);
        return name ? "Opportunity won: " + name : "Opportunity won: " + id;
      },
    }).catch(function () {
      return [] as CrmAuditEvent[];
    }),
    derivedFromGenericTable({
      sql: sql,
      table: "crm_opportunities",
      eventType: CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_LOST,
      entityType: "opportunity",
      tenantId: tenantId,
      limit: cap,
      stageEquals: "Lost",
      stampCandidates: ["updated_at", "expected_close_date", "created_at"],
      hrefFor: function (row) {
        return crmOpportunityHref(textField(row.id));
      },
      summaryFor: function (row, id) {
        const name = textField(row.name);
        return name ? "Opportunity lost: " + name : "Opportunity lost: " + id;
      },
    }).catch(function () {
      return [] as CrmAuditEvent[];
    }),
  ]);
  const merged: CrmAuditEvent[] = [];
  for (let g = 0; g < groups.length; g++) {
    for (let i = 0; i < groups[g].length; i++) merged.push(groups[g][i]);
  }
  return sortCrmAuditEvents(merged);
}

function aliasedTextCol(col: string | null, alias: string): string {
  if (!col) return "NULL::text AS " + alias;
  return ident(col) + "::text AS " + alias;
}

async function listStoredCrmAuditEvents(opts: {
  tenantId: string;
  eventType?: string | null;
  limit: number;
  offset: number;
}): Promise<{ events: CrmAuditEvent[]; total: number }> {
  const sql = asSql(getCrmSql());
  const tenantId = tenantUuid(opts.tenantId);
  if (!tenantId) return { events: [], total: 0 };
  const available = await loadTableColumns(sql, "crm_audit_events");
  if (!available.size) return { events: [], total: 0 };
  const tenantCol = pickCol(available, ["tenant_id"]);
  const eventTypeCol = pickCol(available, ["event_type", "action"]);
  const createdCol = pickCol(available, ["created_at"]);
  if (!tenantCol || !eventTypeCol) return { events: [], total: 0 };
  const params: unknown[] = [tenantId];
  const where = [ident(tenantCol) + " = $1::uuid"];
  const eventType = parseCrmAuditEventType(opts.eventType);
  if (eventType) {
    const aliases = crmAuditEventTypeAliases(eventType);
    if (aliases.length === 1) {
      params.push(aliases[0]);
      where.push(ident(eventTypeCol) + " = $" + params.length);
    } else if (aliases.length) {
      const placeholders: string[] = [];
      for (let i = 0; i < aliases.length; i++) {
        params.push(aliases[i]);
        placeholders.push("$" + params.length);
      }
      where.push(ident(eventTypeCol) + " IN (" + placeholders.join(", ") + ")");
    }
  }
  const countRows = await queryRows(
    sql,
    `SELECT COUNT(*)::int AS n FROM ${CRM_AUDIT_TABLE} WHERE ${where.join(" AND ")}`,
    params.slice()
  );
  const total = Number(countRows[0] && countRows[0].n ? countRows[0].n : 0) || 0;
  const listParams = params.slice();
  listParams.push(opts.limit);
  const limitP = "$" + listParams.length;
  listParams.push(opts.offset);
  const offsetP = "$" + listParams.length;
  const createdSql = createdCol ? ident(createdCol) + " AS created_at" : "NULL AS created_at";
  const metadataCol = pickCol(available, ["metadata"]);
  const metadataSql = metadataCol ? ident(metadataCol) + " AS metadata" : "NULL::jsonb AS metadata";
  const rows = await queryRows(
    sql,
    `SELECT
        ${aliasedTextCol(pickCol(available, ["id"]), "id")},
        ${aliasedTextCol(tenantCol, "tenant_id")},
        ${createdSql},
        ${aliasedTextCol(pickCol(available, ["actor_id"]), "actor_id")},
        ${aliasedTextCol(pickCol(available, ["actor_label"]), "actor_label")},
        ${aliasedTextCol(pickCol(available, ["actor_user_id"]), "actor_user_id")},
        ${aliasedTextCol(pickCol(available, ["actor_text"]), "actor_text")},
        ${aliasedTextCol(eventTypeCol, "event_type")},
        ${aliasedTextCol(pickCol(available, ["entity_type"]), "entity_type")},
        ${aliasedTextCol(pickCol(available, ["entity_id"]), "entity_id")},
        ${aliasedTextCol(pickCol(available, ["entity_href", "href"]), "entity_href")},
        ${aliasedTextCol(pickCol(available, ["summary"]), "summary")},
        ${metadataSql}
     FROM ${CRM_AUDIT_TABLE}
     WHERE ${where.join(" AND ")}
     ORDER BY ${createdCol ? ident(createdCol) + " DESC" : "1"}
     LIMIT ${limitP} OFFSET ${offsetP}`,
    listParams
  );
  const events: CrmAuditEvent[] = [];
  for (let i = 0; i < rows.length; i++) {
    const mapped = mapCrmAuditEventRow(rows[i]);
    if (mapped) events.push(mapped);
  }
  return { events: events, total: total };
}

/** Latest opportunity.won audit stamp for the listed ids only. Used for monthly win KPIs. */
export async function listCrmOpportunityWonDates(
  tenantId: string,
  opportunityIds?: readonly string[] | null
): Promise<Record<string, string>> {
  const ids: string[] = [];
  const raw = opportunityIds || [];
  for (let i = 0; i < raw.length; i++) {
    const id = textField(raw[i]);
    if (id) ids.push(id);
  }
  if (!ids.length) return {};
  const sql = asSql(getCrmSql());
  const tid = tenantUuid(tenantId);
  if (!tid) return {};
  try {
    const available = await loadTableColumns(sql, "crm_audit_events");
    if (!available.size) return {};
    const tenantCol = pickCol(available, ["tenant_id"]);
    const eventTypeCol = pickCol(available, ["event_type", "action"]);
    const entityIdCol = pickCol(available, ["entity_id"]);
    const createdCol = pickCol(available, ["created_at"]);
    if (!tenantCol || !eventTypeCol || !entityIdCol || !createdCol) return {};
    const aliases = crmAuditEventTypeAliases(CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_WON);
    const params: unknown[] = [tid];
    const placeholders: string[] = [];
    for (let i = 0; i < aliases.length; i++) {
      params.push(aliases[i]);
      placeholders.push("$" + params.length);
    }
    params.push(ids);
    const idsPlaceholder = "$" + params.length + "::text[]";
    const rows = await queryRows(
      sql,
      `SELECT DISTINCT ON (${ident(entityIdCol)})
          ${ident(entityIdCol)}::text AS entity_id,
          ${ident(createdCol)} AS won_at
       FROM ${CRM_AUDIT_TABLE}
       WHERE ${ident(tenantCol)} = $1::uuid
         AND ${ident(eventTypeCol)} IN (${placeholders.join(", ")})
         AND ${ident(entityIdCol)}::text = ANY(${idsPlaceholder})
         AND NULLIF(TRIM(${ident(entityIdCol)}::text), '') IS NOT NULL
       ORDER BY ${ident(entityIdCol)}, ${ident(createdCol)} DESC`,
      params
    );
    const events: Array<{ eventType: string; entityType: string; entityId: string; createdAt: string }> = [];
    for (let i = 0; i < rows.length; i++) {
      events.push({
        eventType: CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_WON,
        entityType: "opportunity",
        entityId: textField(rows[i].entity_id),
        createdAt: isoAuditStamp(rows[i].won_at),
      });
    }
    return wonAtByOpportunityId(events);
  } catch (reason: unknown) {
    const message =
      reason && (reason as Error).message ? String((reason as Error).message) : String(reason);
    console.error("[crm-won-dates] list failed", message);
    return {};
  }
}

export async function listCrmAuditEvents(opts: {
  tenantId: string;
  eventType?: string | null;
  limit?: unknown;
  offset?: unknown;
}): Promise<{
  events: CrmAuditEvent[];
  total: number;
  limit: number;
  offset: number;
  derived: boolean;
  source: { env: string; table: string };
}> {
  const limit = clampCrmAuditLimit(opts.limit);
  const offset = clampCrmAuditOffset(opts.offset);
  const source = { env: "CRM_DATABASE_URL", table: CRM_AUDIT_TABLE };
  let storedDenied: unknown = null;
  try {
    const stored = await listStoredCrmAuditEvents({
      tenantId: opts.tenantId,
      eventType: opts.eventType,
      limit: limit,
      offset: offset,
    });
    if (stored.total > 0) {
      return {
        events: stored.events,
        total: stored.total,
        limit: limit,
        offset: offset,
        derived: false,
        source: source,
      };
    }
  } catch (e: unknown) {
    if (!isMissingRelation(e) && !isPermissionError(e)) {
      throw e;
    }
    storedDenied = e;
  }

  const derived = filterCrmAuditEvents(await loadDerivedCreates(opts.tenantId, 200), opts.eventType);
  const feed = resolveCrmAuditFeed([], derived);
  if (storedDenied && !feed.events.length) {
    throw new Error(crmAuditSetupError(storedDenied));
  }
  const page = paginateCrmAuditEvents(feed.events, limit, offset);
  return {
    events: page.events,
    total: page.total,
    limit: page.limit,
    offset: page.offset,
    derived: feed.derived,
    source: source,
  };
}
