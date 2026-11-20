/**
 * Lightweight CRM activity against existing public.crm_activities on CRM_DATABASE_URL.
 * Schema: tenant, customer/contact/opportunity FKs, type/subject/body/created_by, timestamps.
 * Do not CREATE. Do not rebuild Hermes. Do not own /crm/opportunities pages.
 */

import { crmScopeAllowsCustomer, crmScopeSeesAll, type CrmBookScope } from "../auth/crmRoles";
import { clientError } from "../http/clientError";
import { getCrmAccountByIdOrCustNum, listCrmAccounts } from "./accounts";
import type { CrmAccount } from "./accountsModel";
import { loadCrmContact } from "./contacts";
import { crmTenantMatchers, nteTenantMatchers } from "./accountsModel";
import {
  CRM_ACTIVITY_TABLE,
  compareCrmActivityNotes,
  crmActivitySubjectFromBody,
  laterStamp,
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
import { isCrmAccountLookupId } from "./followUpComplete";
import { requireCrmTable, wrapCrmDb } from "./schemaErrors";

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
  accountCustNum: string | null;
  customer: string | null;
  contact: string | null;
  opportunity: string | null;
  type: string;
  subject: string | null;
  body: string;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string | null;
};

const ID_CANDIDATES = ["id"];
const TENANT_CANDIDATES = ["tenant_id", "tenant"];
const ACCOUNT_CANDIDATES = ["account_cust_num"];
const CUSTOMER_CANDIDATES = ["customer_id", "nte_customer_id", "account_id"];
const CONTACT_CANDIDATES = ["contact_id", "nte_contact_id"];
const OPPORTUNITY_CANDIDATES = ["opportunity_id", "opp_id"];
const TYPE_CANDIDATES = ["type", "activity_type", "note_type"];
const SUBJECT_CANDIDATES = ["subject", "title"];
const BODY_CANDIDATES = ["body", "note", "notes", "text", "description"];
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
    accountCustNum: pickColumn(available, ACCOUNT_CANDIDATES),
    customer: pickColumn(available, CUSTOMER_CANDIDATES),
    contact: pickColumn(available, CONTACT_CANDIDATES),
    opportunity: pickColumn(available, OPPORTUNITY_CANDIDATES),
    type: requireColumn(available, TYPE_CANDIDATES, "type"),
    subject: pickColumn(available, SUBJECT_CANDIDATES),
    body: requireColumn(available, BODY_CANDIDATES, "body"),
    createdBy: pickColumn(available, CREATED_BY_CANDIDATES),
    createdAt: requireColumn(available, CREATED_AT_CANDIDATES, "created_at"),
    updatedAt: pickColumn(available, UPDATED_AT_CANDIDATES),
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
  const parts = [
    ident(cols.id) + "::text AS id",
    ident(cols.tenant) + "::text AS tenant_id",
    ident(cols.type) + "::text AS type",
    ident(cols.body) + "::text AS body",
    ident(cols.createdAt) + " AS created_at",
  ];
  parts.push((cols.subject ? ident(cols.subject) + "::text" : "NULL") + " AS subject");
  parts.push((cols.accountCustNum ? ident(cols.accountCustNum) + "::text" : "NULL") + " AS account_cust_num");
  parts.push((cols.customer ? ident(cols.customer) + "::text" : "NULL") + " AS customer_id");
  parts.push((cols.contact ? ident(cols.contact) + "::text" : "NULL") + " AS contact_id");
  parts.push((cols.opportunity ? ident(cols.opportunity) + "::text" : "NULL") + " AS opportunity_id");
  parts.push((cols.createdBy ? ident(cols.createdBy) + "::text" : "NULL") + " AS created_by");
  parts.push((cols.updatedAt ? ident(cols.updatedAt) : "NULL") + " AS updated_at");
  return parts.join(",\n        ");
}

export type ListCrmActivityOpts = {
  tenantId: string;
  companyTag?: string | null;
  scope?: CrmBookScope | null;
  entityType?: string | null;
  entityId?: string | null;
  nteCustomerId?: string | null;
  limit?: number;
  accountKeys?: string[];
  bookKeys?: string[];
};

function uniqueAccountKeys(values: unknown[]): string[] {
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < values.length; i++) {
    const key = String(values[i] == null ? "" : values[i]).trim();
    if (!key || seen[key]) continue;
    seen[key] = true;
    out.push(key);
  }
  return out;
}

type ResolvedActivityAccount = { nteCustomerId: string; accountCustNum: string };

function activityListAccountLookupKeys(opts: ListCrmActivityOpts): string[] {
  const entityType = parseCrmActivityEntityType(opts.entityType);
  const entityId = String(opts.entityId || "").trim();
  const nteCustomerId = String(opts.nteCustomerId || "").trim();
  const keys: unknown[] = [];
  if (nteCustomerId) keys.push(nteCustomerId);
  if (entityType === "account" && entityId) keys.push(entityId);
  return uniqueAccountKeys(keys);
}

function sameResolvedAccount(a: ResolvedActivityAccount, b: ResolvedActivityAccount): boolean {
  const aKeys = uniqueAccountKeys([a.nteCustomerId, a.accountCustNum]);
  const bKeys = uniqueAccountKeys([b.nteCustomerId, b.accountCustNum]);
  for (let i = 0; i < aKeys.length; i++) {
    if (bKeys.indexOf(aKeys[i]) >= 0) return true;
  }
  return false;
}

function resolvedAccountKeys(accounts: ResolvedActivityAccount[]): string[] {
  const raw: unknown[] = [];
  for (let i = 0; i < accounts.length; i++) {
    raw.push(accounts[i].nteCustomerId, accounts[i].accountCustNum);
  }
  return uniqueAccountKeys(raw);
}

async function loadBookActivityKeys(opts: ListCrmActivityOpts, scope: CrmBookScope): Promise<string[]> {
  const nums = scope.customerNums || [];
  const keys = uniqueAccountKeys(nums);
  if (crmScopeSeesAll(scope) || typeof listCrmAccounts !== "function") return keys;
  try {
    const accounts = await listCrmAccounts({
      tenantId: opts.tenantId,
      companyTag: opts.companyTag,
      scope: scope,
      // SF-4 uuid expansion is capped at 500 in-book accounts; notes keyed
      // only by a uuid past that cap stay hidden on unscoped lists (fail closed).
      limit: 500,
      lite: true,
    });
    if (!Array.isArray(accounts)) return keys;
    const extra: unknown[] = keys.slice();
    for (let i = 0; i < accounts.length; i++) {
      extra.push(accounts[i].nteCustomerId, accounts[i].accountNumber, accounts[i].informCustomerId);
    }
    return uniqueAccountKeys(extra);
  } catch {
    return keys;
  }
}

async function prepareCrmActivityList(opts: ListCrmActivityOpts): Promise<ListCrmActivityOpts> {
  const scope = requireCrmActivityScope(opts.scope);
  const entityId = String(opts.entityId || "").trim();
  const rawEntityType = opts.entityType;
  if (entityId && rawEntityType != null && String(rawEntityType).length > 0) {
    if (!parseCrmActivityEntityType(rawEntityType)) {
      throw clientError(400, "entityType must be account, contact, or opportunity");
    }
  }
  const lookupKeys = activityListAccountLookupKeys(opts);
  if (!lookupKeys.length) {
    const bookKeys = crmScopeSeesAll(scope) ? [] : await loadBookActivityKeys(opts, scope);
    return { ...opts, scope: scope, accountKeys: [], bookKeys: bookKeys };
  }
  const accounts: ResolvedActivityAccount[] = [];
  for (let i = 0; i < lookupKeys.length; i++) {
    accounts.push(
      await requireActivityAccount({
        tenantId: opts.tenantId,
        companyTag: opts.companyTag,
        accountKey: lookupKeys[i],
        scope: scope,
      })
    );
  }
  for (let i = 1; i < accounts.length; i++) {
    if (!sameResolvedAccount(accounts[0], accounts[i])) {
      // Same 404 body as missing / out-of-book. A theoretical timing
      // difference remains (extra lookups) and is left as-is.
      throw clientError(404, "Account not found");
    }
  }
  return {
    ...opts,
    scope: scope,
    accountKeys: resolvedAccountKeys(accounts),
    bookKeys: [],
  };
}

function accountMatchSql(cols: ActivityColumns, keys: string[], params: unknown[]): string {
  if (!keys.length) return "FALSE";
  const fields: string[] = [];
  if (cols.accountCustNum) fields.push(ident(cols.accountCustNum) + "::text");
  if (cols.customer && cols.customer !== cols.accountCustNum) fields.push(ident(cols.customer) + "::text");
  if (!fields.length) return "FALSE";
  params.push(keys);
  const anyList = "ANY($" + params.length + "::text[])";
  const parts: string[] = [];
  for (let i = 0; i < fields.length; i++) {
    parts.push(fields[i] + " = " + anyList);
  }
  return "(" + parts.join(" OR ") + ")";
}

function bookMatchSql(cols: ActivityColumns, scope: CrmBookScope, params: unknown[], bookKeys?: string[]): string {
  if (crmScopeSeesAll(scope)) return "";
  const keys = bookKeys && bookKeys.length ? bookKeys : scope.customerNums || [];
  return accountMatchSql(cols, keys, params);
}

function noteMatchesAccountKeys(note: CrmActivityNote, keys: string[]): boolean {
  if (!keys.length) return false;
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < keys.length; i++) {
    const key = String(keys[i] || "").trim();
    if (key) seen[key] = true;
  }
  if (note.nteCustomerId && seen[note.nteCustomerId]) return true;
  if (note.entityType === "account" && note.entityId && seen[note.entityId]) return true;
  return false;
}

function activityNoteInCallerBook(note: CrmActivityNote, scope: CrmBookScope, accountKeys?: string[]): boolean {
  if (crmScopeSeesAll(scope)) return true;
  if (crmScopeAllowsCustomer(scope, note.nteCustomerId)) return true;
  if (note.entityType === "account" && crmScopeAllowsCustomer(scope, note.entityId)) return true;
  return noteMatchesAccountKeys(note, accountKeys || []);
}

function listWhere(cols: ActivityColumns, opts: ListCrmActivityOpts, params: unknown[]): string {
  const parts = [tenantInSql(cols, crmTenantMatchers(opts.tenantId), params)];
  const entityType = parseCrmActivityEntityType(opts.entityType);
  const entityId = String(opts.entityId || "").trim();
  const accountKeys = Array.isArray(opts.accountKeys) ? opts.accountKeys : [];
  if (entityType && entityId) {
    if (entityType === "contact" && cols.contact) {
      params.push(entityId);
      parts.push(ident(cols.contact) + "::text = $" + params.length);
    } else if (entityType === "opportunity" && cols.opportunity) {
      params.push(entityId);
      parts.push(ident(cols.opportunity) + "::text = $" + params.length);
    } else if (entityType === "account") {
      parts.push(accountMatchSql(cols, accountKeys, params));
    } else {
      parts.push("FALSE");
    }
  } else if (entityType === "contact" && cols.contact) {
    parts.push(ident(cols.contact) + " IS NOT NULL");
  } else if (entityType === "account" && cols.customer) {
    parts.push(ident(cols.customer) + " IS NOT NULL");
  } else if (entityType === "opportunity" && cols.opportunity) {
    parts.push(ident(cols.opportunity) + " IS NOT NULL");
  }
  if (accountKeys.length && !(entityType === "account" && entityId)) {
    parts.push(accountMatchSql(cols, accountKeys, params));
  }
  if (!accountKeys.length && opts.scope) {
    const bookSql = bookMatchSql(cols, opts.scope, params, opts.bookKeys);
    if (bookSql) parts.push(bookSql);
  }
  return parts.join(" AND ");
}

export async function listCrmActivity(opts: ListCrmActivityOpts): Promise<CrmActivityNote[]> {
  const prepared = await prepareCrmActivityList(opts);
  return wrapDb(async function () {
    const sql = getCrmSql();
    const cols = await loadActivityColumns(sql);
    const params: unknown[] = [];
    const where = listWhere(cols, prepared, params);
    const limit = Number.isFinite(opts.limit) && (opts.limit as number) > 0 ? Math.min(Math.floor(opts.limit as number), 200) : 100;
    params.push(limit);
    const rows = await queryRows(
      sql,
      `SELECT ${selectList(cols)}
       FROM ${CRM_ACTIVITY_TABLE}
       WHERE ${where}
       ORDER BY ${ident(cols.createdAt)} DESC, ${ident(cols.id)} DESC
       LIMIT $${params.length}`,
      params
    );
    const notes: CrmActivityNote[] = [];
    const scope = prepared.scope as CrmBookScope;
    const accountKeys = Array.isArray(prepared.accountKeys) ? prepared.accountKeys : [];
    const extraKeys = accountKeys.length
      ? accountKeys
      : Array.isArray(prepared.bookKeys)
        ? prepared.bookKeys
        : [];
    for (let i = 0; i < rows.length; i++) {
      const note = mapCrmActivityRow(rows[i]);
      if (note && activityNoteInCallerBook(note, scope, extraKeys)) notes.push(note);
    }
    notes.sort(compareCrmActivityNotes);
    return notes;
  });
}

export async function crmActivityLastTouch(opts: ListCrmActivityOpts): Promise<string> {
  const prepared = await prepareCrmActivityList(opts);
  return wrapDb(async function () {
    const sql = getCrmSql();
    const cols = await loadActivityColumns(sql);
    const params: unknown[] = [];
    const where = listWhere(cols, prepared, params);
    const rows = await queryRows(
      sql,
      `SELECT ${selectList(cols)}
       FROM ${CRM_ACTIVITY_TABLE}
       WHERE ${where}`,
      params
    );
    const scope = prepared.scope as CrmBookScope;
    const accountKeys = Array.isArray(prepared.accountKeys) ? prepared.accountKeys : [];
    const extraKeys = accountKeys.length
      ? accountKeys
      : Array.isArray(prepared.bookKeys)
        ? prepared.bookKeys
        : [];
    let max = "";
    for (let i = 0; i < rows.length; i++) {
      const note = mapCrmActivityRow(rows[i]);
      if (!note || !activityNoteInCallerBook(note, scope, extraKeys)) continue;
      const stamp = laterStamp(note.createdAt, note.updatedAt);
      if (stamp && stamp > max) max = stamp;
    }
    return max;
  });
}

function accountCustNumFromRow(account: CrmAccount, fallback: string): string {
  return account.informCustomerId || account.accountNumber || fallback;
}

function requireCrmActivityScope(scope: CrmBookScope | null | undefined): CrmBookScope {
  if (!scope) throw clientError(400, "scope is required");
  return scope;
}

function contactTenantKey(fields: Record<string, string> | null | undefined): string {
  if (!fields) return "";
  const keys = Object.keys(fields);
  let tag = "";
  for (let i = 0; i < keys.length; i++) {
    const norm = keys[i].toLowerCase().replace(/[^a-z0-9]/g, "");
    const value = String(fields[keys[i]] || "").trim();
    if (!value) continue;
    if (norm === "tenantid" || norm === "tenant") return value;
    if (norm === "companytag" && !tag) tag = value;
  }
  return tag;
}

function contactTenantInCallerScope(
  contact: { fields?: Record<string, string> | null },
  tenantId: string,
  companyTag?: string | null
): boolean {
  const matchers = nteTenantMatchers(tenantId, companyTag);
  if (!matchers.length) return false;
  const value = contactTenantKey(contact.fields).toLowerCase();
  // A contact row with neither tenant_id nor company_tag fails closed on purpose.
  if (!value) return false;
  for (let i = 0; i < matchers.length; i++) {
    if (String(matchers[i]).trim().toLowerCase() === value) return true;
  }
  return false;
}

async function requireActivityAccount(opts: {
  tenantId: string;
  companyTag?: string | null;
  accountKey: string;
  scope: CrmBookScope;
}): Promise<{ nteCustomerId: string; accountCustNum: string }> {
  const account = await getCrmAccountByIdOrCustNum({
    tenantId: opts.tenantId,
    companyTag: opts.companyTag,
    accountKey: opts.accountKey,
    scope: opts.scope,
  });
  // Missing and out-of-book share this 404 body. A theoretical timing
  // difference remains (lookup vs no row) and is left as-is.
  if (!account) throw clientError(404, "Account not found");
  const nteCustomerId = account.nteCustomerId || opts.accountKey;
  return {
    nteCustomerId: nteCustomerId,
    accountCustNum: accountCustNumFromRow(account, isCrmAccountLookupId(opts.accountKey) ? nteCustomerId : opts.accountKey),
  };
}

function pushUuidColumn(names: string[], values: unknown[], column: string | null, value: string | null): void {
  if (!column) return;
  names.push(ident(column));
  values.push(value && isCrmAccountLookupId(value) ? value : null);
}

export async function createCrmActivity(input: {
  tenantId: string;
  companyTag?: string | null;
  scope: CrmBookScope;
  createdBy?: string | null;
  entityType: unknown;
  entityId: unknown;
  entityName?: unknown;
  nteCustomerId?: unknown;
  opportunityId?: unknown;
  noteType?: unknown;
  subject?: unknown;
  body: unknown;
}): Promise<CrmActivityNote> {
  const entityType = requireCrmActivityWriteEntityType(input.entityType);
  const entityId = requireCrmActivityEntityId(input.entityId);
  const body = requireCrmActivityBody(input.body);
  const scope = requireCrmActivityScope(input.scope);
  const noteType: CrmActivityNoteType = parseCrmActivityNoteType(input.noteType);
  const subject =
    String(input.subject == null ? "" : input.subject).trim() ||
    crmActivitySubjectFromBody(body, noteType);
  const createdBy = String(input.createdBy == null ? "" : input.createdBy).trim() || null;
  let accountCustNum =
    String(input.nteCustomerId == null ? "" : input.nteCustomerId).trim() ||
    (entityType === "account" ? entityId : "");
  let customerLookupId = "";
  let contactId = "";
  if (entityType === "contact") {
    const loaded = await loadCrmContact(entityId, {
      tenantId: input.tenantId,
      companyTag: input.companyTag,
    });
    if (!loaded) throw clientError(404, "Contact not found");
    if (!contactTenantInCallerScope(loaded.contact, input.tenantId, input.companyTag)) {
      throw clientError(404, "Contact not found");
    }
    contactId = loaded.contact.id || entityId;
    const parentKeys: string[] = [];
    if (accountCustNum) parentKeys.push(accountCustNum);
    const contactParent = loaded.contact.nteCustomerId || loaded.contact.informCustomerId || "";
    if (contactParent && parentKeys.indexOf(contactParent) < 0) parentKeys.push(contactParent);
    if (!parentKeys.length) throw clientError(404, "Account not found");
    const accounts: Array<{ nteCustomerId: string; accountCustNum: string }> = [];
    for (let i = 0; i < parentKeys.length; i++) {
      accounts.push(
        await requireActivityAccount({
          tenantId: input.tenantId,
          companyTag: input.companyTag,
          accountKey: parentKeys[i],
          scope: scope,
        })
      );
    }
    const account = accounts[0];
    for (let i = 1; i < accounts.length; i++) {
      if (accounts[i].nteCustomerId !== account.nteCustomerId) {
        throw clientError(400, "Account does not match contact");
      }
    }
    customerLookupId = isCrmAccountLookupId(account.nteCustomerId) ? account.nteCustomerId : "";
    accountCustNum = account.accountCustNum || accountCustNum;
  } else {
    const account = await requireActivityAccount({
      tenantId: input.tenantId,
      companyTag: input.companyTag,
      accountKey: entityId,
      scope: scope,
    });
    customerLookupId = isCrmAccountLookupId(account.nteCustomerId) ? account.nteCustomerId : "";
    accountCustNum = account.accountCustNum || accountCustNum;
  }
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
    if (cols.accountCustNum) {
      names.push(ident(cols.accountCustNum));
      values.push(accountCustNum || null);
    }
    if (cols.customer && cols.customer !== cols.accountCustNum) {
      pushUuidColumn(names, values, cols.customer, customerLookupId || null);
    }
    if (cols.contact) {
      names.push(ident(cols.contact));
      values.push(entityType === "contact" ? contactId : null);
    }
    if (cols.opportunity) {
      names.push(ident(cols.opportunity));
      values.push(null);
    }
    if (cols.createdBy) {
      names.push(ident(cols.createdBy));
      values.push(createdBy);
    }
    if (cols.updatedAt) {
      names.push(ident(cols.updatedAt));
      values.push(new Date().toISOString());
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

export function resetCrmActivityColumnsForTests(): void {
  cachedColumns = null;
}

export type { CrmActivityNoteType };
