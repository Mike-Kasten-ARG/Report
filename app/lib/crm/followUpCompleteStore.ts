/**
 * Persist Today complete / reschedule on crm_activities + crm_opportunities.
 * One transaction: clear reminders, write the note, write the audit event.
 * Note and audit insert only when a clear actually returned a row.
 * No stage move. Never ALTER NTE_*.
 *
 * Non-UUID tenants still get an audit row: tenant_id is a deterministic UUID v5
 * of the tenant tag (crm_audit_events.tenant_id is uuid). metadata.tenantTag
 * keeps the original tag.
 */

import { createHash } from "node:crypto";
import { crmTenantMatchers, resolveCrmTenantId } from "./accountsModel";
import { CRM_YB_TENANT_ID } from "./accountsRoutes";
import { getCrmFollowUp } from "./activitiesMvp";
import { CRM_TODAY_TZ, crmLocalIsoDate, parseFollowUpAt } from "./activitiesMvpModel";
import { isCrmAuditTenantUuid, type WriteCrmAuditEventInput } from "./auditModel";
import { getCrmSql } from "./db";
import {
  buildClearActivityFollowUpSql,
  buildClearOpportunityNextActionSql,
  crmFollowUpNotFound,
  followUpCompleteAllowed,
  isCrmAccountLookupId,
  requireCrmFollowUpTenantId,
  requireTenantMatchers,
  followUpCompleteAuditSummary,
  followUpCompleteNote,
  followUpRescheduleAuditSummary,
  followUpRescheduleNote,
  followUpShouldPersistNote,
  resolveCrmFollowUpCompleteTargetFromRows,
  CRM_FOLLOWUP_COMPLETED_EVENT,
  CRM_FOLLOWUP_RESCHEDULED_EVENT,
  type CrmFollowUpCompleteTarget,
  type CrmFollowUpCompleteWrite,
  type CrmFollowUpSqlStatement,
} from "./followUpComplete";
import { getCrmOpportunity } from "./opportunities";
import { crmFollowUpHref } from "./activitiesMvpModel";
import { wrapCrmDb } from "./schemaErrors";
import type { CrmBookScope } from "../auth/crmRoles";

type ActivityWriteColumns = {
  id: string;
  tenant: string;
  accountCustNum: string | null;
  customer: string | null;
  opportunity: string | null;
  type: string;
  subject: string | null;
  body: string;
  followUpAt: string | null;
  createdBy: string | null;
  createdAt: string;
};

type OpportunityWriteColumns = {
  id: string;
  tenant: string | null;
  nextAction: string | null;
  nextActionDue: string | null;
};

let cachedActivityCols: ActivityWriteColumns | null = null;
let cachedOppCols: OpportunityWriteColumns | null = null;

const AUDIT_TENANT_NS = "6ba7b810-9dad-11d1-80b4-00c04fd430c8";

function text(value: unknown, fallback = ""): string {
  const out = String(value == null ? "" : value).trim();
  return out || fallback;
}

function ident(name: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error("Invalid CRM column");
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
  if (!col) throw new Error("public.crm_activities is missing " + label);
  return col;
}

async function queryRows(sql: any, query: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  const result = typeof sql.query === "function" ? await sql.query(query, params) : await sql(query, params);
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  if (result && Array.isArray(result.rows)) return result.rows as Record<string, unknown>[];
  return [];
}

async function loadTableColumns(sql: any, tableName: string): Promise<Set<string>> {
  const rows = await queryRows(
    sql,
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1
     ORDER BY ordinal_position`,
    [tableName]
  );
  const available = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const name = String(rows[i].column_name || "")
      .trim()
      .toLowerCase();
    if (name) available.add(name);
  }
  return available;
}

async function loadActivityWriteColumns(sql: any): Promise<ActivityWriteColumns> {
  if (cachedActivityCols) return cachedActivityCols;
  const available = await loadTableColumns(sql, "crm_activities");
  if (!available.size) throw new Error("public.crm_activities was not found on CRM_DATABASE_URL");
  cachedActivityCols = {
    id: requireColumn(available, ["id"], "id"),
    tenant: requireColumn(available, ["tenant_id", "tenant"], "tenant"),
    accountCustNum: pickColumn(available, ["account_cust_num", "customer_id", "nte_customer_id", "account_id"]),
    customer: pickColumn(available, ["customer_id", "nte_customer_id", "account_id"]),
    opportunity: pickColumn(available, ["opportunity_id", "opp_id"]),
    type: requireColumn(available, ["type", "activity_type", "note_type"], "type"),
    subject: pickColumn(available, ["subject", "title"]),
    body: requireColumn(available, ["body", "note", "notes", "text", "description"], "body"),
    followUpAt: pickColumn(available, ["follow_up_at", "followup_at", "due_at"]),
    createdBy: pickColumn(available, ["created_by", "createdby", "author"]),
    createdAt: requireColumn(available, ["created_at", "createdat", "inserted_at"], "created_at"),
  };
  return cachedActivityCols;
}

async function loadOpportunityWriteColumns(sql: any): Promise<OpportunityWriteColumns | null> {
  if (cachedOppCols) return cachedOppCols;
  const available = await loadTableColumns(sql, "crm_opportunities");
  if (!available.size) return null;
  const nextActionDue = pickColumn(available, ["next_action_due", "nextactiondue"]);
  if (!nextActionDue) return null;
  const tenant = pickColumn(available, ["tenant_id", "tenant"]);
  if (!tenant) throw new Error("CRM follow-up writes require an opportunity tenant column");
  cachedOppCols = {
    id: pickColumn(available, ["id", "opportunity_id"]) || "id",
    tenant: tenant,
    nextAction: pickColumn(available, ["next_action", "nextaction"]),
    nextActionDue: nextActionDue,
  };
  return cachedOppCols;
}

function newId(): string {
  const cryptoObj = typeof globalThis !== "undefined" ? (globalThis as { crypto?: Crypto }).crypto : undefined;
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") {
    return cryptoObj.randomUUID();
  }
  return "00000000-0000-4000-8000-" + String(Date.now()).padStart(12, "0").slice(-12);
}

/**
 * UUID v5 so crm_audit_events.tenant_id (uuid) can store a non-UUID tenant tag.
 * YB's company tag maps to the locked YB uuid. Other tags are hashed — never
 * fail open onto another tenant's audit rows.
 */
export function crmAuditTenantKey(tenantId: string): string {
  const resolved = text(tenantId);
  if (isCrmAuditTenantUuid(resolved)) return resolved;
  const yb = resolveCrmTenantId({ tenantId: resolved, tenantCompanyTag: resolved });
  if (yb === CRM_YB_TENANT_ID) return CRM_YB_TENANT_ID;
  const ns = Buffer.from(AUDIT_TENANT_NS.replace(/-/g, ""), "hex");
  const hash = createHash("sha1").update(ns).update(resolved).digest();
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20, 32)].join("-");
}

function crmFollowUpTenantMatchers(tenantId: string): string[] {
  return requireTenantMatchers(crmTenantMatchers(requireCrmFollowUpTenantId(tenantId)));
}

export function assertCrmWriteTransaction(sql: any): void {
  if (!sql || typeof sql.transaction !== "function") {
    throw new Error("CRM follow-up writes require sql.transaction");
  }
}

export async function runCrmSqlStatements(
  sql: any,
  statements: CrmFollowUpSqlStatement[]
): Promise<Record<string, unknown>[][]> {
  assertCrmWriteTransaction(sql);
  return sql.transaction(function (txn: any) {
    return statements.map(function (statement) {
      return typeof txn.query === "function" ? txn.query(statement.text, statement.params) : txn(statement.text, statement.params);
    });
  });
}

function buildInsertActivitySql(
  cols: ActivityWriteColumns,
  input: {
    id: string;
    tenantId: string;
    type: string;
    body: string;
    accountCustNum: string;
    opportunityId: string;
    followUpAt: string | null;
    createdBy: string | null;
  }
): CrmFollowUpSqlStatement {
  const names: string[] = [ident(cols.id), ident(cols.tenant), ident(cols.type), ident(cols.body)];
  const values: unknown[] = [input.id, input.tenantId, input.type, input.body];
  if (cols.accountCustNum) {
    names.push(ident(cols.accountCustNum));
    values.push(input.accountCustNum);
  }
  if (cols.customer && cols.customer !== cols.accountCustNum && isCrmAccountLookupId(input.accountCustNum)) {
    names.push(ident(cols.customer));
    values.push(input.accountCustNum);
  }
  if (cols.opportunity) {
    names.push(ident(cols.opportunity));
    values.push(input.opportunityId || null);
  }
  if (cols.subject) {
    names.push(ident(cols.subject));
    values.push(input.body.split(/\n/)[0].trim().slice(0, 160) || "Note");
  }
  if (cols.followUpAt && input.followUpAt) {
    names.push(ident(cols.followUpAt));
    values.push(input.followUpAt);
  }
  if (cols.createdBy) {
    names.push(ident(cols.createdBy));
    values.push(input.createdBy);
  }
  const placeholders: string[] = [];
  for (let i = 0; i < values.length; i++) placeholders.push("$" + (i + 1));
  return {
    kind: "persist",
    text: "INSERT INTO public.crm_activities (" + names.join(", ") + ") VALUES (" + placeholders.join(", ") + ")",
    params: values,
  };
}

function buildInsertAuditSql(input: WriteCrmAuditEventInput & { tenantTag?: string }): CrmFollowUpSqlStatement {
  const tenantId = crmAuditTenantKey(input.tenantId);
  const metadata = asMetadata(input.metadata);
  if (input.tenantTag && !isCrmAuditTenantUuid(input.tenantId)) metadata.tenantTag = input.tenantTag;
  const params: unknown[] = [
    tenantId,
    text(input.actorId) || null,
    text(input.actorLabel) || null,
    text(input.eventType),
    text(input.entityType) || null,
    text(input.entityId) || null,
    text(input.entityHref) || null,
    text(input.summary).slice(0, 2000) || null,
    JSON.stringify(metadata),
  ];
  return {
    kind: "persist",
    text:
      "INSERT INTO public.crm_audit_events (tenant_id, actor_id, actor_label, event_type, entity_type, entity_id, entity_href, summary, metadata) VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)",
    params: params,
  };
}

function asMetadata(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return { ...(value as Record<string, unknown>) };
}

/**
 * One statement: UPDATE … RETURNING, then INSERT note + audit only when a
 * clear returned a row. Safe for a second POST.
 */
export function buildCrmFollowUpPersistSql(opts: {
  clearActivity?: CrmFollowUpSqlStatement | null;
  clearOpportunity?: CrmFollowUpSqlStatement | null;
  insertNote: CrmFollowUpSqlStatement;
  insertAudit: CrmFollowUpSqlStatement;
}): CrmFollowUpSqlStatement {
  const params: unknown[] = [];
  const exists: string[] = [];
  const staged: { name: string; text: string }[] = [];
  function addClear(name: string, statement: CrmFollowUpSqlStatement) {
    const rewritten = rewritePlaceholders(statement, params);
    staged.push({ name: name, text: rewritten + (/\bRETURNING\b/i.test(rewritten) ? "" : " RETURNING 1") });
    exists.push("EXISTS (SELECT 1 FROM " + name + ")");
  }
  if (opts.clearActivity) addClear("cleared_activities", opts.clearActivity);
  if (opts.clearOpportunity) addClear("cleared_opportunities", opts.clearOpportunity);
  if (!staged.length) {
    return { kind: "persist", text: "SELECT 1 WHERE FALSE", params: [] };
  }
  const noteSql = valuesInsertToSelect(rewritePlaceholders(opts.insertNote, params));
  const auditSql = valuesInsertToSelect(rewritePlaceholders(opts.insertAudit, params));
  const gate = exists.join(" OR ");
  staged.push({
    name: "persisted_note",
    text: noteSql + " WHERE " + gate + " RETURNING 1",
  });
  const cteSql = staged
    .map(function (row) {
      return row.name + " AS (" + row.text + ")";
    })
    .join(", ");
  return {
    kind: "persist",
    text: "WITH " + cteSql + " " + auditSql + " WHERE EXISTS (SELECT 1 FROM persisted_note) RETURNING 1",
    params: params,
  };
}

function rewritePlaceholders(statement: CrmFollowUpSqlStatement, params: unknown[]): string {
  const offset = params.length;
  for (let i = 0; i < statement.params.length; i++) params.push(statement.params[i]);
  return statement.text.replace(/\$(\d+)/g, function (_match, raw: string) {
    return "$" + (offset + Number(raw));
  });
}

function valuesInsertToSelect(insertSql: string): string {
  const match = insertSql.match(/^INSERT INTO ([\s\S]+?) VALUES \(([\s\S]+)\)$/i);
  if (!match) {
    throw new Error("CRM follow-up persist SQL must be INSERT ... VALUES");
  }
  return "INSERT INTO " + match[1] + " SELECT " + match[2];
}

export async function resolveCrmFollowUpCompleteTarget(opts: {
  tenantId: string;
  write: CrmFollowUpCompleteWrite;
  scope: CrmBookScope;
}): Promise<CrmFollowUpCompleteTarget> {
  const write = opts.write;
  if (write.accountId && !followUpCompleteAllowed({ scope: opts.scope, accountCustNum: write.accountId })) {
    throw crmFollowUpNotFound();
  }

  let activity = null;
  if (write.activityId) {
    const row = await getCrmFollowUp({
      tenantId: opts.tenantId,
      activityId: write.activityId,
      scope: opts.scope,
    });
    activity = row
      ? { id: row.id, accountCustNum: text(row.accountCustNum), opportunityId: text(row.opportunityId) }
      : null;
    if (!activity) throw crmFollowUpNotFound();
    if (!activity.accountCustNum || !followUpCompleteAllowed({ scope: opts.scope, accountCustNum: activity.accountCustNum })) {
      throw crmFollowUpNotFound();
    }
    if (write.opportunityId && write.opportunityId !== activity.opportunityId) {
      throw crmFollowUpNotFound();
    }
  }

  const oppId = write.activityId ? text(activity && activity.opportunityId) : write.opportunityId;
  let opportunity = null;
  if (oppId) {
    const existing = await getCrmOpportunity({
      tenantId: opts.tenantId,
      opportunityId: oppId,
      scope: opts.scope,
    });
    opportunity = existing && existing.opportunity
      ? { id: existing.opportunity.id || oppId, nteCustomerId: text(existing.opportunity.nteCustomerId) }
      : null;
  }

  return resolveCrmFollowUpCompleteTargetFromRows({
    write: write,
    scope: opts.scope,
    activity: write.activityId ? activity : undefined,
    opportunity: oppId ? opportunity : undefined,
  });
}

export function buildCrmFollowUpWriteStatements(opts: {
  tenantId: string;
  actorId?: string | null;
  actorLabel?: string | null;
  write: CrmFollowUpCompleteWrite;
  target: CrmFollowUpCompleteTarget;
  activityCols: ActivityWriteColumns;
  opportunityCols?: OpportunityWriteColumns | null;
  asOf: string;
}): CrmFollowUpSqlStatement[] {
  const matchers = crmFollowUpTenantMatchers(opts.tenantId);
  const clearActivity =
    opts.activityCols.followUpAt
      ? buildClearActivityFollowUpSql({
          tenantColumn: opts.activityCols.tenant,
          idColumn: opts.activityCols.id,
          followUpAtColumn: opts.activityCols.followUpAt,
          opportunityColumn: opts.activityCols.opportunity,
          tenantMatchers: matchers,
          activityId: opts.target.activityId,
          opportunityId: opts.target.opportunityId,
          asOf: opts.asOf,
          timezone: CRM_TODAY_TZ,
        })
      : null;
  const clearOpportunity =
    opts.target.opportunityId && opts.opportunityCols && opts.opportunityCols.nextActionDue
      ? buildClearOpportunityNextActionSql({
          tenantColumn: opts.opportunityCols.tenant,
          idColumn: opts.opportunityCols.id,
          nextActionColumn: opts.opportunityCols.nextAction,
          nextActionDueColumn: opts.opportunityCols.nextActionDue,
          tenantMatchers: matchers,
          opportunityId: opts.target.opportunityId,
          nextAction: opts.write.mode === "reschedule" ? opts.write.nextAction || null : null,
          nextActionDue: opts.write.mode === "reschedule" ? opts.write.followUpAt || null : null,
          mode: opts.write.mode,
        })
      : null;
  const noteBody =
    opts.write.mode === "reschedule"
      ? opts.write.note || followUpRescheduleNote(opts.write.nextAction)
      : followUpCompleteNote(opts.write.note);
  const followUpAt =
    opts.write.mode === "reschedule" && opts.write.followUpAt ? parseFollowUpAt(opts.write.followUpAt) : null;
  const insertNote = buildInsertActivitySql(opts.activityCols, {
    id: newId(),
    tenantId: opts.tenantId,
    type: "note",
    body: noteBody,
    accountCustNum: opts.target.accountCustNum,
    opportunityId: opts.target.opportunityId,
    followUpAt: followUpAt,
    createdBy: text(opts.actorLabel) || null,
  });
  const eventType = opts.write.mode === "reschedule" ? CRM_FOLLOWUP_RESCHEDULED_EVENT : CRM_FOLLOWUP_COMPLETED_EVENT;
  const summary =
    opts.write.mode === "reschedule"
      ? followUpRescheduleAuditSummary(opts.target)
      : followUpCompleteAuditSummary(opts.target);
  const insertAudit = buildInsertAuditSql({
    tenantId: opts.tenantId,
    tenantTag: text(opts.tenantId),
    actorId: opts.actorId,
    actorLabel: opts.actorLabel,
    eventType: eventType,
    entityType: opts.target.opportunityId ? "opportunity" : "activity",
    entityId: opts.target.opportunityId || opts.target.activityId,
    entityHref: crmFollowUpHref({
      accountCustNum: opts.target.accountCustNum,
      opportunityId: opts.target.opportunityId,
    }),
    summary: summary,
    metadata: {
      activityId: opts.target.activityId || null,
      opportunityId: opts.target.opportunityId || null,
      accountCustNum: opts.target.accountCustNum,
      mode: opts.write.mode,
    },
  });
  const persist = buildCrmFollowUpPersistSql({
    clearActivity: clearActivity,
    clearOpportunity: clearOpportunity,
    insertNote: insertNote,
    insertAudit: insertAudit,
  });
  const statements: CrmFollowUpSqlStatement[] = [];
  if (clearActivity) statements.push(clearActivity);
  if (clearOpportunity) statements.push(clearOpportunity);
  statements.push(insertNote);
  statements.push(insertAudit);
  statements.push(persist);
  return statements;
}

export function crmFollowUpWriteClearStatements(statements: CrmFollowUpSqlStatement[]): CrmFollowUpSqlStatement[] {
  const out: CrmFollowUpSqlStatement[] = [];
  for (let i = 0; i < statements.length; i++) {
    if (statements[i].kind === "clear") out.push(statements[i]);
  }
  return out;
}

export function crmFollowUpWritePersistStatement(statements: CrmFollowUpSqlStatement[]): CrmFollowUpSqlStatement | null {
  for (let i = statements.length - 1; i >= 0; i--) {
    if (statements[i].kind === "persist" && /WITH /i.test(statements[i].text)) return statements[i];
  }
  return null;
}

export async function applyCrmFollowUpWrite(opts: {
  tenantId: string;
  actorId?: string | null;
  actorLabel?: string | null;
  scope: CrmBookScope;
  write: CrmFollowUpCompleteWrite;
  asOf?: string | null;
}): Promise<{
  target: CrmFollowUpCompleteTarget;
  mode: CrmFollowUpCompleteWrite["mode"];
  cleared: boolean;
}> {
  const tenantId = requireCrmFollowUpTenantId(opts.tenantId);
  const target = await resolveCrmFollowUpCompleteTarget({
    tenantId: tenantId,
    write: opts.write,
    scope: opts.scope,
  });
  const asOf = text(opts.asOf) || crmLocalIsoDate();
  let cleared = false;
  await wrapCrmDb("public.crm_activities", "SELECT, INSERT, UPDATE", async function () {
    const sql = getCrmSql();
    assertCrmWriteTransaction(sql);
    const activityCols = await loadActivityWriteColumns(sql);
    const opportunityCols = target.opportunityId ? await loadOpportunityWriteColumns(sql) : null;
    const statements = buildCrmFollowUpWriteStatements({
      tenantId: tenantId,
      actorId: opts.actorId,
      actorLabel: opts.actorLabel,
      write: opts.write,
      target: target,
      activityCols: activityCols,
      opportunityCols: opportunityCols,
      asOf: asOf,
    });
    const persist = crmFollowUpWritePersistStatement(statements);
    if (!persist) throw new Error("CRM follow-up persist SQL was not built");
    const result = await runCrmSqlStatements(sql, [persist]);
    cleared = followUpShouldPersistNote(result);
  });
  return { target: target, mode: opts.write.mode, cleared: cleared };
}
