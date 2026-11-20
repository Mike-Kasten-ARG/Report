/**
 * CRM #2 follow-up activities on public.crm_activities (CRM_DATABASE_URL).
 * Create/list on Account + Opp are tenant-scoped and reject missing/orphan parents.
 * Today filters follow_up_at in America/New_York: overdue / due today / upcoming.
 * Probe columns. Never CREATE/ALTER at request time. Never touch NTE_*.
 * Hard rule: no commission fields or copy. Not a CRM object.
 * Client UI must import activitiesMvpModel.ts — do not import this file from "use client".
 */

import { crmScopeAllowsCustomer, crmScopeSeesAll, type CrmBookScope } from "../auth/crmRoles";
import { clientError } from "../http/clientError";
import { getCrmAccountByIdOrCustNum } from "./accounts";
import { crmTenantMatchers, isCrmTenantUuid, resolveCrmTenantId, type CrmAccount } from "./accountsModel";
import {
  CRM_ACTIVITIES_TABLE,
  CRM_TODAY_TZ,
  classifyCrmTodayDue,
  compareCrmTodayItems,
  crmActivityTypeLabel,
  crmLocalIsoDate,
  crmMissingColumnError,
  DEFAULT_CRM_ACTIVITY_TYPE,
  followUpDateKey,
  isoStamp,
  mapCrmFollowUpRow,
  parseCrmTodayDueFilter,
  parseFollowUpAt,
  requireAccountCustNum,
  requireCrmActivityType,
  requireCrmFollowUpBody,
  requireOpportunityId,
  withLiveFollowUpAliases,
  applyLiveOpportunityStages,
  type CrmFollowUp,
  type CrmTodayDueFilter,
  type CrmTodayItem,
} from "./activitiesMvpModel";
import { dedupeTodayFollowUps, isCrmAccountLookupId } from "./followUpComplete";
import { loadCrmContact, loadCrmContacts } from "./contacts";
import { getCrmSql } from "./db";
import { getCrmOpportunity, listCrmOpportunityStages, listCrmOpportunityTodayLabels } from "./opportunities";
import { parseOpportunityStage } from "./opportunityModel";
import { crmOpportunityHref } from "./opportunityRoutes";
import { requireCrmTable, wrapCrmDb } from "./schemaErrors";
import {
  applyTodaySalespersonLabels,
  humanContactName,
  humanCrmLabel,
  humanCustomerName,
  humanPhoneLabel,
  isCrmOpaqueAccountId,
  stampTodayAccountCustNum,
} from "./todayPresentation";

export {
  CRM_ACTIVITIES_TABLE,
  CRM_ACTIVITY_TYPES,
  CRM_TODAY_API,
  CRM_TODAY_DUE_FILTERS,
  CRM_TODAY_HREF,
  CRM_TODAY_TZ,
  accountActivitiesApiHref,
  classifyCrmTodayDue,
  compareCrmTodayItems,
  crmActivityTypeLabel,
  crmFollowUpClientError,
  crmFollowUpHref,
  crmFollowUpHttpStatus,
  crmLocalIsoDate,
  crmMissingColumnError,
  crmNyDateKey,
  followUpDateKey,
  mapCrmFollowUpRow,
  opportunityActivitiesApiHref,
  parseCrmActivityType,
  parseCrmTodayDueFilter,
  parseFollowUpAt,
  requireAccountCustNum,
  requireCrmActivityType,
  requireCrmFollowUpBody,
  requireOpportunityId,
  todayEmptyCopy,
  withLiveFollowUpAliases,
  applyLiveOpportunityStages,
} from "./activitiesMvpModel";
export type { CrmActivityType, CrmFollowUp, CrmTodayDueFilter, CrmTodayItem } from "./activitiesMvpModel";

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
  source: string | null;
  externalId: string | null;
  provider: string | null;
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

function quoteIdent(name: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error("Invalid CRM column");
  }
  return '"' + name.replace(/"/g, '""') + '"';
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
    source: pickColumn(available, ["source"]),
    externalId: pickColumn(available, ["external_id"]),
    provider: pickColumn(available, ["provider"]),
    createdBy: pickColumn(available, CREATED_BY_CANDIDATES),
    createdAt: requireColumn(available, CREATED_AT_CANDIDATES, "created_at"),
  };
  return cachedColumns;
}

function tenantInSql(cols: ActivityColumns, matchers: string[], params: unknown[]): string {
  if (!matchers.length) throw new Error("Select a tenant");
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
    (cols.subject ? ident(cols.subject) + "::text" : "NULL") + " AS subject",
    (cols.source ? ident(cols.source) + "::text" : "NULL") + " AS source",
    (cols.externalId ? ident(cols.externalId) + "::text" : "NULL") + " AS external_id",
    (cols.provider ? ident(cols.provider) + "::text" : "NULL") + " AS provider",
  ].join(",\n        ");
}

function accountMatchSql(cols: ActivityColumns, accountCustNums: string[], params: unknown[]): string {
  const keys: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < accountCustNums.length; i++) {
    const key = text(accountCustNums[i]);
    if (!key || seen[key]) continue;
    seen[key] = true;
    keys.push(key);
  }
  if (!keys.length) {
    throw new Error("accountCustNum is required");
  }
  const parts: string[] = [];
  for (let i = 0; i < keys.length; i++) {
    if (cols.accountCustNum) {
      params.push(keys[i]);
      parts.push("TRIM(" + ident(cols.accountCustNum) + "::text) = $" + params.length);
    }
    if (cols.customer && cols.customer !== cols.accountCustNum) {
      params.push(keys[i]);
      parts.push("TRIM(" + ident(cols.customer) + "::text) = $" + params.length);
    }
  }
  if (!parts.length) {
    throw new Error(crmMissingColumnError("public.crm_activities", "account_cust_num", "ADD COLUMN account_cust_num text"));
  }
  return "(" + parts.join(" OR ") + ")";
}

export type ListCrmFollowUpsOpts = {
  tenantId: string;
  accountCustNum?: string | null;
  /** Inform cust_num text plus legacy nteCustomerId aliases. */
  accountCustNums?: string[] | null;
  opportunityId?: string | null;
  activityId?: string | null;
  dueOnOrBefore?: string | null;
  dueOnly?: boolean;
  due?: CrmTodayDueFilter | "all" | null;
  asOf?: string | null;
  limit?: number;
  scope: CrmBookScope;
  /** Expanded in-book keys for unscoped SQL. Null means see-all (no book SQL). */
  bookKeys?: string[] | null;
};

function followUpNyDateSql(cols: ActivityColumns): string {
  return "(" + ident(cols.followUpAt as string) + " AT TIME ZONE '" + CRM_TODAY_TZ + "')::date";
}

function dueFilterSql(
  dateExpr: string,
  due: CrmTodayDueFilter | "due_or_overdue" | null,
  asOf: string,
  params: unknown[]
): string {
  params.push(asOf);
  const placeholder = "$" + params.length + "::date";
  if (due === "overdue") return dateExpr + " < " + placeholder;
  if (due === "today") return dateExpr + " = " + placeholder;
  if (due === "upcoming") return dateExpr + " > " + placeholder;
  return dateExpr + " <= " + placeholder;
}

function followUpAccountKeys(opts: ListCrmFollowUpsOpts): string[] {
  const keys: string[] = [];
  const seen: Record<string, boolean> = {};
  function add(raw: unknown) {
    const value = text(raw);
    if (!value || seen[value]) return;
    seen[value] = true;
    keys.push(value);
  }
  if (Array.isArray(opts.accountCustNums)) {
    for (let i = 0; i < opts.accountCustNums.length; i++) add(opts.accountCustNums[i]);
  }
  add(opts.accountCustNum);
  return keys;
}

function requireCrmFollowUpScope(scope: CrmBookScope | null | undefined): CrmBookScope {
  if (!scope) throw clientError(400, "scope is required");
  return scope;
}

/** Non-master book SQL. Missing scope is FALSE (never crmScopeSeesAll(null) see-all). */
function followUpBookMatchSql(
  cols: ActivityColumns,
  scope: CrmBookScope | null | undefined,
  params: unknown[],
  bookKeys?: string[] | null
): string {
  if (!scope) return "FALSE";
  if (crmScopeSeesAll(scope) || bookKeys === null) return "";
  const nums = Array.isArray(bookKeys) ? bookKeys : scope.customerNums || [];
  if (!nums.length) return "FALSE";
  return accountMatchSql(cols, nums, params);
}

/**
 * Warehouse cust nums plus resolved inform/uuid aliases so legacy uuid-keyed
 * in-book rows survive the SQL book filter before LIMIT 200.
 */
async function loadFollowUpBookKeys(opts: { tenantId: string; scope: CrmBookScope | null | undefined }): Promise<string[] | null> {
  const scope = opts.scope;
  if (!scope) return [];
  if (crmScopeSeesAll(scope)) return null;
  const nums = scope.customerNums || [];
  if (!nums.length) return [];
  const keys: string[] = [];
  const seen: Record<string, boolean> = {};
  function add(raw: unknown) {
    const value = text(raw);
    if (!value || seen[value]) return;
    seen[value] = true;
    keys.push(value);
  }
  const lookups = nums.map(function (num) {
    add(num);
    return getCrmAccountByIdOrCustNum({
      tenantId: opts.tenantId,
      accountKey: num,
      scope: scope,
    })
      .then(function (account) {
        if (!account) return;
        add(account.informCustomerId);
        add(account.accountNumber);
        add(account.nteCustomerId);
      })
      .catch(function () {
        return undefined;
      });
  });
  await Promise.all(lookups);
  return keys;
}

function followUpInCallerBook(row: CrmFollowUp, scope: CrmBookScope | null | undefined, accountKeys?: string[]): boolean {
  if (!scope) return false;
  if (crmScopeSeesAll(scope)) return true;
  if (crmScopeAllowsCustomer(scope, row.accountCustNum)) return true;
  const key = text(row.accountCustNum);
  if (!key || !accountKeys || !accountKeys.length) return false;
  for (let i = 0; i < accountKeys.length; i++) {
    if (text(accountKeys[i]) === key) return true;
  }
  return false;
}

function listWhere(cols: ActivityColumns, opts: ListCrmFollowUpsOpts, params: unknown[]): string {
  const parts = [tenantInSql(cols, crmTenantMatchers(opts.tenantId), params)];
  const accountKeys = followUpAccountKeys(opts);
  const activityId = text(opts.activityId);
  if (activityId) {
    params.push(activityId);
    parts.push(ident(cols.id) + "::text = $" + params.length);
  }
  const opportunityId = text(opts.opportunityId);
  if (accountKeys.length) parts.push(accountMatchSql(cols, accountKeys, params));
  else {
    const bookSql = followUpBookMatchSql(cols, opts.scope, params, opts.bookKeys);
    if (bookSql) parts.push(bookSql);
  }
  if (opportunityId) {
    if (!cols.opportunity) parts.push("FALSE");
    else {
      params.push(opportunityId);
      parts.push(ident(cols.opportunity) + "::text = $" + params.length);
    }
  }
  const due = opts.due || (opts.dueOnOrBefore ? ("due_or_overdue" as const) : null);
  if (opts.dueOnly || due) {
    if (!cols.followUpAt) {
      throw new Error(crmMissingColumnError("public.crm_activities", "follow_up_at", "ADD COLUMN follow_up_at timestamptz"));
    }
    parts.push(ident(cols.followUpAt) + " IS NOT NULL");
    if (due && due !== "all") {
      const asOf = text(opts.asOf) || text(opts.dueOnOrBefore) || crmLocalIsoDate();
      parts.push(dueFilterSql(followUpNyDateSql(cols), due, asOf, params));
    }
  }
  return parts.join(" AND ");
}

/** True when the caller asked for an account filter, including whitespace-only keys. */
function requestedAccountFilter(opts: ListCrmFollowUpsOpts): boolean {
  if (opts.accountCustNum != null && String(opts.accountCustNum) !== "") return true;
  return Array.isArray(opts.accountCustNums) && opts.accountCustNums.length > 0;
}

function emptyAccountKeys(opts: ListCrmFollowUpsOpts): ListCrmFollowUpsOpts {
  return { ...opts, accountCustNum: "", accountCustNums: [] };
}

/**
 * Bind only identifiers from a resolved in-book account.
 * Fail closed: missing scope, unresolved / empty keys, or lookup throw never bind the raw input.
 */
async function withExpandedAccountKeys(opts: ListCrmFollowUpsOpts): Promise<ListCrmFollowUpsOpts> {
  if (!requestedAccountFilter(opts)) return opts;
  const keys = followUpAccountKeys(opts);
  if (!opts.scope || !keys.length) return emptyAccountKeys(opts);
  const bound: string[] = [];
  const seen: Record<string, boolean> = {};
  function addBound(raw: unknown) {
    const value = text(raw);
    if (!value || seen[value]) return;
    seen[value] = true;
    bound.push(value);
  }
  for (let i = 0; i < keys.length; i++) {
    try {
      const account = await getCrmAccountByIdOrCustNum({
        tenantId: opts.tenantId,
        accountKey: keys[i],
        scope: opts.scope,
      });
      if (!account) continue;
      addBound(account.informCustomerId);
      addBound(account.accountNumber);
      addBound(account.nteCustomerId);
      break;
    } catch {
      return emptyAccountKeys(opts);
    }
  }
  if (!bound.length) return emptyAccountKeys(opts);
  return { ...opts, accountCustNum: bound[0], accountCustNums: bound };
}

export async function getCrmFollowUp(opts: {
  tenantId: string;
  activityId: string;
  scope: CrmBookScope;
}): Promise<CrmFollowUp | null> {
  const activityId = text(opts.activityId);
  if (!activityId) return null;
  const rows = await listCrmFollowUps({
    tenantId: opts.tenantId,
    activityId: activityId,
    dueOnly: false,
    limit: 1,
    scope: opts.scope,
  });
  return rows[0] || null;
}

export async function listCrmFollowUps(opts: ListCrmFollowUpsOpts): Promise<CrmFollowUp[]> {
  const wantedAccount = requestedAccountFilter(opts);
  const expanded = await withExpandedAccountKeys(opts);
  if (wantedAccount && !followUpAccountKeys(expanded).length) return [];
  const bookKeys = wantedAccount ? undefined : await loadFollowUpBookKeys({ tenantId: opts.tenantId, scope: opts.scope });
  const queryOpts = { ...expanded, bookKeys: bookKeys };
  const expandedKeys = followUpAccountKeys(queryOpts);
  return wrapDb(async function () {
    const sql = getCrmSql();
    const cols = await loadActivityColumns(sql);
    const params: unknown[] = [];
    const where = listWhere(cols, queryOpts, params);
    const limit = Number.isFinite(opts.limit) && (opts.limit as number) > 0 ? Math.min(Math.floor(opts.limit as number), 200) : 100;
    params.push(limit);
    const order = cols.followUpAt
      ? followUpNyDateSql(cols) +
        " ASC NULLS LAST, " +
        ident(cols.followUpAt) +
        " ASC NULLS LAST, " +
        ident(cols.createdAt) +
        " ASC, " +
        ident(cols.id) +
        " ASC"
      : ident(cols.createdAt) + " ASC, " + ident(cols.id) + " ASC";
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
      if (row && followUpInCallerBook(row, queryOpts.scope, expandedKeys.length ? expandedKeys : queryOpts.bookKeys || undefined)) out.push(row);
    }
    return out;
  });
}

/** MAX(created_at) per opportunity from public.crm_activities — Open Opps stale clock. */
export async function lastActivityAtByOpportunityIds(opts: {
  tenantId: string;
  opportunityIds: string[];
  scope: CrmBookScope;
}): Promise<Record<string, string>> {
  const scope = requireCrmFollowUpScope(opts.scope);
  const ids: string[] = [];
  const seen: Record<string, boolean> = {};
  const raw = Array.isArray(opts.opportunityIds) ? opts.opportunityIds : [];
  for (let i = 0; i < raw.length; i++) {
    const id = text(raw[i]);
    if (!id || seen[id]) continue;
    seen[id] = true;
    ids.push(id);
  }
  if (!ids.length) return {};
  const bookKeys = await loadFollowUpBookKeys({ tenantId: opts.tenantId, scope: scope });
  return wrapDb(async function () {
    const sql = getCrmSql();
    const cols = await loadActivityColumns(sql);
    if (!cols.opportunity) return {};
    const params: unknown[] = [];
    const parts = [tenantInSql(cols, crmTenantMatchers(opts.tenantId), params)];
    parts.push(ident(cols.opportunity) + " IS NOT NULL");
    const placeholders: string[] = [];
    for (let i = 0; i < ids.length; i++) {
      params.push(ids[i]);
      placeholders.push("$" + params.length);
    }
    parts.push("TRIM(" + ident(cols.opportunity) + "::text) IN (" + placeholders.join(", ") + ")");
    // Non-master: only opportunities whose parent account (activity account_cust_num) is in-book.
    const bookSql = followUpBookMatchSql(cols, scope, params, bookKeys);
    if (bookSql) parts.push(bookSql);
    const rows = await queryRows(
      sql,
      `SELECT TRIM(${ident(cols.opportunity)}::text) AS opportunity_id,
              MAX(${ident(cols.createdAt)}) AS last_activity_at
       FROM ${CRM_ACTIVITIES_TABLE}
       WHERE ${parts.join(" AND ")}
       GROUP BY 1`,
      params
    );
    const out: Record<string, string> = {};
    for (let i = 0; i < rows.length; i++) {
      const opportunityId = text(rows[i].opportunity_id != null ? rows[i].opportunity_id : rows[i].opportunityId);
      const stamp = isoStamp(rows[i].last_activity_at != null ? rows[i].last_activity_at : rows[i].lastActivityAt);
      if (opportunityId && stamp) out[opportunityId] = stamp;
    }
    return out;
  });
}

function followUpAccountCustNum(account: CrmAccount, fallback: string): string {
  return account.informCustomerId || account.accountNumber || fallback;
}

/** crm_activities.tenant_id comes from the resolved account, never from gated session input. */
function followUpWriteTenantId(account: CrmAccount, sessionTenant: string): string {
  const session = text(sessionTenant);
  if (!isCrmTenantUuid(session)) throw new Error("Account not found");
  const raw = text(account.tenantId);
  if (!raw) throw new Error("Account not found");
  const resolved = isCrmTenantUuid(raw) ? raw : resolveCrmTenantId({ tenantId: raw, tenantCompanyTag: raw });
  if (!resolved || resolved !== session) throw new Error("Account not found");
  return resolved;
}

async function loadCrmFollowUpAccount(opts: {
  tenantId: string;
  accountCustNum: unknown;
  scope: CrmBookScope;
}): Promise<CrmAccount> {
  const accountCustNum = requireAccountCustNum(opts.accountCustNum);
  if (!opts.scope) throw clientError(400, "scope is required");
  const account = await getCrmAccountByIdOrCustNum({
    tenantId: opts.tenantId,
    accountKey: accountCustNum,
    scope: opts.scope,
  });
  if (!account) throw new Error("Account not found");
  return account;
}

export async function requireCrmFollowUpAccount(opts: {
  tenantId: string;
  accountCustNum: unknown;
  scope: CrmBookScope;
}): Promise<string> {
  const account = await loadCrmFollowUpAccount(opts);
  return account.nteCustomerId || requireAccountCustNum(opts.accountCustNum);
}

export async function loadCrmFollowUpOpportunity(opts: {
  tenantId: string;
  opportunityId: unknown;
  scope: CrmBookScope;
}): Promise<{ opportunityId: string; accountCustNum: string }> {
  const opportunityId = requireOpportunityId(opts.opportunityId);
  const existing = await getCrmOpportunity({ tenantId: opts.tenantId, opportunityId: opportunityId, scope: opts.scope });
  if (!existing || !existing.opportunity) throw new Error("Opportunity not found");
  return {
    opportunityId: existing.opportunity.id || opportunityId,
    accountCustNum: text(existing.opportunity.nteCustomerId),
  };
}

export async function requireCrmFollowUpOpportunity(opts: {
  tenantId: string;
  opportunityId: unknown;
  scope: CrmBookScope;
}): Promise<{ opportunityId: string; accountCustNum: string }> {
  const existing = await loadCrmFollowUpOpportunity(opts);
  if (!existing.accountCustNum) throw new Error("opportunity has no account");
  return existing;
}

export async function requireCrmFollowUpParents(opts: {
  tenantId: string;
  accountCustNum: unknown;
  opportunityId?: unknown;
  scope: CrmBookScope;
}): Promise<{ accountCustNum: string; opportunityId: string | null }> {
  const accountCustNum = await requireCrmFollowUpAccount(opts);
  const opportunityId = text(opts.opportunityId);
  if (!opportunityId) return { accountCustNum: accountCustNum, opportunityId: null };
  const opp = await requireCrmFollowUpOpportunity({
    tenantId: opts.tenantId,
    opportunityId: opportunityId,
    scope: opts.scope,
  });
  if (opp.accountCustNum !== accountCustNum) {
    throw new Error("opportunity does not belong to this account");
  }
  return { accountCustNum: accountCustNum, opportunityId: opp.opportunityId };
}

export async function createCrmFollowUp(input: {
  tenantId: string;
  createdBy?: string | null;
  accountCustNum: unknown;
  opportunityId?: unknown;
  type?: unknown;
  body: unknown;
  followUpAt?: unknown;
  scope: CrmBookScope;
}): Promise<CrmFollowUp> {
  const parents = await requireCrmFollowUpParents({
    tenantId: input.tenantId,
    accountCustNum: input.accountCustNum,
    opportunityId: input.opportunityId,
    scope: input.scope,
  });
  const account = await loadCrmFollowUpAccount({
    tenantId: input.tenantId,
    accountCustNum: parents.accountCustNum,
    scope: input.scope,
  });
  const accountCustNum = parents.accountCustNum;
  const writeCustNum = followUpAccountCustNum(account, accountCustNum);
  const writeUuid = isCrmAccountLookupId(account.nteCustomerId) ? account.nteCustomerId : null;
  const body = requireCrmFollowUpBody(input.body);
  const type = input.type == null || text(input.type) === "" ? DEFAULT_CRM_ACTIVITY_TYPE : requireCrmActivityType(input.type);
  const opportunityId = parents.opportunityId;
  const followUpAt = parseFollowUpAt(input.followUpAt);
  const createdBy = text(input.createdBy) || null;
  const id = newId();
  const writeTenant = followUpWriteTenantId(account, input.tenantId);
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
    const values: unknown[] = [id, writeTenant, type, body];
    if (cols.accountCustNum) {
      names.push(ident(cols.accountCustNum));
      values.push(writeCustNum);
    }
    if (cols.customer && cols.customer !== cols.accountCustNum) {
      names.push(ident(cols.customer));
      values.push(writeUuid);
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

type TodayOpportunityColumns = {
  id: string;
  tenant: string | null;
  customer: string | null;
  name: string | null;
  stage: string | null;
  nextAction: string | null;
  nextActionDue: string | null;
};

let cachedTodayOppCols: TodayOpportunityColumns | null = null;

async function loadTodayOpportunityColumns(sql: any): Promise<TodayOpportunityColumns | null> {
  if (cachedTodayOppCols) return cachedTodayOppCols;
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
  if (!available.size) return null;
  cachedTodayOppCols = {
    id: pickColumn(available, ["id", "opportunity_id"]) || "id",
    tenant: pickColumn(available, ["tenant_id", "tenant"]),
    customer: pickColumn(available, ["nte_customer_id", "customer_id", "account_cust_num"]),
    name: pickColumn(available, ["name", "title"]),
    stage: pickColumn(available, ["stage", "pipeline_stage", "opp_stage", "status"]),
    nextAction: pickColumn(available, ["next_action", "nextaction"]),
    nextActionDue: pickColumn(available, ["next_action_due", "nextactiondue"]),
  };
  return cachedTodayOppCols;
}

async function loadOpportunityStages(opts: {
  tenantId: string;
  opportunityIds: string[];
}): Promise<Record<string, string>> {
  return listCrmOpportunityStages(opts);
}

async function listDueOpportunityNextActions(opts: {
  tenantId: string;
  asOf: string;
  due?: CrmTodayDueFilter | "all" | null;
  limit: number;
}): Promise<CrmTodayItem[]> {
  return wrapCrmDb("public.crm_opportunities", "SELECT, INSERT, UPDATE", async function () {
    const sql = getCrmSql();
    const cols = await loadTodayOpportunityColumns(sql);
    if (!cols || !cols.nextActionDue) return [];
    const params: unknown[] = [];
    const due = opts.due == null ? "due_or_overdue" : opts.due;
    const parts = [quoteIdent(cols.nextActionDue) + " IS NOT NULL"];
    if (due !== "all") {
      parts.push(dueFilterSql(quoteIdent(cols.nextActionDue) + "::date", due, opts.asOf, params));
    }
    if (cols.tenant) {
      const matchers = crmTenantMatchers(opts.tenantId);
      const placeholders: string[] = [];
      for (let i = 0; i < matchers.length; i++) {
        params.push(matchers[i]);
        placeholders.push("$" + params.length);
      }
      if (placeholders.length) parts.push("TRIM(" + quoteIdent(cols.tenant) + "::text) IN (" + placeholders.join(", ") + ")");
    }
    params.push(opts.limit);
    const rows = await queryRows(
      sql,
      `SELECT ${quoteIdent(cols.id)}::text AS id,
              ${cols.tenant ? quoteIdent(cols.tenant) + "::text" : "NULL"} AS tenant_id,
              ${cols.customer ? quoteIdent(cols.customer) + "::text" : "NULL"} AS account_cust_num,
              ${cols.name ? quoteIdent(cols.name) + "::text" : "NULL"} AS name,
              ${cols.stage ? quoteIdent(cols.stage) + "::text" : "NULL"} AS stage,
              ${cols.stage ? quoteIdent(cols.stage) + "::text" : "NULL"} AS opp_stage,
              ${cols.nextAction ? quoteIdent(cols.nextAction) + "::text" : "NULL"} AS next_action,
              ${quoteIdent(cols.nextActionDue)} AS next_action_due
       FROM public.crm_opportunities
       WHERE ${parts.join(" AND ")}
       ORDER BY ${quoteIdent(cols.nextActionDue)} ASC, ${quoteIdent(cols.id)} ASC
       LIMIT $${params.length}`,
      params
    );
    const out: CrmTodayItem[] = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const opportunityId = text(row.id);
      if (!opportunityId) continue;
      const accountCustNum = text(row.account_cust_num);
      const due = followUpDateKey(row.next_action_due) || isoStamp(row.next_action_due);
      const opportunityName = humanCustomerName(row.name);
      const body = text(row.next_action) || opportunityName || "Next action";
      const rawStage = text(row.stage) || text(row.opp_stage);
      const stage = rawStage ? parseOpportunityStage(rawStage) : "";
      out.push(
        withLiveFollowUpAliases({
          kind: "next_action",
          label: "Next action",
          id: "opp-next:" + opportunityId,
          tenantId: text(row.tenant_id),
          accountCustNum: accountCustNum,
          opportunityId: opportunityId,
          opportunityName: opportunityName,
          opportunity_name: opportunityName,
          name: opportunityName,
          title: opportunityName || "Follow-up",
          type: "next_action",
          body: body,
          nextAction: text(row.next_action),
          next_action: text(row.next_action),
          stage: stage,
          followUpAt: due,
          createdBy: "",
          createdAt: due,
          href: crmOpportunityHref(opportunityId),
          due: classifyCrmTodayDue(due, opts.asOf),
        })
      );
    }
    return out;
  });
}

/** Warehouse cust nums known out of book. UUID/opaque keys stay for stamp (legacy). */
export function todayFollowUpKnownOutOfBook(
  scope: CrmBookScope,
  row: { accountCustNum?: string | null; accountId?: string | null; nteCustomerId?: string | null }
): boolean {
  if (crmScopeSeesAll(scope)) return false;
  const raw = [row.accountCustNum, row.accountId, row.nteCustomerId];
  let sawWarehouse = false;
  for (let i = 0; i < raw.length; i++) {
    const key = text(raw[i]);
    if (!key) continue;
    if (isCrmOpaqueAccountId(key)) continue;
    sawWarehouse = true;
    if (crmScopeAllowsCustomer(scope, key)) return false;
  }
  return sawWarehouse;
}

function pickAccountContact(contacts: Array<{ name?: string; phone?: string; isPrimaryEmail?: boolean | null }>): {
  contactName: string;
  phone: string;
} {
  let named = { contactName: "", phone: "" };
  let withPhone = { contactName: "", phone: "" };
  for (let i = 0; i < contacts.length; i++) {
    const contactName = humanContactName(contacts[i].name);
    const phone = humanPhoneLabel(contacts[i].phone);
    if (!contactName && !phone) continue;
    if (contacts[i].isPrimaryEmail && (contactName || phone)) {
      return { contactName: contactName, phone: phone };
    }
    if (phone && !withPhone.phone) withPhone = { contactName: contactName, phone: phone };
    if (contactName && !named.contactName) named = { contactName: contactName, phone: phone };
  }
  return withPhone.phone ? withPhone : named;
}

export async function stampTodaySalespersonLabels(opts: {
  tenantId: string;
  companyTag?: string | null;
  items: CrmTodayItem[];
  scope: CrmBookScope;
}): Promise<CrmTodayItem[]> {
  const scope = opts.scope;
  if (!scope) return opts.items;
  if (!opts.items.length) return opts.items;
  const opportunityIds: string[] = [];
  const accountIds: string[] = [];
  const contactIds: string[] = [];
  const seenOpp: Record<string, true> = {};
  const seenAcct: Record<string, true> = {};
  const seenContact: Record<string, true> = {};
  for (let i = 0; i < opts.items.length; i++) {
    const row = opts.items[i];
    const opportunityId = text(row.opportunityId);
    const accountId = text(row.accountCustNum || row.accountId || row.nteCustomerId);
    const contactId = text(row.contactId || row.contact_id);
    if (opportunityId && !seenOpp[opportunityId.toLowerCase()]) {
      seenOpp[opportunityId.toLowerCase()] = true;
      opportunityIds.push(opportunityId);
    }
    if (accountId && !seenAcct[accountId.toLowerCase()]) {
      seenAcct[accountId.toLowerCase()] = true;
      if (!todayFollowUpKnownOutOfBook(scope, { accountCustNum: accountId, accountId: accountId, nteCustomerId: accountId })) {
        accountIds.push(accountId);
      }
    }
    if (contactId && !seenContact[contactId.toLowerCase()]) {
      seenContact[contactId.toLowerCase()] = true;
      contactIds.push(contactId);
    }
  }

  let oppLabels: Awaited<ReturnType<typeof listCrmOpportunityTodayLabels>> = {};
  try {
    oppLabels = await listCrmOpportunityTodayLabels({
      tenantId: opts.tenantId,
      companyTag: opts.companyTag,
      opportunityIds: opportunityIds,
    });
  } catch {
    oppLabels = {};
  }

  for (let i = 0; i < opportunityIds.length; i++) {
    const label = oppLabels[opportunityIds[i]] || oppLabels[opportunityIds[i].toLowerCase()];
    const contactId = label && text(label.contactId);
    if (contactId && !seenContact[contactId.toLowerCase()]) {
      seenContact[contactId.toLowerCase()] = true;
      contactIds.push(contactId);
    }
    const accountId = label && text(label.nteCustomerId);
    if (accountId && !seenAcct[accountId.toLowerCase()]) {
      seenAcct[accountId.toLowerCase()] = true;
      if (!todayFollowUpKnownOutOfBook(scope, { accountCustNum: accountId, accountId: accountId, nteCustomerId: accountId })) {
        accountIds.push(accountId);
      }
    }
  }

  const accounts: Record<string, { name: string; phone: string; informCustomerId: string; accountNumber: string }> = {};
  const accountJobs = accountIds.slice(0, 24).map(function (accountId) {
    return getCrmAccountByIdOrCustNum({ tenantId: opts.tenantId, accountKey: accountId, scope: scope })
      .then(function (account) {
        if (!account) return;
        const name = humanCustomerName(account.name);
        const phone = humanPhoneLabel(account.phone);
        const packed = {
          name: name,
          phone: phone,
          informCustomerId: account.informCustomerId || "",
          accountNumber: account.accountNumber || "",
        };
        accounts[account.nteCustomerId] = packed;
        accounts[account.nteCustomerId.toLowerCase()] = packed;
        if (account.informCustomerId) {
          accounts[account.informCustomerId] = packed;
          accounts[account.informCustomerId.toLowerCase()] = packed;
        }
        if (account.accountNumber) {
          accounts[account.accountNumber] = packed;
          accounts[account.accountNumber.toLowerCase()] = packed;
        }
      })
      .catch(function () {
        return undefined;
      });
  });

  const contacts: Record<string, { contactName: string; phone: string }> = {};
  const contactJobs = contactIds.slice(0, 16).map(function (contactId) {
    return loadCrmContact(contactId, { tenantId: opts.tenantId, companyTag: opts.companyTag })
      .then(function (loaded) {
        if (!loaded || !loaded.contact) return;
        const packed = {
          contactName: humanContactName(loaded.contact.name),
          phone: humanPhoneLabel(loaded.contact.phone),
        };
        contacts[contactId] = packed;
        contacts[contactId.toLowerCase()] = packed;
        if (loaded.contact.id) {
          contacts[loaded.contact.id] = packed;
          contacts[loaded.contact.id.toLowerCase()] = packed;
        }
      })
      .catch(function () {
        return undefined;
      });
  });

  await Promise.all(accountJobs.concat(contactJobs));

  const accountContacts: Record<string, { contactName: string; phone: string }> = {};
  const needAccountContacts: string[] = [];
  const seenNeed: Record<string, true> = {};
  for (let i = 0; i < opts.items.length; i++) {
    const row = opts.items[i];
    const opportunityId = text(row.opportunityId);
    const opp = opportunityId ? oppLabels[opportunityId] || oppLabels[opportunityId.toLowerCase()] : null;
    const contactId = text(row.contactId || row.contact_id || (opp && opp.contactId));
    if (contactId && (contacts[contactId] || contacts[contactId.toLowerCase()])) continue;
    const accountId = text(row.accountCustNum || row.accountId || row.nteCustomerId || (opp && opp.nteCustomerId));
    if (!accountId || seenNeed[accountId.toLowerCase()]) continue;
    seenNeed[accountId.toLowerCase()] = true;
    needAccountContacts.push(accountId);
  }

  const contactListJobs = needAccountContacts.slice(0, 12).map(function (accountId) {
    return loadCrmContacts({
      partyType: "",
      contactType: "",
      name: "",
      email: "",
      q: "",
      nteCustomerId: accountId,
      page: 1,
      pageSize: 5,
      lite: true,
      tenantId: opts.tenantId,
      companyTag: opts.companyTag,
    })
      .then(function (page) {
        const picked = pickAccountContact(page.contacts || []);
        if (!picked.contactName && !picked.phone) return;
        accountContacts[accountId] = picked;
        accountContacts[accountId.toLowerCase()] = picked;
      })
      .catch(function () {
        return undefined;
      });
  });
  await Promise.all(contactListJobs);

  const out: CrmTodayItem[] = [];
  for (let i = 0; i < opts.items.length; i++) {
    const row = opts.items[i];
    const opportunityId = text(row.opportunityId);
    const opp = opportunityId ? oppLabels[opportunityId] || oppLabels[opportunityId.toLowerCase()] : null;
    const accountId = text(row.accountCustNum || row.accountId || row.nteCustomerId || (opp && opp.nteCustomerId));
    const account = accountId ? accounts[accountId] || accounts[accountId.toLowerCase()] : null;
    const contactId = text(row.contactId || row.contact_id || (opp && opp.contactId));
    const byContact = contactId ? contacts[contactId] || contacts[contactId.toLowerCase()] : null;
    const byAccount = accountId ? accountContacts[accountId] || accountContacts[accountId.toLowerCase()] : null;
    const stamped = applyTodaySalespersonLabels(row, {
      accountName: humanCustomerName(row.accountName) || (account && account.name) || (opp && opp.accountName),
      opportunityName: humanCustomerName(row.opportunityName) || (opp && opp.name),
      name: humanCustomerName(row.name) || (opp && opp.name),
      contactId: contactId,
      contactName: humanContactName(row.contactName) || (byContact && byContact.contactName) || (byAccount && byAccount.contactName),
      phone:
        humanPhoneLabel(row.phone) ||
        (byContact && byContact.phone) ||
        (byAccount && byAccount.phone) ||
        (account && account.phone),
      nextAction: humanCrmLabel(row.nextAction) || humanCrmLabel(row.next_action),
      body: row.body,
    });
    out.push({
      ...row,
      ...stamped,
      accountCustNum: stampTodayAccountCustNum({
        informCustomerId: account && account.informCustomerId,
        accountNumber: account && account.accountNumber,
        accountCustNum: row.accountCustNum,
        accountId: accountId,
        nteCustomerId: row.nteCustomerId,
      }),
      contactId: contactId || row.contactId,
      contact_id: contactId || row.contact_id,
    });
  }
  return out;
}

export async function listCrmTodayFollowUps(opts: {
  tenantId: string;
  companyTag?: string | null;
  asOf?: string | null;
  due?: unknown;
  limit?: number;
  scope: CrmBookScope;
}): Promise<{
  asOf: string;
  timezone: typeof CRM_TODAY_TZ;
  due: CrmTodayDueFilter | "all" | "due";
  followUps: CrmTodayItem[];
  overdue: CrmTodayItem[];
  dueToday: CrmTodayItem[];
  upcoming: CrmTodayItem[];
}> {
  if (!opts.scope) throw clientError(400, "scope is required");
  const asOf = text(opts.asOf) || crmLocalIsoDate();
  const due = parseCrmTodayDueFilter(opts.due);
  const limit = Number.isFinite(opts.limit) && (opts.limit as number) > 0 ? Math.min(Math.floor(opts.limit as number), 200) : 100;
  const activities = await listCrmFollowUps({
    tenantId: opts.tenantId,
    due: due === "all" ? "all" : due,
    asOf: asOf,
    dueOnly: true,
    dueOnOrBefore: due ? null : asOf,
    limit: limit,
    scope: opts.scope,
  });
  let nextActions: CrmTodayItem[] = [];
  try {
    nextActions = await listDueOpportunityNextActions({
      tenantId: opts.tenantId,
      asOf: asOf,
      due: due,
      limit: limit,
    });
  } catch {
    nextActions = [];
  }
  const items: CrmTodayItem[] = [];
  for (let i = 0; i < activities.length; i++) {
    const row = activities[i];
    items.push({
      ...row,
      activityId: row.id,
      kind: row.type,
      label: crmActivityTypeLabel(row.type),
      due: classifyCrmTodayDue(row.followUpAt, asOf),
    });
  }
  for (let i = 0; i < nextActions.length; i++) items.push(nextActions[i]);
  const opportunityIds: string[] = [];
  for (let i = 0; i < items.length; i++) {
    const opportunityId = text(items[i].opportunityId);
    if (opportunityId) opportunityIds.push(opportunityId);
  }
  let stages: Record<string, string> = {};
  try {
    stages = await loadOpportunityStages({ tenantId: opts.tenantId, opportunityIds: opportunityIds });
  } catch {
    stages = {};
  }
  const liveItems = applyLiveOpportunityStages(items, stages).filter(function (row) {
    return !todayFollowUpKnownOutOfBook(opts.scope, row);
  });
  let labeled = liveItems;
  try {
    labeled = await stampTodaySalespersonLabels({
      tenantId: opts.tenantId,
      companyTag: opts.companyTag,
      items: liveItems,
      scope: opts.scope,
    });
  } catch {
    labeled = liveItems;
  }
  labeled = labeled.filter(function (row) {
    if (crmScopeSeesAll(opts.scope)) return true;
    if (crmScopeAllowsCustomer(opts.scope, row.accountCustNum)) return true;
    return crmScopeAllowsCustomer(opts.scope, row.accountId) || crmScopeAllowsCustomer(opts.scope, row.nteCustomerId);
  });
  labeled = dedupeTodayFollowUps(labeled);
  labeled.sort(compareCrmTodayItems);
  const overdue: CrmTodayItem[] = [];
  const dueToday: CrmTodayItem[] = [];
  const upcoming: CrmTodayItem[] = [];
  for (let i = 0; i < labeled.length; i++) {
    if (labeled[i].due === "overdue") overdue.push(labeled[i]);
    else if (labeled[i].due === "upcoming") upcoming.push(labeled[i]);
    else dueToday.push(labeled[i]);
  }
  const followUps = due === "overdue" ? overdue : due === "today" ? dueToday : due === "upcoming" ? upcoming : labeled;
  return {
    asOf: asOf,
    timezone: CRM_TODAY_TZ,
    due: due || "due",
    followUps: followUps.slice(0, limit),
    overdue: overdue.slice(0, limit),
    dueToday: dueToday.slice(0, limit),
    upcoming: upcoming.slice(0, limit),
  };
}

export function resetCrmFollowUpColumnsForTests(): void {
  cachedColumns = null;
}
