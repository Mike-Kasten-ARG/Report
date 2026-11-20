import { TenantAuthError } from "../auth/tenantAuthError";
import { formatDate } from "../format/display";
import {
  polishCompanyName,
  polishEmail,
  polishPersonName,
  polishPhone,
  polishPlace,
  polishStatus,
} from "../format/quality";
import { PICK_ONE_TENANT, PICK_ONE_TENANT_STATUS } from "../tenantScopeConstants";
import { CRM_YB_COMPANY_TAG, CRM_YB_TENANT_ID } from "./accountsRoutes";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CrmAccount = {
  nteCustomerId: string;
  name: string;
  accountNumber: string;
  status: string;
  phone: string;
  email: string;
  creditHold: boolean;
  informCustomerId: string;
  /** nte_customer.tenant_id when selected. Required on follow-up writes. */
  tenantId?: string;
  salesman?: string;
  addressLine?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  geoSource?: string;
  geoLabel?: string;
  distanceMiles?: number | null;
  /** Most recent crm_activities.created_at for this account. Empty when none. */
  lastTouchAt?: string;
};

export function textField(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export function parseCreditHold(value: unknown): boolean {
  if (value === true || value === 1) return true;
  const raw = textField(value).toLowerCase();
  if (!raw) return false;
  return raw === "true" || raw === "t" || raw === "yes" || raw === "y" || raw === "1" || raw === "hold";
}

export function isCrmTenantUuid(value: unknown): boolean {
  return UUID_RE.test(textField(value));
}

/**
 * Resolve the nte_customer tenant_id to query.
 * Session UUID wins. A YB tag maps only when tenantId is also present
 * (the tag itself or a UUID). Tag-only with no tenantId denies — never
 * fall back to YB from a leftover company tag.
 */
export function resolveCrmTenantId(opts?: {
  tenantId?: string | null;
  tenantCompanyTag?: string | null;
}): string | null {
  const tenantId = textField(opts && opts.tenantId);
  if (isCrmTenantUuid(tenantId)) return tenantId;
  if (!tenantId) return null;
  const tag = textField(opts && opts.tenantCompanyTag).toLowerCase();
  // Only the locked YB tag maps. Other tags / empty ids deny.
  if (tag === CRM_YB_COMPANY_TAG || tenantId.toLowerCase() === CRM_YB_COMPANY_TAG) return CRM_YB_TENANT_ID;
  return null;
}

/**
 * Combined "All my tenants" (null companyTag) is scoped to session tenantTags.
 * Empty tags deny (`= ANY(tenantTags)` with an empty array). More than one
 * resolved CRM tenant fail-closes — never fall back to YB.
 */
export function resolveCrmPredictTenants(opts?: {
  companyTag?: string | null;
  tenantId?: string | null;
  tenantTags?: string[] | null;
  tenantIds?: string[] | null;
}): { ok: true; tenantId: string; tenantTags: string[] } | { ok: false; error: string } {
  const companyTag = textField(opts && opts.companyTag);
  if (companyTag) {
    const tenantId = resolveCrmTenantId({
      tenantId: opts && opts.tenantId,
      tenantCompanyTag: companyTag,
    });
    if (!tenantId) return { ok: false, error: "Select a tenant" };
    return { ok: true, tenantId: tenantId, tenantTags: [companyTag] };
  }
  const rawTags = (opts && opts.tenantTags) || [];
  const rawIds = (opts && opts.tenantIds) || [];
  const tenantTags: string[] = [];
  for (let i = 0; i < rawTags.length; i++) {
    const tag = textField(rawTags[i]);
    if (tag && tenantTags.indexOf(tag) < 0) tenantTags.push(tag);
  }
  if (!tenantTags.length) return { ok: false, error: PICK_ONE_TENANT };
  const resolved: string[] = [];
  const n = Math.max(rawTags.length, rawIds.length);
  for (let i = 0; i < n; i++) {
    const tenantId = resolveCrmTenantId({
      tenantId: rawIds[i],
      tenantCompanyTag: rawTags[i],
    });
    if (tenantId && resolved.indexOf(tenantId) < 0) resolved.push(tenantId);
  }
  if (resolved.length !== 1) return { ok: false, error: PICK_ONE_TENANT };
  return { ok: true, tenantId: resolved[0], tenantTags: tenantTags };
}

/**
 * UUID-only matchers for crm_* tenant_id (uuid columns and text columns that
 * persist session tenant UUID, never company tag). Empty / non-UUID deny.
 */
export function crmTenantMatchers(tenantId: string): string[] {
  const id = textField(tenantId);
  if (!id || !isCrmTenantUuid(id)) return [];
  return [id];
}

/**
 * nte_* tenant_id is often company_tag text. Include the tag when known.
 * YB's locked UUID still matches the historic `yb` warehouse key.
 */
export function nteTenantMatchers(tenantId: string, companyTag?: string | null): string[] {
  const resolved = resolveCrmTenantId({
    tenantId: tenantId,
    tenantCompanyTag: companyTag,
  });
  if (!resolved) return [];
  const out = [resolved];
  const tag = textField(companyTag).toLowerCase();
  if (tag && tag !== CRM_YB_COMPANY_TAG && out.indexOf(tag) < 0) out.push(tag);
  if (resolved === CRM_YB_TENANT_ID && out.indexOf(CRM_YB_COMPANY_TAG) < 0) {
    out.push(CRM_YB_COMPANY_TAG);
  }
  return out;
}

export function requireCrmTenantMatchers(tenantId: string): string[] {
  const matchers = crmTenantMatchers(tenantId);
  if (!matchers.length) throw new Error("Select a tenant");
  return matchers;
}

export function requireNteTenantMatchers(tenantId: string, companyTag?: string | null): string[] {
  const matchers = nteTenantMatchers(tenantId, companyTag);
  if (!matchers.length) throw new TenantAuthError(PICK_ONE_TENANT_STATUS, PICK_ONE_TENANT);
  return matchers;
}

function sqlIdent(name: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error("Select a tenant");
  return '"' + name.replace(/"/g, '""') + '"';
}

function denyEmptyJoinScope(): never {
  throw new TenantAuthError(PICK_ONE_TENANT_STATUS, PICK_ONE_TENANT);
}

/**
 * CRM-to-CRM tenant lock (uuid = uuid). Renamed from tenantIn so it does
 * not clash with quoteTruth.tenantIn. Empty aliases or columns deny.
 */
export function joinTenantEq(
  joinAlias: string,
  joinCol: string | null | undefined,
  baseAlias: string,
  baseCol: string | null | undefined
): string {
  const alias = textField(joinAlias);
  const col = textField(joinCol);
  const base = textField(baseAlias);
  const baseColumn = textField(baseCol);
  if (!alias || !col || !base || !baseColumn) denyEmptyJoinScope();
  return (
    "TRIM(" +
    alias +
    "." +
    sqlIdent(col) +
    "::text) = TRIM(" +
    base +
    "." +
    sqlIdent(baseColumn) +
    "::text)"
  );
}

/**
 * NTE-side tenant lock: TRIM(alias.col::text) = ANY($n::text[]).
 * Bind via requireNteTenantMatchers so a yb-keyed nte_customer row matches
 * a UUID-keyed crm_* row. Empty matchers or columns deny.
 */
export function nteJoinAny(
  joinAlias: string,
  joinCol: string | null | undefined,
  matchers: string[],
  params: unknown[]
): string {
  const alias = textField(joinAlias);
  const col = textField(joinCol);
  if (!alias || !col || !matchers.length) denyEmptyJoinScope();
  params.push(matchers.slice());
  return "TRIM(" + alias + "." + sqlIdent(col) + "::text) = ANY($" + params.length + "::text[])";
}

export function accountMatchesQuery(account: Pick<CrmAccount, "name" | "accountNumber">, q?: string | null): boolean {
  const needle = textField(q).toLowerCase();
  if (!needle) return true;
  return (
    account.name.toLowerCase().indexOf(needle) >= 0 ||
    account.accountNumber.toLowerCase().indexOf(needle) >= 0
  );
}

export function mapCrmAccountRow(row: Record<string, unknown> | null | undefined): CrmAccount | null {
  if (!row) return null;
  const nteCustomerId = textField(
    row.nte_customer_id != null ? row.nte_customer_id : row.nteCustomerId != null ? row.nteCustomerId : row.id
  );
  if (!nteCustomerId) return null;
  const account: CrmAccount = {
    nteCustomerId: nteCustomerId,
    name: polishCompanyName(row.name != null ? row.name : row.customer_name),
    accountNumber: textField(
      row.account_number != null ? row.account_number : row.accountNumber != null ? row.accountNumber : row.acct_num
    ),
    status: polishStatus(row.status),
    phone: polishPhone(row.phone != null ? row.phone : row.phone_number),
    email: polishEmail(row.email != null ? row.email : row.email_address),
    creditHold: parseCreditHold(row.credit_hold != null ? row.credit_hold : row.creditHold),
    informCustomerId: textField(
      row.inform_customer_id != null
        ? row.inform_customer_id
        : row.informCustomerId != null
          ? row.informCustomerId
          : row.cust_num
    ),
  };
  const tenantId = textField(row.tenant_id != null ? row.tenant_id : row.tenantId);
  if (tenantId) account.tenantId = tenantId;
  const salesman = polishPersonName(
    row.salesman != null ? row.salesman : row.slsman != null ? row.slsman : row.slsmn != null ? row.slsmn : row.slmn_name_full
  );
  if (salesman) account.salesman = salesman;
  const addressLine = textField(row.address_line != null ? row.address_line : row.addressLine);
  const city = polishPlace(row.city);
  const state = textField(row.state).toUpperCase();
  const postalCode = textField(row.postal_code != null ? row.postal_code : row.postalCode);
  const geoSource = textField(row.geo_source != null ? row.geo_source : row.geoSource);
  const geoLabel = polishPlace(row.geo_label != null ? row.geo_label : row.geoLabel);
  const distanceRaw = row.distance_miles != null ? row.distance_miles : row.distanceMiles;
  const distanceMiles = distanceRaw == null || distanceRaw === "" ? NaN : Number(distanceRaw);
  if (addressLine) account.addressLine = addressLine;
  if (city) account.city = city;
  if (state) account.state = state;
  if (postalCode) account.postalCode = postalCode;
  if (geoSource) account.geoSource = geoSource;
  if (geoLabel) account.geoLabel = geoLabel;
  if (Number.isFinite(distanceMiles)) account.distanceMiles = distanceMiles;
  const lastTouchAt = isoStamp(row.last_touch_at != null ? row.last_touch_at : row.lastTouchAt);
  if (lastTouchAt) account.lastTouchAt = lastTouchAt;
  return account;
}

function isoStamp(value: unknown): string {
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const raw = textField(value);
  if (!raw) return "";
  const d = new Date(raw);
  if (!isNaN(d.getTime())) return d.toISOString();
  return "";
}

export function lastTouchKey(value: unknown): string {
  return textField(value).toLowerCase();
}

/** Keys that can match crm_activities.account_cust_num / customer_id / nte_customer_id. */
export function accountTouchKeys(
  account: Pick<CrmAccount, "nteCustomerId" | "accountNumber" | "informCustomerId">
): string[] {
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  const raw = [account.nteCustomerId, account.accountNumber, account.informCustomerId];
  for (let i = 0; i < raw.length; i++) {
    const key = lastTouchKey(raw[i]);
    if (!key || seen[key]) continue;
    seen[key] = true;
    out.push(key);
  }
  return out;
}

export function activityRowTouchKeys(row: Record<string, unknown>): string[] {
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  const raw = [
    row.account_key,
    row.accountKey,
    row.account_cust_num,
    row.accountCustNum,
    row.customer_id,
    row.customerId,
    row.nte_customer_id,
    row.nteCustomerId,
    row.account_id,
    row.accountId,
  ];
  for (let i = 0; i < raw.length; i++) {
    const key = lastTouchKey(raw[i]);
    if (!key || seen[key]) continue;
    seen[key] = true;
    out.push(key);
  }
  return out;
}

/** MAX(created_at) per activity key. Ignores follow_up_at (that is a due date, not last touch). */
export function lastTouchesByAccountKey(rows: unknown): Record<string, string> {
  const byKey: Record<string, string> = {};
  if (!Array.isArray(rows)) return byKey;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row || typeof row !== "object") continue;
    const rec = row as Record<string, unknown>;
    const stamp = isoStamp(
      rec.last_touch_at != null ? rec.last_touch_at : rec.lastTouchAt != null ? rec.lastTouchAt : rec.created_at
    );
    if (!stamp) continue;
    const keys = activityRowTouchKeys(rec);
    for (let k = 0; k < keys.length; k++) {
      const existing = byKey[keys[k]] || "";
      if (stamp > existing) byKey[keys[k]] = stamp;
    }
  }
  return byKey;
}

export function applyAccountLastTouches(accounts: CrmAccount[], byKey: Record<string, string>): CrmAccount[] {
  const out: CrmAccount[] = [];
  for (let i = 0; i < accounts.length; i++) {
    const account = accounts[i];
    const keys = accountTouchKeys(account);
    let latest = "";
    for (let k = 0; k < keys.length; k++) {
      const stamp = isoStamp(byKey[keys[k]]);
      if (stamp && stamp > latest) latest = stamp;
    }
    if (!latest) {
      out.push(account);
      continue;
    }
    out.push({ ...account, lastTouchAt: latest });
  }
  return out;
}

/** Date-only last-touch for the accounts list. Empty string when none. */
export function formatAccountLastTouch(value: unknown): string {
  const iso = isoStamp(value);
  if (!iso) return "";
  return formatDate(iso, "");
}

export function mapCrmAccountRows(rows: unknown): CrmAccount[] {
  if (!Array.isArray(rows)) return [];
  const out: CrmAccount[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row || typeof row !== "object") continue;
    const account = mapCrmAccountRow(row as Record<string, unknown>);
    if (account) out.push(account);
  }
  return out;
}

export function crmDatabaseUrlFromEnv(env: NodeJS.Dict<string> = process.env): string {
  const url = textField(env.CRM_DATABASE_URL);
  if (!url) {
    throw new Error("CRM_DATABASE_URL is not set");
  }
  const main = textField(env.DATABASE_URL);
  if (main && url === main) {
    throw new Error("CRM tables must use CRM_DATABASE_URL, not DATABASE_URL");
  }
  return url;
}
