/**
 * CRM #2 follow-up activities on public.crm_activities (CRM_DATABASE_URL).
 * Scaffold for Coder 4: list/create on Account + Opp, Today due list.
 * Probe columns. Never CREATE/ALTER at request time. Never touch NTE_*.
 * Hard rule: no commission fields or copy. Not a CRM object.
 * Client UI must import activitiesMvpModel.ts — do not import this file from "use client".
 */

import { crmTenantMatchers } from "./accountsModel";
import {
  CRM_ACTIVITIES_TABLE,
  crmActivityTypeLabel,
  crmLocalIsoDate,
  crmMissingColumnError,
  DEFAULT_CRM_ACTIVITY_TYPE,
  followUpDateKey,
  isoStamp,
  mapCrmFollowUpRow,
  parseFollowUpAt,
  requireAccountCustNum,
  requireCrmActivityType,
  requireCrmFollowUpBody,
  type CrmFollowUp,
  type CrmTodayItem,
} from "./activitiesMvpModel";
import { getCrmSql } from "./db";
import { crmOpportunityHref } from "./opportunityRoutes";
import { requireCrmTable, wrapCrmDb } from "./schemaErrors";

export {
  CRM_ACTIVITIES_TABLE,
  CRM_ACTIVITY_TYPES,
  CRM_TODAY_API,
  CRM_TODAY_HREF,
  accountActivitiesApiHref,
  crmActivityTypeLabel,
  crmFollowUpHref,
  crmLocalIsoDate,
  crmMissingColumnError,
  followUpDateKey,
  mapCrmFollowUpRow,
  opportunityActivitiesApiHref,
  parseCrmActivityType,
  parseFollowUpAt,
  requireAccountCustNum,
  requireCrmActivityType,
  requireCrmFollowUpBody,
  todayEmptyCopy,
  withLiveFollowUpAliases,
} from "./activitiesMvpModel";
export type { CrmActivityType, CrmFollowUp, CrmTodayItem } from "./activitiesMvpModel";

type ActivityColumns = {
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

const ID_CANDIDATES = ["id"];
const TENANT_CANDIDATES = ["tenant_id", "tenant"];
const ACCOUNT_CANDIDATES = ["account_cust_num", "customer_id", "nte_customer_id", "account_id"];
const CUSTOMER_CANDIDATES = ["customer_id", "nte_customer_id", "account_id"];
const OPPORTUNITY_CANDIDATES = ["opportunity_id", "opp_id"];
const TYPE_CANDIDATES = ["type", "activity_type", "note_type"];
const SUBJECT_CANDIDATES = ["subject", "title"];
const BODY_CANDIDATES = ["body", "note", "notes", "text", "description"];
const FOLLOW_UP_CANDIDATES = ["follow_up_at", "followup_at", "due_at"];
const CREATED_BY_CANDIDATES = ["created_by", "createdby", "author"];
const CREATED_AT_CANDIDATES = ["created_at", "createdat", "inserted_at"];

let cachedColumns: ActivityColumns | null = null;

function ident(name: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error("Invalid crm_activities column");
  }
  return name;
}

function text(value: unknown, fallback = ""): string {
  const out = String(value == null ? "" : value).trim();
  return out || fallback;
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
  return wrapCrmDb(CRM_ACTIVITIES_TABLE, "SELECT, INSERT, UPDATE", fn);
}

async function queryRows(sql: any, query: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  const result = typeof sql.query === "function" ? await sql.query(query, params) : await sql(query, params);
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
    const name = String(rows[i].column_name || "")
      .trim()
      .toLowerCase();
    if (name) available.add(name);
  }
  if (!available.size) {
    await requireCrmTable(sql, "crm_activities", "SELECT, INSERT, UPDATE");
    throw new Error("public.crm_activities was not found on CRM_DATABASE_URL");
  }
  cachedColumns = {
    id: requireColumn(available, ID_CANDIDATES, "id"),
    tenant: requireColumn(available, TENANT_CANDIDATES, "tenant"),
    accountCustNum: pickColumn(available, ACCOUNT_CANDIDATES),
    customer: pickColumn(available, CUSTOMER_CANDIDATES),
    opportunity: pickColumn(available, OPPORTUNITY_CANDIDATES),
    type: requireColumn(available, TYPE_CANDIDATES, "type"),
    subject: pickColumn(available, SUBJECT_CANDIDATES),
    body: requireColumn(available, BODY_CANDIDATES, "body"),
    followUpAt: pickColumn(available, FOLLOW_UP_CANDIDATES),
    createdBy: pickColumn(available, CREATED_BY_CANDIDATES),
    createdAt: requireColumn(available, CREATED_AT_CANDIDATES, "created_at"),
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
  const accountExpr = cols.accountCustNum
    ? ident(cols.accountCustNum) + "::text"
    : cols.customer
      ? ident(cols.customer) + "::text"
      : "NULL";
  return [
    ident(cols.id) + "::text AS id",
    ident(cols.tenant) + "::text AS tenant_id",
    accountExpr + " AS account_cust_num",
    (cols.opportunity ? ident(cols.opportunity) + "::text" : "NULL") + " AS opportunity_id",
    ident(cols.type) + "::text AS type",
    ident(cols.body) + "::text AS body",
    (cols.followUpAt ? ident(cols.followUpAt) : "NULL") + " AS follow_up_at",
    (cols.createdBy ? ident(cols.createdBy) + "::text" : "NULL") + " AS created_by",
    ident(cols.createdAt) + " AS created_at",
  ].join(",\n        ");
}

function accountMatchSql(cols: ActivityColumns, accountCustNum: string, params: unknown[]): string {
  const parts: string[] = [];
  if (cols.accountCustNum) {
    params.push(accountCustNum);
    parts.push(ident(cols.accountCustNum) + "::text = $" + params.length);
  }
  if (cols.customer && cols.customer !== cols.accountCustNum) {
    params.push(accountCustNum);
    parts.push(ident(cols.customer) + "::text = $" + params.length);
  }
  if (!parts.length) {
    throw new Error(crmMissingColumnError("public.crm_activities", "account_cust_num", "ADD COLUMN account_cust_num text"));
  }
  return "(" + parts.join(" OR ") + ")";
}

export type ListCrmFollowUpsOpts = {
  tenantId: string;
  accountCustNum?: string | null;
  opportunityId?: string | null;
  dueOnOrBefore?: string | null;
  dueOnly?: boolean;
  limit?: number;
};

function listWhere(cols: ActivityColumns, opts: ListCrmFollowUpsOpts, params: unknown[]): string {
  const parts = [tenantInSql(cols, crmTenantMatchers(opts.tenantId), params)];
  const accountCustNum = text(opts.accountCustNum);
  const opportunityId = text(opts.opportunityId);
  if (accountCustNum) parts.push(accountMatchSql(cols, accountCustNum, params));
  if (opportunityId) {
    if (!cols.opportunity) parts.push("FALSE");
    else {
      params.push(opportunityId);
      parts.push(ident(cols.opportunity) + "::text = $" + params.length);
    }
  }
  if (opts.dueOnly || opts.dueOnOrBefore) {
    if (!cols.followUpAt) {
      throw new Error(crmMissingColumnError("public.crm_activities", "follow_up_at", "ADD COLUMN follow_up_at timestamptz"));
    }
    parts.push(ident(cols.followUpAt) + " IS NOT NULL");
    if (opts.dueOnOrBefore) {
      params.push(opts.dueOnOrBefore);
      parts.push(ident(cols.followUpAt) + "::date <= $" + params.length + "::date");
    }
  }
  return parts.join(" AND ");
}

export async function listCrmFollowUps(opts: ListCrmFollowUpsOpts): Promise<CrmFollowUp[]> {
  return wrapDb(async function () {
    const sql = getCrmSql();
    const cols = await loadActivityColumns(sql);
    const params: unknown[] = [];
    const where = listWhere(cols, opts, params);
    const limit = Number.isFinite(opts.limit) && (opts.limit as number) > 0 ? Math.min(Math.floor(opts.limit as number), 200) : 100;
    params.push(limit);
    const order = cols.followUpAt
      ? ident(cols.followUpAt) + " ASC NULLS LAST, " + ident(cols.createdAt) + " DESC"
      : ident(cols.createdAt) + " DESC";
    const rows = await queryRows(
      sql,
      `SELECT ${selectList(cols)}
       FROM ${CRM_ACTIVITIES_TABLE}
       WHERE ${where}
       ORDER BY ${order}
       LIMIT $${params.length}`,
      params
    );
    const out: CrmFollowUp[] = [];
    for (let i = 0; i < rows.length; i++) {
      const row = mapCrmFollowUpRow(rows[i]);
      if (row) out.push(row);
    }
    return out;
  });
}

export async function createCrmFollowUp(input: {
  tenantId: string;
  createdBy?: string | null;
  accountCustNum: unknown;
  opportunityId?: unknown;
  type?: unknown;
  body: unknown;
  followUpAt?: unknown;
}): Promise<CrmFollowUp> {
  const accountCustNum = requireAccountCustNum(input.accountCustNum);
  const body = requireCrmFollowUpBody(input.body);
  const type = input.type == null || text(input.type) === "" ? DEFAULT_CRM_ACTIVITY_TYPE : requireCrmActivityType(input.type);
  const opportunityId = text(input.opportunityId) || null;
  const followUpAt = parseFollowUpAt(input.followUpAt);
  const createdBy = text(input.createdBy) || null;
  const id = newId();
  return wrapDb(async function () {
    const sql = getCrmSql();
    const cols = await loadActivityColumns(sql);
    if (followUpAt && !cols.followUpAt) {
      throw new Error(crmMissingColumnError("public.crm_activities", "follow_up_at", "ADD COLUMN follow_up_at timestamptz"));
    }
    if (!cols.accountCustNum && !cols.customer) {
      throw new Error(crmMissingColumnError("public.crm_activities", "account_cust_num", "ADD COLUMN account_cust_num text"));
    }
    const names: string[] = [ident(cols.id), ident(cols.tenant), ident(cols.type), ident(cols.body)];
    const values: unknown[] = [id, input.tenantId, type, body];
    if (cols.accountCustNum) {
      names.push(ident(cols.accountCustNum));
      values.push(accountCustNum);
    }
    if (cols.customer && cols.customer !== cols.accountCustNum) {
      names.push(ident(cols.customer));
      values.push(accountCustNum);
    }
    if (cols.opportunity) {
      names.push(ident(cols.opportunity));
      values.push(opportunityId);
    }
    if (cols.subject) {
      names.push(ident(cols.subject));
      values.push(body.split(/\n/)[0].trim().slice(0, 160) || crmActivityTypeLabel(type));
    }
    if (cols.followUpAt && followUpAt) {
      names.push(ident(cols.followUpAt));
      values.push(followUpAt);
    }
    if (cols.createdBy) {
      names.push(ident(cols.createdBy));
      values.push(createdBy);
    }
    const placeholders: string[] = [];
    for (let i = 0; i < values.length; i++) placeholders.push("$" + (i + 1));
    const rows = await queryRows(
      sql,
      `INSERT INTO ${CRM_ACTIVITIES_TABLE} (${names.join(", ")})
       VALUES (${placeholders.join(", ")})
       RETURNING ${selectList(cols)}`,
      values
    );
    const saved = mapCrmFollowUpRow(rows[0]);
    if (!saved) throw new Error("Failed to save CRM activity");
    return saved;
  });
}

async function listDueOpportunityNextActions(opts: {
  tenantId: string;
  asOf: string;
  limit: number;
}): Promise<CrmTodayItem[]> {
  return wrapCrmDb("public.crm_opportunities", "SELECT, INSERT, UPDATE", async function () {
    const sql = getCrmSql();
    const colRows = await queryRows(
      sql,
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'crm_opportunities'
       ORDER BY ordinal_position`
    );
    const available = new Set<string>();
    for (let i = 0; i < colRows.length; i++) {
      const name = String(colRows[i].column_name || "")
        .trim()
        .toLowerCase();
      if (name) available.add(name);
    }
    if (!available.size) return [];
    const nextAction = pickColumn(available, ["next_action", "nextaction"]);
    const nextActionDue = pickColumn(available, ["next_action_due", "nextactiondue"]);
    if (!nextActionDue) return [];
    const id = pickColumn(available, ["id", "opportunity_id"]) || "id";
    const tenant = pickColumn(available, ["tenant_id", "tenant"]);
    const customer = pickColumn(available, ["nte_customer_id", "customer_id", "account_cust_num"]);
    const name = pickColumn(available, ["name", "title"]);
    const params: unknown[] = [opts.asOf];
    const parts = [ident(nextActionDue) + " IS NOT NULL", ident(nextActionDue) + "::date <= $1::date"];
    if (tenant) {
      const matchers = crmTenantMatchers(opts.tenantId);
      const placeholders: string[] = [];
      for (let i = 0; i < matchers.length; i++) {
        params.push(matchers[i]);
        placeholders.push("$" + params.length);
      }
      if (placeholders.length) parts.push("TRIM(" + ident(tenant) + "::text) IN (" + placeholders.join(", ") + ")");
    }
    params.push(opts.limit);
    const rows = await queryRows(
      sql,
      `SELECT ${ident(id)}::text AS id,
              ${tenant ? ident(tenant) + "::text" : "NULL"} AS tenant_id,
              ${customer ? ident(customer) + "::text" : "NULL"} AS account_cust_num,
              ${name ? ident(name) + "::text" : "NULL"} AS name,
              ${nextAction ? ident(nextAction) + "::text" : "NULL"} AS next_action,
              ${ident(nextActionDue)} AS next_action_due
       FROM public.crm_opportunities
       WHERE ${parts.join(" AND ")}
       ORDER BY ${ident(nextActionDue)} ASC
       LIMIT $${params.length}`,
      params
    );
    const out: CrmTodayItem[] = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const opportunityId = text(row.id);
      if (!opportunityId) continue;
      const accountCustNum = text(row.account_cust_num);
      const due = isoStamp(row.next_action_due) || followUpDateKey(row.next_action_due);
      const body = text(row.next_action) || text(row.name) || "Next action";
      out.push(
        withLiveFollowUpAliases({
          kind: "next_action",
          label: "Next action",
          id: "opp-next:" + opportunityId,
          tenantId: text(row.tenant_id),
          accountCustNum: accountCustNum,
          opportunityId: opportunityId,
          type: "next_action",
          body: body,
          nextAction: text(row.next_action),
          next_action: text(row.next_action),
          followUpAt: due,
          createdBy: "",
          createdAt: due,
          href: crmOpportunityHref(opportunityId),
        })
      );
    }
    return out;
  });
}

export async function listCrmTodayFollowUps(opts: {
  tenantId: string;
  asOf?: string | null;
  limit?: number;
}): Promise<{ asOf: string; followUps: CrmTodayItem[] }> {
  const asOf = text(opts.asOf) || crmLocalIsoDate();
  const limit = Number.isFinite(opts.limit) && (opts.limit as number) > 0 ? Math.min(Math.floor(opts.limit as number), 200) : 100;
  const activities = await listCrmFollowUps({
    tenantId: opts.tenantId,
    dueOnOrBefore: asOf,
    dueOnly: true,
    limit: limit,
  });
  let nextActions: CrmTodayItem[] = [];
  try {
    nextActions = await listDueOpportunityNextActions({ tenantId: opts.tenantId, asOf: asOf, limit: limit });
  } catch {
    nextActions = [];
  }
  const items: CrmTodayItem[] = [];
  for (let i = 0; i < activities.length; i++) {
    const row = activities[i];
    items.push({
      ...row,
      kind: row.type,
      label: crmActivityTypeLabel(row.type),
    });
  }
  for (let i = 0; i < nextActions.length; i++) items.push(nextActions[i]);
  items.sort(function (a, b) {
    const left = followUpDateKey(a.followUpAt);
    const right = followUpDateKey(b.followUpAt);
    if (left < right) return -1;
    if (left > right) return 1;
    return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0;
  });
  return { asOf: asOf, followUps: items.slice(0, limit) };
}
