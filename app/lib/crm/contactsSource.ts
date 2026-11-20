/**
 * Inform NTE_CONTACTS_MASTER on Hermes CRM Neon = public.nte_contacts.
 * Prefer that table via CRM_DATABASE_URL. Do not hard-depend on crm_contacts.
 */

import { TenantAuthError } from "../auth/tenantAuthError";
import { PICK_ONE_TENANT, PICK_ONE_TENANT_STATUS } from "../tenantScopeConstants";
import { nteJoinAny, requireNteTenantMatchers } from "./accountsModel";
import { parseLiteFlag } from "./chromeLoad";
import { parseContactType } from "./contactHygiene";
import { parseGeoSearchParams, type AccountGeoSelect, type GeoPoint } from "./geo";
import { crmDisplayLabel } from "./userFacing";

export const CONTACTS_TABLE_SCHEMA = "public";
export const CONTACTS_MASTER_NORM = "ntecontactsmaster";
export const CONTACTS_ALIAS_NORM = "ntecontacts";

export type ContactTableHit = {
  schema: string;
  name: string;
  type: string;
};

export type PgColumn = {
  schema: string;
  table: string;
  name: string;
  dataType: string;
  hasDefault?: boolean;
};

export type ContactColumnRole =
  | "id"
  | "partyType"
  | "contactType"
  | "isPrimaryEmail"
  | "dontSendMassMail"
  | "name"
  | "firstName"
  | "lastName"
  | "email"
  | "phone"
  | "title"
  | "nteCustomerId"
  | "informCustomerId"
  | "tenantId";

export type ContactColumnMap = Partial<Record<ContactColumnRole, string>>;

const ROLE_ALIASES: Record<ContactColumnRole, string[]> = {
  id: ["id", "contactid", "ntecontactid", "partyid", "uuid", "pk", "contactkey"],
  partyType: ["partytype", "party_type", "party"],
  // contact_type is AP|Buyer|Remit|Other — never alias it onto party_type (customer|vendor).
  contactType: ["contact_type", "contacttype"],
  isPrimaryEmail: ["is_primary_email", "isprimaryemail", "primary_email", "primaryemail"],
  dontSendMassMail: ["dont_send_mass_mail", "dontsendmassmail"],
  name: ["name", "contactname", "fullname", "displayname", "partyname", "contact"],
  firstName: ["firstname", "fname", "givenname", "first"],
  lastName: ["lastname", "lname", "surname", "familyname", "last"],
  email: ["email", "emailaddress", "emailaddr", "mail", "e_mail"],
  phone: ["phone", "phonenumber", "phonenum", "telephone", "tel", "mobile", "cell"],
  title: ["title", "jobtitle", "contacttitle"],
  nteCustomerId: [
    "ntecustomerid",
    "ntecustid",
    "customernteid",
    "customerid",
    "custid",
    "custnum",
    "cust_num",
  ],
  informCustomerId: ["informcustomerid", "informcustid", "informid"],
  tenantId: ["tenantid", "tenant", "companytag", "company_tag"],
};

export function normalizeIdent(value: string): string {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export function quoteIdent(name: string): string {
  const raw = String(name || "");
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(raw)) {
    throw new Error("Invalid SQL identifier");
  }
  return '"' + raw.replace(/"/g, '""') + '"';
}

export function quoteRelation(schema: string, table: string): string {
  return quoteIdent(schema) + "." + quoteIdent(table);
}

/** Inform CHECK: party_type IN ('customer', 'vendor'). CRM Contacts keep customers only. */
export const CRM_CONTACT_CUSTOMER_PARTY = "customer";
export const CRM_CONTACT_VENDOR_PARTY = "vendor";

export function isCrmCustomerPartyType(value: unknown): boolean {
  return String(value == null ? "" : value)
    .trim()
    .toLowerCase() === CRM_CONTACT_CUSTOMER_PARTY;
}

/** Query-only. Never ALTER nte_contacts. */
export function contactCustomerOnlySql(map: Pick<ContactColumnMap, "partyType">): string {
  if (!map.partyType) return "TRUE";
  return (
    "lower(TRIM(COALESCE(" +
    quoteIdent(map.partyType) +
    "::text, ''))) = '" +
    CRM_CONTACT_CUSTOMER_PARTY +
    "'"
  );
}

export function andContactCustomerOnlySql(
  map: Pick<ContactColumnMap, "partyType">,
  sql: string
): string {
  const clause = contactCustomerOnlySql(map);
  if (clause === "TRUE") return sql || "TRUE";
  if (!sql || sql === "TRUE") return clause;
  return "(" + sql + ") AND " + clause;
}

/**
 * CIM lockdown on public.nte_contacts: authenticator has table SELECT but
 * REVOKE SELECT (password_hash). `SELECT *` / `RETURNING *` still touch that
 * column and fail with permission denied even after GRANT SELECT on the table.
 */
export function isLockedContactColumn(name: string): boolean {
  const key = normalizeIdent(name);
  return key === "passwordhash" || key === "hashedpassword" || key === "password";
}

export function selectableContactColumns(columns: Array<{ name: string }>): string[] {
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < columns.length; i++) {
    const name = String(columns[i].name || "").trim();
    if (!name || isLockedContactColumn(name)) continue;
    const key = normalizeIdent(name);
    if (!key || seen[key]) continue;
    seen[key] = true;
    out.push(name);
  }
  return out;
}

export function contactColumnListSql(columns: Array<{ name: string }>): string {
  const names = selectableContactColumns(columns);
  if (!names.length) {
    throw new Error("public.nte_contacts has no selectable columns for the CRM_DATABASE_URL role");
  }
  const parts: string[] = [];
  for (let i = 0; i < names.length; i++) {
    parts.push(quoteIdent(names[i]));
  }
  return parts.join(", ");
}

export function contactSelectSql(rel: string, columns: Array<{ name: string }>): string {
  return "SELECT " + contactColumnListSql(columns) + " FROM " + rel;
}

export function contactReturningSql(columns: Array<{ name: string }>): string {
  return "RETURNING " + contactColumnListSql(columns);
}

export type CustomerAccountJoin = {
  schema: string;
  table: string;
  id: string;
  name: string;
  tenantId: string | null;
  columns?: string[];
};

const CUSTOMER_ID_ALIASES = ["id", "nte_customer_id", "customer_id"];
const CUSTOMER_NAME_ALIASES = ["name", "customer_name", "cust_name", "cust_nm"];
const CUSTOMER_TENANT_ALIASES = ["tenant_id"];

/** Prefer public.nte_customer (Accounts / Opportunities), then nte_customers. */
export function pickCustomerAccountTable(tables: ContactTableHit[]): ContactTableHit | null {
  let plural: ContactTableHit | null = null;
  for (let i = 0; i < tables.length; i++) {
    const row = tables[i];
    if (String(row.schema || "").toLowerCase() !== CONTACTS_TABLE_SCHEMA) continue;
    const norm = normalizeIdent(row.name);
    if (norm === "ntecustomer") return row;
    if (norm === "ntecustomers" && !plural) plural = row;
  }
  return plural;
}

export function pickCustomerAccountColumns(columns: Array<{ name: string }>): {
  id: string;
  name: string;
  tenantId: string | null;
} | null {
  const byNorm: Record<string, string> = {};
  for (let i = 0; i < columns.length; i++) {
    const name = String(columns[i].name || "").trim();
    if (!name) continue;
    const key = normalizeIdent(name);
    if (!key || byNorm[key]) continue;
    byNorm[key] = name;
  }
  let id = "";
  let named = "";
  let tenantId: string | null = null;
  for (let i = 0; i < CUSTOMER_ID_ALIASES.length; i++) {
    const hit = byNorm[normalizeIdent(CUSTOMER_ID_ALIASES[i])];
    if (hit) {
      id = hit;
      break;
    }
  }
  for (let i = 0; i < CUSTOMER_NAME_ALIASES.length; i++) {
    const hit = byNorm[normalizeIdent(CUSTOMER_NAME_ALIASES[i])];
    if (hit) {
      named = hit;
      break;
    }
  }
  for (let i = 0; i < CUSTOMER_TENANT_ALIASES.length; i++) {
    const hit = byNorm[normalizeIdent(CUSTOMER_TENANT_ALIASES[i])];
    if (hit) {
      tenantId = hit;
      break;
    }
  }
  if (!id || !named) return null;
  return { id: id, name: named, tenantId: tenantId };
}

const CONTACT_TENANT_NORMS: Record<string, true> = {
  tenantid: true,
  tenant: true,
  companytag: true,
};

function contactJoinTenantColumn(
  map: Pick<ContactColumnMap, "nteCustomerId" | "tenantId">
): string | null {
  const col = String((map && map.tenantId) || "").trim();
  if (!col) return null;
  return CONTACT_TENANT_NORMS[normalizeIdent(col)] ? col : null;
}

/**
 * Bound TRIM([alias.]tenant_col::text) = ANY($n::text[]).
 * FALSE (fail closed) when the contacts source has no tenant_id / tenant /
 * company_tag column — a scoped caller must not see unscoped rows.
 * Callers must pass paramIndex for the matchers slot they are about to push.
 */
export function contactTenantAnySql(
  map: Pick<ContactColumnMap, "nteCustomerId" | "tenantId">,
  matchers: string[],
  params: unknown[],
  paramIndex: number,
  alias?: string | null
): string | null {
  const col = contactJoinTenantColumn(map);
  if (!col) return "FALSE";
  if (!matchers.length) {
    throw new TenantAuthError(PICK_ONE_TENANT_STATUS, PICK_ONE_TENANT);
  }
  params.push(matchers.slice());
  const prefix = alias ? alias + "." : "";
  return "TRIM(" + prefix + quoteIdent(col) + "::text) = ANY($" + paramIndex + "::text[])";
}

export function bindContactTenantAnySql(
  map: Pick<ContactColumnMap, "nteCustomerId" | "tenantId">,
  tenantId: string | null | undefined,
  companyTag: string | null | undefined,
  params: unknown[],
  paramIndex: number,
  alias?: string | null
): string | null {
  const matchers = requireNteTenantMatchers(String(tenantId || ""), companyTag);
  return contactTenantAnySql(map, matchers, params, paramIndex, alias);
}

function contactBoundTenantSql(
  map: Pick<ContactColumnMap, "nteCustomerId" | "tenantId">,
  tenantId: string | null | undefined,
  companyTag: string | null | undefined,
  params: unknown[],
  alias?: string | null
): string {
  return (
    bindContactTenantAnySql(map, tenantId, companyTag, params, params.length + 1, alias) || "FALSE"
  );
}

/** List meta COUNT: same bound tenant ANY as #606, or WHERE FALSE. */
export function contactListCountSql(
  rel: string,
  whereSql: string,
  map: Pick<ContactColumnMap, "nteCustomerId" | "tenantId">,
  tenantId: string | null | undefined,
  companyTag: string | null | undefined,
  params: unknown[]
): string {
  return (
    "SELECT COUNT(*)::int AS n FROM " +
    rel +
    " WHERE " +
    whereSql +
    " AND " +
    contactBoundTenantSql(map, tenantId, companyTag, params)
  );
}

/** Distinct party_type labels: customer-only plus the same bound tenant ANY. */
export function contactListPartyTypesSql(
  rel: string,
  map: Pick<ContactColumnMap, "partyType" | "nteCustomerId" | "tenantId">,
  tenantId: string | null | undefined,
  companyTag: string | null | undefined,
  params: unknown[]
): string {
  const partyCol = String((map && map.partyType) || "").trim();
  if (!partyCol) {
    throw new Error("contactListPartyTypesSql requires a partyType column");
  }
  return (
    "SELECT DISTINCT TRIM(" +
    quoteIdent(partyCol) +
    "::text) AS party_type FROM " +
    rel +
    " WHERE " +
    contactCustomerOnlySql(map) +
    " AND " +
    contactBoundTenantSql(map, tenantId, companyTag, params) +
    " AND NULLIF(TRIM(" +
    quoteIdent(partyCol) +
    "::text), '') IS NOT NULL ORDER BY 1 LIMIT 80"
  );
}

export type WrapAccountNameTenant = {
  tenantId: string;
  companyTag?: string | null;
  params: unknown[];
};

/** Join customer account name without aliasing contact WHERE/ORDER columns. */
export function wrapWithAccountName(
  innerSql: string,
  map: Pick<ContactColumnMap, "nteCustomerId" | "tenantId">,
  join: CustomerAccountJoin | null,
  mode: "subquery" | "cte" = "subquery",
  extras?: AccountGeoSelect[],
  tenant?: WrapAccountNameTenant
): string {
  if (!tenant) throw new TenantAuthError(PICK_ONE_TENANT_STATUS, PICK_ONE_TENANT);
  if (!join || !map.nteCustomerId) {
    // Keep the tenant WHERE (or fail closed) when the customer join is
    // missing. Never return an unscoped innerSql.
    const tenantWhere =
      " WHERE " +
      contactBoundTenantSql(map, tenant.tenantId, tenant.companyTag, tenant.params, "t");
    if (mode === "cte") {
      return "WITH t AS (" + innerSql + ") SELECT t.* FROM t" + tenantWhere;
    }
    return "SELECT t.* FROM (" + innerSql + ") t" + tenantWhere;
  }
  const matchers = requireNteTenantMatchers(tenant.tenantId, tenant.companyTag);
  // Fail closed: scoped caller + no contact tenant column means no rows
  // (WHERE FALSE), never an unscoped contact query. The nte_customer join
  // is still bound via nteJoinAny so account names stay on the session matchers.
  const contactTenant = contactJoinTenantColumn(map);
  let extraSql = "";
  if (extras && extras.length) {
    for (let i = 0; i < extras.length; i++) {
      extraSql +=
        ", c." + quoteIdent(extras[i].column) + "::text AS " + quoteIdent(extras[i].alias);
    }
  }
  const select = "SELECT t.*, c." + quoteIdent(join.name) + "::text AS account_name" + extraSql + " FROM ";
  let joinSql =
    " LEFT JOIN " +
    quoteRelation(join.schema, join.table) +
    " c ON " +
    nteJoinAny("c", join.tenantId, matchers, tenant.params);
  let tenantWhere = " WHERE FALSE";
  if (contactTenant) {
    // Reuse the JOIN matchers slot ($n after nteJoinAny push) in WHERE so a
    // LEFT JOIN cannot return an out-of-tenant contact with a null account name.
    const anySql =
      "TRIM(t." + quoteIdent(contactTenant) + "::text) = ANY($" + tenant.params.length + "::text[])";
    joinSql += " AND " + anySql;
    tenantWhere = " WHERE " + anySql;
  }
  joinSql +=
    " AND TRIM(c." +
    quoteIdent(join.id) +
    "::text) = TRIM(t." +
    quoteIdent(map.nteCustomerId) +
    "::text)";
  if (mode === "cte") {
    return "WITH t AS (" + innerSql + ") " + select + "t" + joinSql + tenantWhere;
  }
  return select + "(" + innerSql + ") t" + joinSql + tenantWhere;
}

export function contactAccountLabel(contact: {
  accountName?: string | null;
  nteCustomerId?: string | null;
}): string {
  return crmDisplayLabel(contact.accountName, contact.nteCustomerId, "");
}

export function contactPrimaryLine(contact: {
  name?: string | null;
  accountName?: string | null;
  nteCustomerId?: string | null;
}): string {
  const name = String(contact.name || "").trim();
  const account = contactAccountLabel(contact);
  if (name && account) return name + " · " + account;
  return name || account || "Contact";
}

export function mapContactColumns(columns: Array<{ name: string }>): ContactColumnMap {
  const byNorm: Record<string, string> = {};
  for (let i = 0; i < columns.length; i++) {
    const name = String(columns[i].name || "").trim();
    if (!name) continue;
    const key = normalizeIdent(name);
    if (!key || byNorm[key]) continue;
    byNorm[key] = name;
  }

  const map: ContactColumnMap = {};
  const roles = Object.keys(ROLE_ALIASES) as ContactColumnRole[];
  for (let r = 0; r < roles.length; r++) {
    const role = roles[r];
    const aliases = ROLE_ALIASES[role];
    for (let a = 0; a < aliases.length; a++) {
      const hit = byNorm[normalizeIdent(aliases[a])];
      if (hit) {
        map[role] = hit;
        break;
      }
    }
  }
  return map;
}

export function contactDisplayName(row: {
  name?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  id?: string;
}): string {
  const name = String(row.name || "").trim();
  if (name) return name;
  const first = String(row.firstName || "").trim();
  const last = String(row.lastName || "").trim();
  const joined = (first + " " + last).trim();
  if (joined) return joined;
  const email = String(row.email || "").trim();
  if (email) return email;
  return String(row.id || "").trim() || "Contact";
}

export function encodeCompositeContactId(parts: string[]): string {
  const raw = parts
    .map(function (part) {
      return String(part || "").trim();
    })
    .join("\u001f");
  return "row:" + Buffer.from(raw, "utf8").toString("base64url");
}

export function decodeCompositeContactId(id: string): string[] | null {
  const raw = String(id || "").trim();
  if (!raw.startsWith("row:")) return null;
  try {
    const decoded = Buffer.from(raw.slice(4), "base64url").toString("utf8");
    return decoded.split("\u001f");
  } catch {
    return null;
  }
}

export function parseContactFilters(searchParams: URLSearchParams): {
  partyType: string;
  contactType: string;
  name: string;
  email: string;
  q: string;
  nteCustomerId: string;
  page: number;
  pageSize: number;
  lite: boolean;
  meta: boolean;
  near: boolean;
  origin: GeoPoint | null;
} {
  const partyTypeRaw = String(searchParams.get("party_type") || searchParams.get("partyType") || "").trim();
  const partyType = isCrmCustomerPartyType(partyTypeRaw) ? CRM_CONTACT_CUSTOMER_PARTY : "";
  const contactType = parseContactType(
    searchParams.get("contactType") || searchParams.get("contact_type")
  ) || "";
  const name = String(searchParams.get("name") || "").trim();
  const email = String(searchParams.get("email") || "").trim();
  const q = String(searchParams.get("q") || searchParams.get("query") || "").trim();
  const nteCustomerId = String(
    searchParams.get("nteCustomerId") || searchParams.get("nte_customer_id") || ""
  ).trim();
  const pageRaw = parseInt(String(searchParams.get("page") || "1"), 10);
  const sizeRaw = parseInt(String(searchParams.get("pageSize") || searchParams.get("limit") || "50"), 10);
  const page = Number.isInteger(pageRaw) && pageRaw > 0 ? pageRaw : 1;
  const pageSize = Number.isInteger(sizeRaw) ? Math.min(200, Math.max(1, sizeRaw)) : 50;
  const geo = parseGeoSearchParams(searchParams);
  return {
    partyType,
    contactType,
    name,
    email,
    q,
    nteCustomerId,
    page,
    pageSize,
    lite: parseLiteFlag(searchParams.get("lite")),
    meta: parseLiteFlag(searchParams.get("meta")),
    near: geo.near,
    origin: geo.origin,
  };
}

export function likePattern(value: string): string {
  return "%" + value.replace(/([\\%_])/g, "\\$1") + "%";
}

export const CONTACTS_SEARCHED_RELATIONS = [
  'public.nte_contacts',
  'public."nte_contacts"',
  'public."NTE_CONTACTS"',
  'public.nte_contacts_master',
  'public."NTE_CONTACTS_MASTER"',
];

export function formatContactTableName(hit: ContactTableHit): string {
  return hit.schema + "." + hit.name;
}

export function pickContactsMasterTable(tables: ContactTableHit[]): ContactTableHit | null {
  let master: ContactTableHit | null = null;
  for (let i = 0; i < tables.length; i++) {
    const row = tables[i];
    if (String(row.schema || "").toLowerCase() !== CONTACTS_TABLE_SCHEMA) continue;
    const norm = normalizeIdent(row.name);
    if (norm === CONTACTS_ALIAS_NORM) return row;
    if (norm === CONTACTS_MASTER_NORM && !master) master = row;
  }
  return master;
}
