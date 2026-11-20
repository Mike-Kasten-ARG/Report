/**
 * Email + calendar capture on public.crm_activities + public.crm_mailbox_connections.
 * Probe columns. Never CREATE/ALTER at request time. Never touch NTE_* schema.
 * Client UI must import captureModel.ts / captureClient.ts — not this file.
 */

import { crmScopeSeesAll, type CrmBookScope } from "../auth/crmRoles";
import { TenantAuthError } from "../auth/tenantAuthError";
import { PICK_ONE_TENANT, PICK_ONE_TENANT_STATUS } from "../tenantScopeConstants";
import { listCrmAccounts } from "./accounts";
import { crmTenantMatchers, isCrmTenantUuid, requireCrmTenantMatchers, requireNteTenantMatchers } from "./accountsModel";
import {
  CRM_CAPTURE_TABLE,
  CRM_MAILBOX_TABLE,
  publicMailboxLastError,
  captureItemKey,
  formatCapturedActivityBody,
  matchCaptureTargets,
  normalizeCaptureEmail,
  parseCrmCaptureProvider,
  parseCrmCaptureSource,
  requireCrmCaptureProvider,
  requireCrmCaptureSource,
  uniqueCaptureEmails,
  type CrmCaptureAccountHint,
  type CrmCaptureContactHint,
  type CrmCaptureItem,
  type CrmCaptureOpportunityHint,
  type CrmCaptureProvider,
  type CrmMailboxStatus,
} from "./captureModel";
import { openSecret, refreshCaptureToken, sealSecret, type CaptureTokenSet } from "./captureOAuth";
import { getCrmSql } from "./db";
import { listCrmOpportunities } from "./opportunities";
import { requireCrmTable, wrapCrmDb } from "./schemaErrors";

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
  source: string | null;
  externalId: string | null;
  provider: string | null;
  threadId: string | null;
  occurredAt: string | null;
  createdBy: string | null;
  createdAt: string;
};

type ConnectionRow = {
  id: string;
  tenantId: string;
  userId: string;
  provider: CrmCaptureProvider;
  mailboxEmail: string;
  scopes: string;
  accessToken: string;
  refreshToken: string;
  tokenExpiresAt: string;
  status: "connected" | "error" | "disconnected";
  lastSyncAt: string;
  lastError: string;
};

let cachedActivityColumns: ActivityColumns | null = null;

function ident(name: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error("Invalid CRM column");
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
  if (!col) throw new Error("public.crm_activities is missing " + label);
  return col;
}

async function queryRows(sql: any, query: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  const result = typeof sql.query === "function" ? await sql.query(query, params) : await sql(query, params);
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  if (result && Array.isArray(result.rows)) return result.rows as Record<string, unknown>[];
  return [];
}

function newId(): string {
  const cryptoObj = typeof globalThis !== "undefined" ? (globalThis as { crypto?: Crypto }).crypto : undefined;
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") return cryptoObj.randomUUID();
  return "00000000-0000-4000-8000-" + String(Date.now()).padStart(12, "0").slice(-12);
}

async function loadActivityColumns(sql: any): Promise<ActivityColumns> {
  if (cachedActivityColumns) return cachedActivityColumns;
  const rows = await queryRows(
    sql,
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'crm_activities'
     ORDER BY ordinal_position`
  );
  const available = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const name = text(rows[i].column_name).toLowerCase();
    if (name) available.add(name);
  }
  if (!available.size) {
    await requireCrmTable(sql, "crm_activities", "SELECT, INSERT, UPDATE");
    throw new Error("public.crm_activities was not found on CRM_DATABASE_URL");
  }
  cachedActivityColumns = {
    id: requireColumn(available, ["id"], "id"),
    tenant: requireColumn(available, ["tenant_id", "tenant"], "tenant"),
    accountCustNum: pickColumn(available, ["account_cust_num", "customer_id", "nte_customer_id", "account_id"]),
    customer: pickColumn(available, ["customer_id", "nte_customer_id", "account_id"]),
    contact: pickColumn(available, ["contact_id", "nte_contact_id"]),
    opportunity: pickColumn(available, ["opportunity_id", "opp_id"]),
    type: requireColumn(available, ["type", "activity_type", "note_type"], "type"),
    subject: pickColumn(available, ["subject", "title"]),
    body: requireColumn(available, ["body", "note", "notes", "text", "description"], "body"),
    source: pickColumn(available, ["source"]),
    externalId: pickColumn(available, ["external_id"]),
    provider: pickColumn(available, ["provider"]),
    threadId: pickColumn(available, ["thread_id", "conversation_id"]),
    occurredAt: pickColumn(available, ["occurred_at", "happened_at"]),
    createdBy: pickColumn(available, ["created_by", "createdby", "author"]),
    createdAt: requireColumn(available, ["created_at", "createdat", "inserted_at"], "created_at"),
  };
  return cachedActivityColumns;
}

function wrapActivities<T>(fn: () => Promise<T>): Promise<T> {
  return wrapCrmDb(CRM_CAPTURE_TABLE, "SELECT, INSERT, UPDATE", fn);
}

/**
 * Missing or empty book is deny/skip — never see-all.
 * Master / full-book manager scopes still pass (crmScopeSeesAll).
 */
export function captureBookIsEmpty(scope?: CrmBookScope | null): boolean {
  if (!scope) return true;
  if (crmScopeSeesAll(scope)) return false;
  const nums = scope.customerNums ? scope.customerNums : [];
  return !nums.length;
}

/**
 * UUID tenant only. "yb" / "bf" / empty / garbage deny — no company-tag fallback.
 * Live companyTag is passed through to nte_* matchers after the UUID check.
 */
export function requireCaptureTenantMatchers(tenantId: string, companyTag?: string | null): string[] {
  const id = text(tenantId);
  if (!isCrmTenantUuid(id)) {
    throw new TenantAuthError(PICK_ONE_TENANT_STATUS, PICK_ONE_TENANT);
  }
  requireCrmTenantMatchers(id);
  return requireNteTenantMatchers(id, companyTag);
}

export type CaptureSyncDenyReason = "empty-tenant" | "empty-book" | "non-live";

export type CaptureSyncScopeResult =
  | { ok: true; tenantId: string; companyTag: string; matchers: string[]; scope: CrmBookScope }
  | { ok: false; reason: CaptureSyncDenyReason };

/**
 * Cron / mailbox sync: resolve this rep's book for this tenant.
 * Empty tenant, non-live tenant/user, or empty book skips — never all rows,
 * never YB/BF fallback. Lookup failures throw so the cron can count an error
 * and continue the next mailbox.
 */
export async function resolveCaptureSyncScope(opts: {
  tenantId: string;
  userId: string;
}): Promise<CaptureSyncScopeResult> {
  const tenantId = text(opts.tenantId);
  const userId = text(opts.userId);
  if (!userId || !isCrmTenantUuid(tenantId)) {
    return { ok: false, reason: "empty-tenant" };
  }
  const { lookupActiveSessionTenant } = await import("../auth/activeSessionTenant");
  const live = await lookupActiveSessionTenant(tenantId);
  const companyTag = live && live.company_tag ? text(live.company_tag) : "";
  if (!live || !companyTag) {
    return { ok: false, reason: "non-live" };
  }
  const { lookupLiveSessionUser } = await import("../auth/liveSessionUser");
  const owner = await lookupLiveSessionUser(userId);
  if (!owner || !owner.active) {
    return { ok: false, reason: "non-live" };
  }
  let matchers: string[];
  try {
    matchers = requireCaptureTenantMatchers(tenantId, companyTag);
  } catch (e: unknown) {
    if (e instanceof TenantAuthError) return { ok: false, reason: "empty-tenant" };
    throw e;
  }
  const { resolveStoredCrmBookScope } = await import("../auth/crmRolesStore");
  const scope = await resolveStoredCrmBookScope({
    isMaster: false,
    forceDemo: false,
    userId: userId,
    tenantId: tenantId,
    companyTag: companyTag,
  });
  if (captureBookIsEmpty(scope)) {
    return { ok: false, reason: "empty-book" };
  }
  return { ok: true, tenantId: tenantId, companyTag: companyTag, matchers: matchers, scope: scope };
}

function wrapConnections<T>(fn: () => Promise<T>): Promise<T> {
  return wrapCrmDb(CRM_MAILBOX_TABLE, "SELECT, INSERT, UPDATE, DELETE", fn);
}

function mapConnection(row: Record<string, unknown> | null | undefined): ConnectionRow | null {
  if (!row) return null;
  const provider = parseCrmCaptureProvider(row.provider);
  if (!provider) return null;
  const statusRaw = text(row.status).toLowerCase();
  const status = statusRaw === "error" ? "error" : statusRaw === "disconnected" ? "disconnected" : "connected";
  return {
    id: text(row.id),
    tenantId: text(row.tenant_id != null ? row.tenant_id : row.tenantId),
    userId: text(row.user_id != null ? row.user_id : row.userId),
    provider: provider,
    mailboxEmail: text(row.mailbox_email != null ? row.mailbox_email : row.mailboxEmail),
    scopes: text(row.scopes),
    accessToken: openSecret(text(row.access_token != null ? row.access_token : row.accessToken)),
    refreshToken: openSecret(text(row.refresh_token != null ? row.refresh_token : row.refreshToken)),
    tokenExpiresAt: text(row.token_expires_at != null ? row.token_expires_at : row.tokenExpiresAt),
    status: status,
    lastSyncAt: text(row.last_sync_at != null ? row.last_sync_at : row.lastSyncAt),
    lastError: publicMailboxLastError(row.last_error != null ? row.last_error : row.lastError),
  };
}

function publicMailbox(row: ConnectionRow): CrmMailboxStatus {
  return {
    provider: row.provider,
    mailboxEmail: row.mailboxEmail,
    status: row.status,
    lastSyncAt: row.lastSyncAt,
    lastError: row.lastError,
  };
}

export async function listMailboxConnections(opts: {
  tenantId: string;
  userId: string;
}): Promise<CrmMailboxStatus[]> {
  return wrapConnections(async function () {
    const sql = getCrmSql();
    await requireCrmTable(sql, "crm_mailbox_connections", "SELECT, INSERT, UPDATE, DELETE");
    const rows = await queryRows(
      sql,
      `SELECT id, tenant_id, user_id, provider, mailbox_email, scopes, status, last_sync_at, last_error
       FROM ${CRM_MAILBOX_TABLE}
       WHERE TRIM(tenant_id::text) = $1 AND TRIM(user_id::text) = $2
       ORDER BY provider ASC`,
      [opts.tenantId, opts.userId]
    );
    const out: CrmMailboxStatus[] = [];
    for (let i = 0; i < rows.length; i++) {
      const mapped = mapConnection(rows[i]);
      if (mapped && mapped.status !== "disconnected") out.push(publicMailbox(mapped));
    }
    return out;
  });
}

export async function listConnectedMailboxesForSync(): Promise<ConnectionRow[]> {
  return wrapConnections(async function () {
    const sql = getCrmSql();
    await requireCrmTable(sql, "crm_mailbox_connections", "SELECT, INSERT, UPDATE, DELETE");
    const rows = await queryRows(
      sql,
      `SELECT id, tenant_id, user_id, provider, mailbox_email, scopes, access_token, refresh_token,
              token_expires_at, status, last_sync_at, last_error
       FROM ${CRM_MAILBOX_TABLE}
       WHERE status = 'connected'`
    );
    const out: ConnectionRow[] = [];
    for (let i = 0; i < rows.length; i++) {
      const mapped = mapConnection(rows[i]);
      if (mapped) out.push(mapped);
    }
    return out;
  });
}

export async function loadMailboxConnection(opts: {
  tenantId: string;
  userId: string;
  provider: CrmCaptureProvider;
}): Promise<ConnectionRow | null> {
  return wrapConnections(async function () {
    const sql = getCrmSql();
    await requireCrmTable(sql, "crm_mailbox_connections", "SELECT, INSERT, UPDATE, DELETE");
    const rows = await queryRows(
      sql,
      `SELECT id, tenant_id, user_id, provider, mailbox_email, scopes, access_token, refresh_token,
              token_expires_at, status, last_sync_at, last_error
       FROM ${CRM_MAILBOX_TABLE}
       WHERE TRIM(tenant_id::text) = $1 AND TRIM(user_id::text) = $2 AND provider = $3
       LIMIT 1`,
      [opts.tenantId, opts.userId, opts.provider]
    );
    return mapConnection(rows[0]);
  });
}

export async function saveMailboxConnection(opts: {
  tenantId: string;
  userId: string;
  provider: CrmCaptureProvider;
  tokens: CaptureTokenSet;
}): Promise<CrmMailboxStatus> {
  const existing = await loadMailboxConnection(opts).catch(function () {
    return null;
  });
  const id = (existing && existing.id) || newId();
  const now = new Date().toISOString();
  return wrapConnections(async function () {
    const sql = getCrmSql();
    await requireCrmTable(sql, "crm_mailbox_connections", "SELECT, INSERT, UPDATE, DELETE");
    const rows = await queryRows(
      sql,
      `INSERT INTO ${CRM_MAILBOX_TABLE} (
         id, tenant_id, user_id, provider, mailbox_email, scopes, access_token, refresh_token,
         token_expires_at, status, last_error, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'connected',NULL,$10,$10)
       ON CONFLICT (tenant_id, user_id, provider) DO UPDATE SET
         mailbox_email = EXCLUDED.mailbox_email,
         scopes = EXCLUDED.scopes,
         access_token = EXCLUDED.access_token,
         refresh_token = COALESCE(NULLIF(EXCLUDED.refresh_token, ''), ${CRM_MAILBOX_TABLE}.refresh_token),
         token_expires_at = EXCLUDED.token_expires_at,
         status = 'connected',
         last_error = NULL,
         updated_at = EXCLUDED.updated_at
       RETURNING id, tenant_id, user_id, provider, mailbox_email, scopes, status, last_sync_at, last_error`,
      [
        id,
        opts.tenantId,
        opts.userId,
        opts.provider,
        opts.tokens.mailboxEmail || (existing && existing.mailboxEmail) || "",
        opts.tokens.scopes,
        sealSecret(opts.tokens.accessToken),
        sealSecret(opts.tokens.refreshToken || (existing && existing.refreshToken) || ""),
        opts.tokens.expiresAt || null,
        now,
      ]
    );
    const mapped = mapConnection(rows[0]);
    if (!mapped) throw new Error("Failed to save mailbox connection");
    return publicMailbox(mapped);
  });
}

export async function markMailboxSync(opts: {
  tenantId: string;
  userId: string;
  provider: CrmCaptureProvider;
  error?: string | null;
}): Promise<void> {
  const now = new Date().toISOString();
  await wrapConnections(async function () {
    const sql = getCrmSql();
    await queryRows(
      sql,
      `UPDATE ${CRM_MAILBOX_TABLE}
       SET last_sync_at = $4,
           last_error = $5,
           status = $6,
           updated_at = $4
       WHERE TRIM(tenant_id::text) = $1 AND TRIM(user_id::text) = $2 AND provider = $3`,
      [opts.tenantId, opts.userId, opts.provider, now, opts.error || null, opts.error ? "error" : "connected"]
    );
  });
}

export async function disconnectMailbox(opts: {
  tenantId: string;
  userId: string;
  provider?: string | null;
}): Promise<number> {
  const provider = opts.provider ? requireCrmCaptureProvider(opts.provider) : null;
  return wrapConnections(async function () {
    const sql = getCrmSql();
    await requireCrmTable(sql, "crm_mailbox_connections", "SELECT, INSERT, UPDATE, DELETE");
    const params: unknown[] = [opts.tenantId, opts.userId];
    let where = "TRIM(tenant_id::text) = $1 AND TRIM(user_id::text) = $2";
    if (provider) {
      params.push(provider);
      where += " AND provider = $3";
    }
    const rows = await queryRows(
      sql,
      `UPDATE ${CRM_MAILBOX_TABLE}
       SET status = 'disconnected',
           access_token = NULL,
           refresh_token = NULL,
           last_error = NULL,
           updated_at = now()
       WHERE ${where}
       RETURNING id`,
      params
    );
    return rows.length;
  });
}

export async function liveAccessToken(row: ConnectionRow): Promise<string> {
  const expires = Date.parse(row.tokenExpiresAt);
  const fresh = !expires || expires - Date.now() > 60 * 1000;
  if (row.accessToken && fresh) return row.accessToken;
  const tokens = await refreshCaptureToken({ provider: row.provider, refreshToken: row.refreshToken });
  await saveMailboxConnection({
    tenantId: row.tenantId,
    userId: row.userId,
    provider: row.provider,
    tokens: {
      ...tokens,
      mailboxEmail: tokens.mailboxEmail || row.mailboxEmail,
      refreshToken: tokens.refreshToken || row.refreshToken,
    },
  });
  return tokens.accessToken;
}

function captureCustomerBookWhere(
  cols: { inform: string | null; account: string | null },
  scope: CrmBookScope | null | undefined,
  params: unknown[]
): string {
  if (crmScopeSeesAll(scope)) return "";
  const nums = scope && scope.customerNums ? scope.customerNums : [];
  if (!nums.length) return "FALSE";
  const fields: string[] = [];
  if (cols.inform) fields.push(cols.inform);
  if (cols.account && cols.account !== cols.inform) fields.push(cols.account);
  if (!fields.length) return "FALSE";
  params.push(nums.join("\u001f"));
  const inList =
    "(SELECT LOWER(TRIM(x)) FROM unnest(string_to_array($" +
    params.length +
    "::text, chr(31))) AS x WHERE NULLIF(TRIM(x), '') IS NOT NULL)";
  const parts: string[] = [];
  for (let i = 0; i < fields.length; i++) {
    parts.push("LOWER(TRIM(COALESCE(cust." + ident(fields[i]) + "::text, ''))) IN " + inList);
  }
  return "(" + parts.join(" OR ") + ")";
}

export async function lookupContactsByEmails(
  emails: string[],
  tenantId?: string | null,
  scope?: CrmBookScope | null,
  companyTag?: string | null
): Promise<CrmCaptureContactHint[]> {
  if (!emails.length) return [];
  const tenantTags = requireCaptureTenantMatchers(tenantId || "", companyTag);
  if (!crmScopeSeesAll(scope)) {
    const nums = scope && scope.customerNums ? scope.customerNums : [];
    if (!nums.length) return [];
  }
  return wrapCrmDb("public.nte_contacts", "SELECT, INSERT, UPDATE", async function () {
    const sql = getCrmSql();
    const colRows = await queryRows(
      sql,
      `SELECT table_name, column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name IN ('nte_contacts', 'nte_customer')`
    );
    const contactCols = new Set<string>();
    const customerCols = new Set<string>();
    for (let i = 0; i < colRows.length; i++) {
      const table = text(colRows[i].table_name).toLowerCase();
      const name = text(colRows[i].column_name).toLowerCase();
      if (!name) continue;
      if (table === "nte_contacts") contactCols.add(name);
      if (table === "nte_customer") customerCols.add(name);
    }
    const emailCol = pickColumn(contactCols, ["email", "email_address", "emailaddress", "mail"]);
    const customerCol = pickColumn(contactCols, ["nte_customer_id", "customer_id", "account_id", "cust_num"]);
    const idCol = pickColumn(contactCols, ["id", "contact_id", "nte_contact_id"]);
    const tenantCol = pickColumn(contactCols, ["tenant_id", "tenant"]);
    if (!emailCol) return [];
    if (!tenantCol) {
      console.warn("[crm-capture] contacts tenant column missing; contact email lookup fail-closed");
      return [];
    }
    const custIdCol = pickColumn(customerCols, ["id", "nte_customer_id", "customer_id"]);
    const custTenantCol = pickColumn(customerCols, ["tenant_id", "tenant"]);
    const custInformCol = pickColumn(customerCols, ["cust_num", "inform_customer_id"]);
    const custAcctCol = pickColumn(customerCols, ["account_number", "acct_num"]);
    if (customerCol && !custTenantCol) {
      console.warn("[crm-capture] customer tenant column missing; contact account join fail-closed");
    }
    const joinCustomer = !!(customerCol && custIdCol && custTenantCol);
    if (!crmScopeSeesAll(scope) && !joinCustomer) return [];
    const params: unknown[] = [];
    const placeholders: string[] = [];
    for (let i = 0; i < emails.length; i++) {
      params.push(emails[i]);
      placeholders.push("$" + params.length);
    }
    params.push(tenantTags);
    const tenantTagsPlaceholder = "$" + params.length;
    const bookSql = joinCustomer
      ? captureCustomerBookWhere({ inform: custInformCol, account: custAcctCol }, scope, params)
      : "";
    const customerIdSql = joinCustomer ? `cust.${ident(custIdCol)}::text` : "NULL";
    const contactKey = joinCustomer ? "TRIM(c." + ident(customerCol) + "::text)" : "";
    const idEq = joinCustomer ? "TRIM(cust." + ident(custIdCol) + "::text) = " + contactKey : "";
    const matchSql =
      joinCustomer && custInformCol
        ? "(" + idEq + " OR TRIM(cust." + ident(custInformCol) + "::text) = " + contactKey + ")"
        : idEq;
    const lateralCols: string[] = [];
    if (joinCustomer && custIdCol) lateralCols.push("cust." + ident(custIdCol));
    if (joinCustomer && custInformCol) lateralCols.push("cust." + ident(custInformCol));
    if (joinCustomer && custAcctCol && custAcctCol !== custInformCol) {
      lateralCols.push("cust." + ident(custAcctCol));
    }
    const joinSql = joinCustomer
      ? ` LEFT JOIN LATERAL (
            SELECT ${lateralCols.join(", ")}
            FROM public.nte_customer cust
            WHERE TRIM(cust.${ident(custTenantCol)}::text) = ANY(${tenantTagsPlaceholder}::text[])
              AND ${matchSql}
            ORDER BY CASE WHEN ${idEq} THEN 0 ELSE 1 END, cust.${ident(custIdCol)}
            LIMIT 1
          ) cust ON TRUE`
      : "";
    const bookClause = bookSql ? "\n         AND " + bookSql : "";
    const rows = await queryRows(
      sql,
      `SELECT ${idCol ? "c." + ident(idCol) + "::text" : "NULL"} AS id,
              LOWER(TRIM(c.${ident(emailCol)}::text)) AS email,
              ${customerIdSql} AS nte_customer_id
       FROM public.nte_contacts c${joinSql}
       WHERE LOWER(TRIM(c.${ident(emailCol)}::text)) IN (${placeholders.join(", ")})
         AND TRIM(c.${ident(tenantCol)}::text) = ANY(${tenantTagsPlaceholder}::text[])${bookClause}
       LIMIT 200`,
      params
    );
    const out: CrmCaptureContactHint[] = [];
    for (let i = 0; i < rows.length; i++) {
      const email = normalizeCaptureEmail(rows[i].email);
      if (!email) continue;
      out.push({
        id: text(rows[i].id),
        email: email,
        nteCustomerId: text(rows[i].nte_customer_id != null ? rows[i].nte_customer_id : rows[i].nteCustomerId),
      });
    }
    return out;
  });
}

export async function loadCaptureDirectory(opts: {
  tenantId: string;
  companyTag?: string | null;
  scope?: CrmBookScope | null;
}): Promise<{
  contacts: CrmCaptureContactHint[];
  accounts: CrmCaptureAccountHint[];
  opportunities: CrmCaptureOpportunityHint[];
}> {
  requireCaptureTenantMatchers(opts.tenantId, opts.companyTag);
  const scope = opts.scope;
  if (!scope || captureBookIsEmpty(scope)) {
    return { contacts: [], accounts: [], opportunities: [] };
  }
  const [accounts, opps] = await Promise.all([
    listCrmAccounts({
      tenantId: opts.tenantId,
      companyTag: opts.companyTag,
      limit: 400,
      scope: scope,
    }).catch(function () {
      return [];
    }),
    listCrmOpportunities({ tenantId: opts.tenantId, limit: 400, scope: scope }).catch(function () {
      return { opportunities: [] };
    }),
  ]);
  const accountHints: CrmCaptureAccountHint[] = [];
  for (let i = 0; i < accounts.length; i++) {
    accountHints.push({
      nteCustomerId: accounts[i].nteCustomerId,
      email: accounts[i].email || "",
      informCustomerId: accounts[i].informCustomerId || "",
      accountNumber: accounts[i].accountNumber || "",
      name: accounts[i].name || "",
    });
  }
  const oppHints: CrmCaptureOpportunityHint[] = [];
  const listed = opps.opportunities || [];
  for (let i = 0; i < listed.length; i++) {
    oppHints.push({
      id: listed[i].id,
      nteCustomerId: listed[i].nteCustomerId,
      name: listed[i].name,
      stage: listed[i].stage,
      updatedAt: String(listed[i].updatedAt || listed[i].createdAt || ""),
    });
  }
  return { contacts: [], accounts: accountHints, opportunities: oppHints };
}

export async function ingestCapturedItems(opts: {
  tenantId: string;
  companyTag?: string | null;
  createdBy?: string | null;
  items: CrmCaptureItem[];
  scope?: CrmBookScope | null;
}): Promise<{ inserted: number; linked: number; skipped: number }> {
  const items = Array.isArray(opts.items) ? opts.items : [];
  requireCaptureTenantMatchers(opts.tenantId || "", opts.companyTag);
  if (!items.length) return { inserted: 0, linked: 0, skipped: 0 };
  if (captureBookIsEmpty(opts.scope)) {
    return { inserted: 0, linked: 0, skipped: items.length };
  }
  const emails: string[] = [];
  for (let i = 0; i < items.length; i++) {
    const found = uniqueCaptureEmails(items[i].emails);
    for (let j = 0; j < found.length; j++) emails.push(found[j]);
  }
  const directory = await loadCaptureDirectory({
    tenantId: opts.tenantId,
    companyTag: opts.companyTag,
    scope: opts.scope,
  });
  const contacts = await lookupContactsByEmails(
    uniqueCaptureEmails(emails),
    opts.tenantId,
    opts.scope,
    opts.companyTag
  ).catch(function () {
    return [] as CrmCaptureContactHint[];
  });
  return wrapActivities(async function () {
    const sql = getCrmSql();
    const cols = await loadActivityColumns(sql);
    let inserted = 0;
    let linked = 0;
    let skipped = 0;
    const seen: Record<string, boolean> = {};
    for (let i = 0; i < items.length; i++) {
      const raw = items[i];
      const source = parseCrmCaptureSource(raw.source);
      const provider = parseCrmCaptureProvider(raw.provider);
      const externalId = text(raw.externalId);
      if (!source || !provider || !externalId) {
        skipped += 1;
        continue;
      }
      const key = captureItemKey({ provider: provider, externalId: externalId });
      if (seen[key]) {
        skipped += 1;
        continue;
      }
      seen[key] = true;
      if (cols.provider && cols.externalId) {
        const existing = await queryRows(
          sql,
          `SELECT ${ident(cols.id)}::text AS id
           FROM ${CRM_CAPTURE_TABLE}
           WHERE TRIM(${ident(cols.tenant)}::text) = $1
             AND ${ident(cols.provider)} = $2
             AND ${ident(cols.externalId)} = $3
           LIMIT 1`,
          [opts.tenantId, provider, externalId]
        );
        if (existing.length) {
          skipped += 1;
          continue;
        }
      }
      const item: CrmCaptureItem = {
        source: requireCrmCaptureSource(source),
        provider: requireCrmCaptureProvider(provider),
        externalId: externalId,
        threadId: text(raw.threadId),
        subject: text(raw.subject).slice(0, 160),
        body: text(raw.body).slice(0, 8000),
        occurredAt: text(raw.occurredAt),
        emails: uniqueCaptureEmails(raw.emails),
        createdBy: text(raw.createdBy) || text(opts.createdBy),
      };
      const match = matchCaptureTargets(item, contacts, directory.accounts, directory.opportunities);
      if (!match) {
        skipped += 1;
        continue;
      }
      const body = formatCapturedActivityBody(item);
      const names: string[] = [ident(cols.id), ident(cols.tenant), ident(cols.type), ident(cols.body)];
      const values: unknown[] = [newId(), opts.tenantId, item.source, body];
      if (cols.subject) {
        names.push(ident(cols.subject));
        values.push(item.subject || item.source);
      }
      if (cols.accountCustNum) {
        names.push(ident(cols.accountCustNum));
        values.push(match.accountCustNum);
      }
      if (cols.customer && cols.customer !== cols.accountCustNum) {
        names.push(ident(cols.customer));
        values.push(match.accountCustNum);
      }
      if (cols.contact && match.contactId) {
        names.push(ident(cols.contact));
        values.push(match.contactId);
      }
      if (cols.opportunity && match.opportunityId) {
        names.push(ident(cols.opportunity));
        values.push(match.opportunityId);
      }
      if (cols.source) {
        names.push(ident(cols.source));
        values.push(item.source);
      }
      if (cols.externalId) {
        names.push(ident(cols.externalId));
        values.push(item.externalId);
      }
      if (cols.provider) {
        names.push(ident(cols.provider));
        values.push(item.provider);
      }
      if (cols.threadId && item.threadId) {
        names.push(ident(cols.threadId));
        values.push(item.threadId);
      }
      if (cols.occurredAt && item.occurredAt) {
        names.push(ident(cols.occurredAt));
        values.push(item.occurredAt);
      }
      if (cols.createdBy) {
        names.push(ident(cols.createdBy));
        values.push(item.createdBy || item.provider);
      }
      const placeholders: string[] = [];
      for (let p = 0; p < values.length; p++) placeholders.push("$" + (p + 1));
      await queryRows(
        sql,
        `INSERT INTO ${CRM_CAPTURE_TABLE} (${names.join(", ")})
         VALUES (${placeholders.join(", ")})`,
        values
      );
      inserted += 1;
      if (match.accountCustNum) linked += 1;
    }
    return { inserted: inserted, linked: linked, skipped: skipped };
  });
}

export async function tenantHasCapture(opts: { tenantId: string }): Promise<boolean> {
  return wrapActivities(async function () {
    const sql = getCrmSql();
    const cols = await loadActivityColumns(sql);
    if (!cols.source) return false;
    const params: unknown[] = [];
    const matchers = crmTenantMatchers(opts.tenantId);
    if (!matchers.length) return false;
    const placeholders: string[] = [];
    for (let i = 0; i < matchers.length; i++) {
      params.push(matchers[i]);
      placeholders.push("$" + params.length);
    }
    const rows = await queryRows(
      sql,
      `SELECT 1 AS ok
       FROM ${CRM_CAPTURE_TABLE}
       WHERE TRIM(${ident(cols.tenant)}::text) IN (${placeholders.join(", ") || "'__none__'"})
         AND ${ident(cols.source)} IN ('email', 'meeting')
       LIMIT 1`,
      params
    );
    return rows.length > 0;
  }).catch(function () {
    return false;
  });
}

export type { ConnectionRow };
