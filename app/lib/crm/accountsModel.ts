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

/** True when a stored account key is a UUID, not an Inform cust_num. */
export function isUuidText(value: unknown): boolean {
  return UUID_RE.test(textField(value));
}

/**
 * Inform cust_num for crm_activities.account_cust_num.
 * Prefer inform_customer_id / account_number. Never persist a UUID.
 */
export function informCustNumText(
  account: Pick<CrmAccount, "informCustomerId" | "accountNumber" | "nteCustomerId">
): string {
  const inform = textField(account.informCustomerId);
  if (inform && !isUuidText(inform)) return inform;
  const acct = textField(account.accountNumber);
  if (acct && !isUuidText(acct)) return acct;
  const id = textField(account.nteCustomerId);
  if (id && !isUuidText(id)) return id;
  return "";
}

/**
 * Resolve the nte_customer tenant_id to query.
 * Session UUID wins. YB company tag maps to the locked YB tenant.
 * v1 falls back to YB when master has not selected a tenant.
 */
export function resolveCrmTenantId(opts?: {
  tenantId?: string | null;
  tenantCompanyTag?: string | null;
}): string {
  const tenantId = textField(opts && opts.tenantId);
  if (isCrmTenantUuid(tenantId)) return tenantId;
  const tag = textField(opts && opts.tenantCompanyTag).toLowerCase();
  if (tag === CRM_YB_COMPANY_TAG) return CRM_YB_TENANT_ID;
  if (tenantId.toLowerCase() === CRM_YB_COMPANY_TAG) return CRM_YB_TENANT_ID;
  return CRM_YB_TENANT_ID;
}

/** Values that may appear in nte_customer.tenant_id for the resolved tenant. */
export function crmTenantMatchers(tenantId: string): string[] {
  const id = textField(tenantId);
  if (!id) return [CRM_YB_TENANT_ID, CRM_YB_COMPANY_TAG];
  if (id === CRM_YB_TENANT_ID || id.toLowerCase() === CRM_YB_COMPANY_TAG) {
    return [CRM_YB_TENANT_ID, CRM_YB_COMPANY_TAG];
  }
  const out = [id];
  if (isCrmTenantUuid(id)) return out;
  return out;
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
    name: textField(row.name != null ? row.name : row.customer_name),
    accountNumber: textField(
      row.account_number != null ? row.account_number : row.accountNumber != null ? row.accountNumber : row.acct_num
    ),
    status: textField(row.status),
    phone: textField(row.phone != null ? row.phone : row.phone_number),
    email: textField(row.email != null ? row.email : row.email_address),
    creditHold: parseCreditHold(row.credit_hold != null ? row.credit_hold : row.creditHold),
    informCustomerId: textField(
      row.inform_customer_id != null
        ? row.inform_customer_id
        : row.informCustomerId != null
          ? row.informCustomerId
          : row.cust_num
    ),
  };
  const salesman = textField(
    row.salesman != null ? row.salesman : row.slsman != null ? row.slsman : row.slsmn != null ? row.slsmn : row.slmn_name_full
  );
  if (salesman) account.salesman = salesman;
  const addressLine = textField(row.address_line != null ? row.address_line : row.addressLine);
  const city = textField(row.city);
  const state = textField(row.state);
  const postalCode = textField(row.postal_code != null ? row.postal_code : row.postalCode);
  const geoSource = textField(row.geo_source != null ? row.geo_source : row.geoSource);
  const geoLabel = textField(row.geo_label != null ? row.geo_label : row.geoLabel);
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
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "America/New_York",
  }).format(d);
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
