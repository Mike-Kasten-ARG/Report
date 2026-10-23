/**
 * Persist Today complete / reschedule on crm_activities + crm_opportunities.
 * One transaction: clear reminders, write the note, write followup.completed.
 * No stage move. Never ALTER NTE_*.
 */

import { crmTenantMatchers, resolveCrmTenantId } from "./accountsModel";
import { getCrmFollowUp, requireCrmFollowUpAccount, requireCrmFollowUpParents } from "./activitiesMvp";
import { CRM_TODAY_TZ, crmLocalIsoDate, parseFollowUpAt } from "./activitiesMvpModel";
import { isCrmAuditTenantUuid, type WriteCrmAuditEventInput } from "./auditModel";
import { getCrmSql } from "./db";
import {
  buildClearActivityFollowUpSql,
  buildClearOpportunityNextActionSql,
  followUpCompleteAllowed,
  followUpCompleteAuditSummary,
  followUpCompleteNote,
  followUpRescheduleNote,
  preferCrmFollowUpAccountId,
  CRM_FOLLOWUP_COMPLETED_EVENT,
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
  cachedOppCols = {
    id: pickColumn(available, ["id", "opportunity_id"]) || "id",
    tenant: pickColumn(available, ["tenant_id", "tenant"]),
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

function tenantUuid(tenantId: string): string | null {
  const resolved = resolveCrmTenantId({ tenantId: tenantId });
  return isCrmAuditTenantUuid(resolved) ? resolved : null;
}

export async function runCrmSqlStatements(
  sql: any,
  statements: CrmFollowUpSqlStatement[]
): Promise<Record<string, unknown>[][]> {
  if (typeof sql.transaction === "function") {
    return sql.transaction(function (txn: any) {
      return statements.map(function (statement) {
        return typeof txn.query === "function" ? txn.query(statement.text, statement.params) : txn(statement.text, statement.params);
      });
    });
  }
  const out: Record<string, unknown>[][] = [];
  for (let i = 0; i < statements.length; i++) {
    out.push(await queryRows(sql, statements[i].text, statements[i].params));
  }
  return out;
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
  if (cols.customer && cols.customer !== cols.accountCustNum) {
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
    text: "INSERT INTO public.crm_activities (" + names.join(", ") + ") VALUES (" + placeholders.join(", ") + ")",
    params: values,
  };
}

function buildInsertAuditSql(input: WriteCrmAuditEventInput): CrmFollowUpSqlStatement | null {
  const tenantId = tenantUuid(input.tenantId);
  if (!tenantId) return null;
  const params: unknown[] = [
    tenantId,
    text(input.actorId) || null,
    text(input.actorLabel) || null,
    text(input.eventType),
    text(input.entityType) || null,
    text(input.entityId) || null,
    text(input.entityHref) || null,
    text(input.summary).slice(0, 2000) || null,
    input.metadata == null ? null : JSON.stringify(input.metadata),
  ];
  return {
    text:
      "INSERT INTO public.crm_audit_events (tenant_id, actor_id, actor_label, event_type, entity_type, entity_id, entity_href, summary, metadata) VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)",
    params: params,
  };
}

export async function resolveCrmFollowUpCompleteTarget(opts: {
  tenantId: string;
  write: CrmFollowUpCompleteWrite;
  scope?: CrmBookScope | null;
}): Promise<CrmFollowUpCompleteTarget> {
  let activityId = text(opts.write.activityId);
  let opportunityId = text(opts.write.opportunityId);
  let accountCustNum = text(opts.write.accountId);

  let activityAccount = "";
  if (activityId) {
    const activity = await getCrmFollowUp({ tenantId: opts.tenantId, activityId: activityId });
    if (!activity) throw new Error("Activity not found");
    activityAccount = text(activity.accountCustNum);
    accountCustNum = accountCustNum || activityAccount;
    opportunityId = opportunityId || activity.opportunityId;
    if (opportunityId && activity.opportunityId && activity.opportunityId !== opportunityId) {
      throw new Error("Activity does not belong to this opportunity");
    }
  }

  if (opportunityId) {
    const existing = await getCrmOpportunity({
      tenantId: opts.tenantId,
      opportunityId: opportunityId,
      scope: opts.scope,
    });
    if (!existing || !existing.opportunity) throw new Error("Opportunity not found");
    accountCustNum = preferCrmFollowUpAccountId({
      opportunityAccount: existing.opportunity.nteCustomerId,
      writeAccount: accountCustNum,
      activityAccount: activityAccount,
    });
    const parents = await requireCrmFollowUpParents({
      tenantId: opts.tenantId,
      accountCustNum: accountCustNum,
      opportunityId: existing.opportunity.id || opportunityId,
      scope: opts.scope,
    });
    if (!followUpCompleteAllowed({ scope: opts.scope, accountCustNum: parents.accountCustNum })) {
      throw new Error("Opportunity not found");
    }
    return {
      activityId: activityId,
      opportunityId: parents.opportunityId || opportunityId,
      accountCustNum: parents.accountCustNum,
    };
  }

  if (!accountCustNum) throw new Error("accountCustNum is required");
  const account = await requireCrmFollowUpAccount({
    tenantId: opts.tenantId,
    accountCustNum: accountCustNum,
    scope: opts.scope,
  });
  if (!followUpCompleteAllowed({ scope: opts.scope, accountCustNum: account })) {
    throw new Error("Account not found");
  }
  return { activityId: activityId, opportunityId: "", accountCustNum: account };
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
  const matchers = crmTenantMatchers(opts.tenantId);
  const statements: CrmFollowUpSqlStatement[] = [];
  if (opts.activityCols.followUpAt) {
    statements.push(
      buildClearActivityFollowUpSql({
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
    );
  }
  if (opts.target.opportunityId && opts.opportunityCols && opts.opportunityCols.nextActionDue) {
    const nextDue = opts.write.mode === "reschedule" ? opts.write.followUpAt || null : null;
    const nextAction = opts.write.mode === "reschedule" ? opts.write.nextAction || null : null;
    statements.push(
      buildClearOpportunityNextActionSql({
        tenantColumn: opts.opportunityCols.tenant,
        idColumn: opts.opportunityCols.id,
        nextActionColumn: opts.opportunityCols.nextAction,
        nextActionDueColumn: opts.opportunityCols.nextActionDue,
        tenantMatchers: matchers,
        opportunityId: opts.target.opportunityId,
        nextAction: nextAction,
        nextActionDue: nextDue,
      })
    );
  }
  const noteBody =
    opts.write.mode === "reschedule"
      ? opts.write.note || followUpRescheduleNote(opts.write.nextAction)
      : followUpCompleteNote(opts.write.note);
  const followUpAt =
    opts.write.mode === "reschedule" && opts.write.followUpAt ? parseFollowUpAt(opts.write.followUpAt) : null;
  statements.push(
    buildInsertActivitySql(opts.activityCols, {
      id: newId(),
      tenantId: opts.tenantId,
      type: "note",
      body: noteBody,
      accountCustNum: opts.target.accountCustNum,
      opportunityId: opts.target.opportunityId,
      followUpAt: followUpAt,
      createdBy: text(opts.actorLabel) || null,
    })
  );
  if (opts.write.mode === "complete") {
    const audit = buildInsertAuditSql({
      tenantId: opts.tenantId,
      actorId: opts.actorId,
      actorLabel: opts.actorLabel,
      eventType: CRM_FOLLOWUP_COMPLETED_EVENT,
      entityType: opts.target.opportunityId ? "opportunity" : "activity",
      entityId: opts.target.opportunityId || opts.target.activityId,
      entityHref: crmFollowUpHref({
        accountCustNum: opts.target.accountCustNum,
        opportunityId: opts.target.opportunityId,
      }),
      summary: followUpCompleteAuditSummary(opts.target),
      metadata: {
        activityId: opts.target.activityId || null,
        opportunityId: opts.target.opportunityId || null,
        accountCustNum: opts.target.accountCustNum,
      },
    });
    if (audit) statements.push(audit);
  }
  return statements;
}

export async function applyCrmFollowUpWrite(opts: {
  tenantId: string;
  actorId?: string | null;
  actorLabel?: string | null;
  scope?: CrmBookScope | null;
  write: CrmFollowUpCompleteWrite;
  asOf?: string | null;
}): Promise<{
  target: CrmFollowUpCompleteTarget;
  mode: CrmFollowUpCompleteWrite["mode"];
  cleared: true;
}> {
  const target = await resolveCrmFollowUpCompleteTarget({
    tenantId: opts.tenantId,
    write: opts.write,
    scope: opts.scope,
  });
  const asOf = text(opts.asOf) || crmLocalIsoDate();
  await wrapCrmDb("public.crm_activities", "SELECT, INSERT, UPDATE", async function () {
    const sql = getCrmSql();
    const activityCols = await loadActivityWriteColumns(sql);
    const opportunityCols = target.opportunityId ? await loadOpportunityWriteColumns(sql) : null;
    const statements = buildCrmFollowUpWriteStatements({
      tenantId: opts.tenantId,
      actorId: opts.actorId,
      actorLabel: opts.actorLabel,
      write: opts.write,
      target: target,
      activityCols: activityCols,
      opportunityCols: opportunityCols,
      asOf: asOf,
    });
    await runCrmSqlStatements(sql, statements);
  });
  return { target: target, mode: opts.write.mode, cleared: true };
}
