import {
  polishCompanyName,
  polishEmail,
  polishJobTitle,
  polishPersonName,
  polishPhone,
  polishPlace,
} from "../format/quality";
import { CRM_CONTACTS_LITE_PAGE_SIZE, liteTotalGuess, sliceLiteList } from "./chromeLoad";
import {
  ACCOUNT_GEO_ALIAS_COLUMNS,
  CRM_GEO_CONTACT_SCAN,
  accountGeoRowFromAliases,
  accountGeoSelects,
  composeContactAddress,
  pickContactGeoColumns,
  pickCustomerGeoColumns,
  sortByDistance,
  type GeoPoint,
} from "./geo";
import { attachDistances } from "./geoLocate";
import {
  hygieneFromRow,
  type CrmContactHygienePatch,
  type CrmContactType,
} from "./contactHygiene";
import {
  applyContactOverrides,
  contactOverrideSetupError,
  findOverrideContactIds,
  upsertContactOverride,
  type CrmContactProfilePatch,
} from "./contactOverrides";
import { type CrmContactCreate } from "./contactCreate";
import { crmAuthenticatedActor, crmRecordActorWrites, crmScopeSeesAll, type CrmBookScope } from "../auth/crmRoles";
import { writeCrmAuditEvent } from "./audit";
import { getContactsSql } from "./contactsDb";
import {
  andContactCustomerOnlySql,
  CONTACTS_ALIAS_NORM,
  CONTACTS_SEARCHED_RELATIONS,
  CONTACTS_TABLE_SCHEMA,
  contactCustomerOnlySql,
  contactDisplayName,
  contactReturningSql,
  contactSelectSql,
  CRM_CONTACT_CUSTOMER_PARTY,
  decodeCompositeContactId,
  encodeCompositeContactId,
  formatContactTableName,
  isLockedContactColumn,
  likePattern,
  mapContactColumns,
  normalizeIdent,
  pickContactsMasterTable,
  pickCustomerAccountColumns,
  pickCustomerAccountTable,
  quoteIdent,
  quoteRelation,
  bindContactTenantAnySql,
  wrapWithAccountName,
  type ContactColumnMap,
  type ContactTableHit,
  type CustomerAccountJoin,
  type PgColumn,
} from "./contactsSource";
import { crmAccountHref, crmContactDetailHref } from "./routes";
import {
  probeCrmTable,
  wrapCrmDb,
  crmTableSetupError,
  isCrmSchemaSetupError,
  isCrmSetupMessage,
} from "./schemaErrors";

/** Coder 2 dotted create events: contact.created (not contact_created / contact.create). */
export const CRM_CONTACT_CREATED_EVENT_TYPE = "contact.created";

export type CrmContact = {
  id: string;
  partyType: string;
  contactType: CrmContactType | null;
  isPrimaryEmail: boolean | null;
  dontSendMassMail: boolean;
  name: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  title: string;
  emailSource?: "override" | "inform";
  phoneSource?: "override" | "inform";
  titleSource?: "override" | "inform";
  nteCustomerId: string;
  accountName: string;
  informCustomerId: string;
  accountHref: string | null;
  fields: Record<string, string>;
  geoLabel?: string;
  geoSource?: string;
  distanceMiles?: number | null;
};

export class ContactHygieneWriteError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ContactHygieneWriteError";
    this.status = status;
  }
}

export type CrmContactsSource = {
  env: "CRM_DATABASE_URL";
  table: string;
  columns: string[];
  mapped: ContactColumnMap;
  contactTables: string[];
  usedMasterName: boolean;
};

export type CrmContactsPage = {
  contacts: CrmContact[];
  total: number;
  page: number;
  pageSize: number;
  partyTypes: string[];
  source: CrmContactsSource;
  lite: boolean;
  meta: boolean;
  truncated: boolean;
  sort?: "name" | "near";
};

type NeonSql = ((query: string, params?: unknown[]) => Promise<Record<string, unknown>[]>) & {
  query?: (query: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;
};

function asSql(sql: unknown): NeonSql {
  return sql as NeonSql;
}

async function execSql(sql: NeonSql, query: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  if (typeof sql.query === "function") {
    return sql.query(query, params);
  }
  return sql(query, params);
}

function cellText(value: unknown): string {
  if (value == null) return "";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") return JSON.stringify(value);
  return String(value).trim();
}

function pickRaw(row: Record<string, unknown>, column?: string): unknown {
  if (!column) return undefined;
  if (Object.prototype.hasOwnProperty.call(row, column)) return row[column];
  const wanted = column.toLowerCase();
  const keys = Object.keys(row);
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === wanted) return row[keys[i]];
  }
  return undefined;
}

function pick(row: Record<string, unknown>, column?: string): string {
  return cellText(pickRaw(row, column));
}

function rawFields(row: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  const keys = Object.keys(row);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const text = cellText(row[key]);
    if (text) out[key] = text;
  }
  return out;
}

export function shapeContact(row: Record<string, unknown>, map: ContactColumnMap): CrmContact {
  const firstName = polishPersonName(pick(row, map.firstName));
  const lastName = polishPersonName(pick(row, map.lastName));
  const named = polishPersonName(pick(row, map.name));
  const email = polishEmail(pick(row, map.email));
  const nteCustomerId = pick(row, map.nteCustomerId);
  const nativeId = pick(row, map.id);
  const id =
    nativeId ||
    encodeCompositeContactId([nteCustomerId, email, named, firstName, lastName, pick(row, map.phone)]);
  const name = contactDisplayName({
    name: named,
    firstName: firstName,
    lastName: lastName,
    email: email,
    id: id,
  });
  const hygiene = hygieneFromRow({
    ...row,
    contact_type: pickRaw(row, map.contactType),
    is_primary_email: pickRaw(row, map.isPrimaryEmail),
    dont_send_mass_mail: pickRaw(row, map.dontSendMassMail),
  });
  const contact: CrmContact = {
    id: id,
    partyType: pick(row, map.partyType),
    contactType: hygiene.contactType,
    isPrimaryEmail: hygiene.isPrimaryEmail,
    dontSendMassMail: hygiene.dontSendMassMail,
    name: name,
    firstName: firstName,
    lastName: lastName,
    email: email,
    phone: polishPhone(pick(row, map.phone)),
    title: polishJobTitle(pick(row, map.title)),
    emailSource: "inform",
    phoneSource: "inform",
    titleSource: "inform",
    nteCustomerId: nteCustomerId,
    accountName: polishCompanyName(pick(row, "account_name") || pick(row, "accountName")),
    informCustomerId: pick(row, map.informCustomerId),
    accountHref: crmAccountHref(nteCustomerId),
    fields: rawFields(row),
  };
  const geoLabel = polishPlace(pick(row, "geo_label") || pick(row, "geoLabel"));
  const geoSource = pick(row, "geo_source") || pick(row, "geoSource");
  const distanceRaw = pickRaw(row, "distance_miles") != null ? pickRaw(row, "distance_miles") : pickRaw(row, "distanceMiles");
  const distanceMiles = distanceRaw == null || distanceRaw === "" ? NaN : Number(distanceRaw);
  if (geoLabel) contact.geoLabel = geoLabel;
  if (geoSource) contact.geoSource = geoSource;
  if (Number.isFinite(distanceMiles)) contact.distanceMiles = distanceMiles;
  return contact;
}

let cachedCustomerJoin: CustomerAccountJoin | null | undefined;

async function resolveCustomerAccountJoin(sql: NeonSql): Promise<CustomerAccountJoin | null> {
  if (cachedCustomerJoin !== undefined) return cachedCustomerJoin;
  const tableRows = await execSql(
    sql,
    `SELECT table_schema, table_name
     FROM information_schema.tables
     WHERE table_schema = $1
       AND (
         table_name ILIKE 'nte_customer'
         OR table_name ILIKE 'nte_customers'
       )
     ORDER BY table_name`,
    [CONTACTS_TABLE_SCHEMA]
  );
  const tables: ContactTableHit[] = [];
  for (let i = 0; i < tableRows.length; i++) {
    const name = cellText(tableRows[i].table_name);
    if (!name) continue;
    tables.push({
      schema: cellText(tableRows[i].table_schema) || CONTACTS_TABLE_SCHEMA,
      name: name,
      type: "BASE TABLE",
    });
  }
  const picked = pickCustomerAccountTable(tables);
  if (!picked) {
    cachedCustomerJoin = null;
    return null;
  }
  const cols = await execSql(
    sql,
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_schema = $1 AND table_name = $2
     ORDER BY ordinal_position`,
    [picked.schema, picked.name]
  );
  const columns: Array<{ name: string }> = [];
  for (let i = 0; i < cols.length; i++) {
    const name = cellText(cols[i].column_name);
    if (name) columns.push({ name: name });
  }
  const mapped = pickCustomerAccountColumns(columns);
  if (!mapped) {
    cachedCustomerJoin = null;
    return null;
  }
  cachedCustomerJoin = {
    schema: picked.schema,
    table: picked.name,
    id: mapped.id,
    name: mapped.name,
    tenantId: mapped.tenantId,
    columns: columns.map(function (col) {
      return col.name;
    }),
  };
  return cachedCustomerJoin;
}

export async function listPublicContactTables(sql: NeonSql): Promise<ContactTableHit[]> {
  const rows = await execSql(
    sql,
    `SELECT table_schema, table_name, table_type
     FROM information_schema.tables
     WHERE table_schema = $1
       AND table_name ILIKE '%contact%'
     ORDER BY table_name`,
    [CONTACTS_TABLE_SCHEMA]
  );
  const out: ContactTableHit[] = [];
  for (let i = 0; i < rows.length; i++) {
    const name = cellText(rows[i].table_name);
    if (!name) continue;
    out.push({
      schema: cellText(rows[i].table_schema) || CONTACTS_TABLE_SCHEMA,
      name: name,
      type: cellText(rows[i].table_type) || "BASE TABLE",
    });
  }
  return out;
}

export class ContactsSourceError extends Error {
  contactTables: string[];
  constructor(message: string, contactTables: string[]) {
    super(message);
    this.name = "ContactsSourceError";
    this.contactTables = contactTables;
  }
}

function missingMasterError(contactTables: ContactTableHit[]): ContactsSourceError {
  const names = contactTables.map(formatContactTableName);
  const listed = names.length ? names.join(", ") : "(none)";
  return new ContactsSourceError(
    "public.nte_contacts was not found on CRM_DATABASE_URL. " +
      "Searched: " +
      CONTACTS_SEARCHED_RELATIONS.join(", ") +
      ". public tables matching %contact%: " +
      listed +
      ". Not creating the table or inventing rows.",
    names
  );
}

let cachedContactsTable: {
  schema: string;
  table: string;
  columns: PgColumn[];
  contactTables: ContactTableHit[];
  usedMasterName: boolean;
} | null = null;

function columnsFromRows(rows: Record<string, unknown>[], schema: string, table: string): PgColumn[] {
  const columns: PgColumn[] = [];
  for (let i = 0; i < rows.length; i++) {
    const name = cellText(rows[i].column_name);
    if (!name || isLockedContactColumn(name)) continue;
    columns.push({
      schema: cellText(rows[i].table_schema) || schema,
      table: cellText(rows[i].table_name) || table,
      name: name,
      dataType: cellText(rows[i].data_type),
      hasDefault: cellText(rows[i].column_default) !== "",
    });
  }
  return columns;
}

async function loadTableColumns(sql: NeonSql, schema: string, table: string): Promise<PgColumn[]> {
  const cols = await execSql(
    sql,
    `SELECT table_schema, table_name, column_name, data_type, column_default
     FROM information_schema.columns
     WHERE table_schema = $1 AND table_name = $2
     ORDER BY ordinal_position`,
    [schema, table]
  );
  return columnsFromRows(cols, schema, table);
}

async function resolveContactsTable(sql: NeonSql): Promise<{
  schema: string;
  table: string;
  columns: PgColumn[];
  contactTables: ContactTableHit[];
  usedMasterName: boolean;
}> {
  if (cachedContactsTable) return cachedContactsTable;

  const fastColumns = await loadTableColumns(sql, CONTACTS_TABLE_SCHEMA, "nte_contacts");
  if (fastColumns.length) {
    cachedContactsTable = {
      schema: CONTACTS_TABLE_SCHEMA,
      table: "nte_contacts",
      columns: fastColumns,
      contactTables: [{ schema: CONTACTS_TABLE_SCHEMA, name: "nte_contacts", type: "BASE TABLE" }],
      usedMasterName: true,
    };
    return cachedContactsTable;
  }

  try {
    await probeCrmTable(sql, "nte_contacts");
  } catch (e: unknown) {
    throw new Error(
      crmTableSetupError({
        table: "public.nte_contacts",
        privileges: "SELECT, INSERT, UPDATE",
        error: e,
        inform: true,
      })
    );
  }

  const contactTables = await listPublicContactTables(sql);
  const picked = pickContactsMasterTable(contactTables);
  if (!picked) {
    throw missingMasterError(contactTables);
  }
  const schema = picked.schema;
  const table = picked.name;
  const columns = await loadTableColumns(sql, schema, table);
  if (!columns.length) {
    throw new Error(
      formatContactTableName(picked) + " exists on CRM_DATABASE_URL but has no columns."
    );
  }
  cachedContactsTable = {
    schema: schema,
    table: table,
    columns: columns,
    contactTables: contactTables,
    usedMasterName: picked.name.replace(/[^A-Za-z0-9]/g, "").toLowerCase() === CONTACTS_ALIAS_NORM,
  };
  return cachedContactsTable;
}

function orIlike(columns: string[], paramIndex: number): string {
  const parts: string[] = [];
  for (let i = 0; i < columns.length; i++) {
    parts.push("COALESCE(" + quoteIdent(columns[i]) + "::text, '') ILIKE $" + paramIndex + " ESCAPE '\\'");
  }
  return parts.length ? "(" + parts.join(" OR ") + ")" : "TRUE";
}

function contactBookSql(
  map: ContactColumnMap,
  scope: CrmBookScope | null | undefined,
  startIndex: number
): { sql: string; params: unknown[] } {
  if (crmScopeSeesAll(scope)) return { sql: "", params: [] };
  const nums = scope && scope.customerNums ? scope.customerNums : [];
  if (!nums.length) return { sql: "FALSE", params: [] };
  const fields = [map.informCustomerId, map.nteCustomerId].filter(Boolean) as string[];
  if (!fields.length) return { sql: "FALSE", params: [] };
  const params: unknown[] = [nums.join("\u001f")];
  const inList =
    "(SELECT LOWER(TRIM(x)) FROM unnest(string_to_array($" +
    startIndex +
    "::text, chr(31))) AS x WHERE NULLIF(TRIM(x), '') IS NOT NULL)";
  const parts: string[] = [];
  for (let i = 0; i < fields.length; i++) {
    parts.push("LOWER(TRIM(COALESCE(" + quoteIdent(fields[i]) + "::text, ''))) IN " + inList);
  }
  return { sql: "(" + parts.join(" OR ") + ")", params: params };
}

function orIdInSql(idCol: string, ids: string[], startIndex: number): { sql: string; params: unknown[] } {
  if (!ids.length) return { sql: "", params: [] };
  const params: unknown[] = [];
  const placeholders: string[] = [];
  for (let i = 0; i < ids.length; i++) {
    params.push(ids[i]);
    placeholders.push("$" + (startIndex + params.length));
  }
  return {
    sql: "TRIM(" + quoteIdent(idCol) + "::text) IN (" + placeholders.join(", ") + ")",
    params: params,
  };
}

function buildFilterSql(
  map: ContactColumnMap,
  filters: {
    partyType: string;
    contactType: string;
    name: string;
    email: string;
    q: string;
    nteCustomerId: string;
  },
  extraContactIds?: string[]
): { sql: string; params: unknown[] } {
  const clauses: string[] = [];
  const params: unknown[] = [];
  const extraIds = extraContactIds || [];

  clauses.push(contactCustomerOnlySql(map));

  if (filters.contactType && map.contactType) {
    params.push(filters.contactType);
    clauses.push(
      "lower(COALESCE(" + quoteIdent(map.contactType) + "::text, '')) = lower($" + params.length + ")"
    );
  }

  if (filters.name) {
    const nameCols = [map.name, map.firstName, map.lastName].filter(Boolean) as string[];
    if (nameCols.length) {
      params.push(likePattern(filters.name));
      clauses.push(orIlike(nameCols, params.length));
    }
  }

  if (filters.email) {
    const parts: string[] = [];
    if (map.email) {
      params.push(likePattern(filters.email));
      parts.push(orIlike([map.email], params.length));
    }
    if (extraIds.length && map.id) {
      const extra = orIdInSql(map.id, extraIds, params.length);
      params.push.apply(params, extra.params);
      parts.push(extra.sql);
    }
    if (parts.length) clauses.push("(" + parts.join(" OR ") + ")");
  }

  if (filters.nteCustomerId && map.nteCustomerId) {
    params.push(filters.nteCustomerId);
    clauses.push(
      "TRIM(COALESCE(" + quoteIdent(map.nteCustomerId) + "::text, '')) = $" + params.length
    );
  }

  if (filters.q) {
    const qCols = [map.name, map.firstName, map.lastName, map.email, map.phone, map.nteCustomerId].filter(
      Boolean
    ) as string[];
    const parts: string[] = [];
    if (qCols.length) {
      params.push(likePattern(filters.q));
      parts.push(orIlike(qCols, params.length));
    }
    if (extraIds.length && map.id && !filters.email) {
      const extra = orIdInSql(map.id, extraIds, params.length);
      params.push.apply(params, extra.params);
      parts.push(extra.sql);
    }
    if (parts.length) clauses.push("(" + parts.join(" OR ") + ")");
  }

  return {
    sql: clauses.length ? clauses.join(" AND ") : "TRUE",
    params: params,
  };
}

function orderSql(map: ContactColumnMap): string {
  const cols = [map.name, map.lastName, map.firstName, map.email, map.id].filter(Boolean) as string[];
  if (!cols.length) return "1";
  const parts: string[] = [];
  for (let i = 0; i < cols.length; i++) {
    parts.push("lower(COALESCE(" + quoteIdent(cols[i]) + "::text, ''))");
  }
  return parts.join(", ");
}

function sourceOf(
  schema: string,
  table: string,
  columns: PgColumn[],
  map: ContactColumnMap,
  contactTables: ContactTableHit[],
  usedMasterName: boolean
): CrmContactsSource {
  return {
    env: "CRM_DATABASE_URL",
    table: schema + "." + table,
    columns: columns.map(function (col) {
      return col.name;
    }),
    mapped: map,
    contactTables: contactTables.map(formatContactTableName),
    usedMasterName: usedMasterName,
  };
}

export async function loadCrmContacts(filters: {
  partyType: string;
  contactType: string;
  name: string;
  email: string;
  q: string;
  nteCustomerId: string;
  page: number;
  pageSize: number;
  lite?: boolean;
  meta?: boolean;
  near?: boolean;
  origin?: GeoPoint | null;
  tenantId?: string | null;
  companyTag?: string | null;
  scope?: CrmBookScope | null;
}): Promise<CrmContactsPage> {
  return wrapCrmDb("public.nte_contacts", "SELECT, INSERT, UPDATE", async function () {
  const sql = asSql(getContactsSql());
  const resolved = await resolveContactsTable(sql);
  const map = mapContactColumns(resolved.columns);
  const rel = quoteRelation(resolved.schema, resolved.table);
  const tenantId = String(filters.tenantId || "").trim();
  const extraIds =
    tenantId && (filters.email || filters.q)
      ? await findOverrideContactIds(tenantId, { email: filters.email, q: filters.q })
      : [];
  const where = buildFilterSql(map, filters, extraIds);
  const book = contactBookSql(map, filters.scope, where.params.length + 1);
  if (book.sql) {
    where.sql = where.sql + " AND " + book.sql;
    for (let i = 0; i < book.params.length; i++) where.params.push(book.params[i]);
  }
  const lite = !!filters.lite;
  const meta = !!filters.meta && !lite;
  const near = !!(filters.near && filters.origin);
  const pageSize = filters.pageSize || CRM_CONTACTS_LITE_PAGE_SIZE;
  const offset = (filters.page - 1) * pageSize;
  const source = sourceOf(
    resolved.schema,
    resolved.table,
    lite ? [] : resolved.columns,
    map,
    lite ? [] : resolved.contactTables,
    resolved.usedMasterName
  );

  if (meta) {
    const countRows = await execSql(
      sql,
      "SELECT COUNT(*)::int AS n FROM " + rel + " WHERE " + where.sql,
      where.params
    );
    const total = Number(countRows[0] && countRows[0].n ? countRows[0].n : 0);
    let partyTypes: string[] = [];
    if (map.partyType) {
      const typeRows = await execSql(
        sql,
        "SELECT DISTINCT TRIM(" +
          quoteIdent(map.partyType) +
          "::text) AS party_type FROM " +
          rel +
          " WHERE " +
          contactCustomerOnlySql(map) +
          " AND NULLIF(TRIM(" +
          quoteIdent(map.partyType) +
          "::text), '') IS NOT NULL ORDER BY 1 LIMIT 80"
      );
      for (let i = 0; i < typeRows.length; i++) {
        const label = cellText(typeRows[i].party_type);
        if (label) partyTypes.push(label);
      }
    }
    return {
      contacts: [],
      total: total,
      page: filters.page,
      pageSize: pageSize,
      partyTypes: partyTypes,
      source: source,
      lite: false,
      meta: true,
      truncated: false,
      sort: near ? "near" : "name",
    };
  }

  const contactGeo = pickContactGeoColumns(
    resolved.columns.map(function (col) {
      return col.name;
    })
  );
  const join = await resolveCustomerAccountJoin(sql);
  const accountGeo = join && join.columns ? pickCustomerGeoColumns(join.columns) : null;
  const geoExtras = near && accountGeo ? accountGeoSelects(accountGeo) : [];
  const fetchLimit = near ? CRM_GEO_CONTACT_SCAN : lite ? pageSize + 1 : pageSize;
  const listOffset = near ? 0 : offset;
  const listParams = where.params.concat([fetchLimit, listOffset]);
  const listSql = wrapWithAccountName(
    contactSelectSql(rel, resolved.columns) +
      " WHERE " +
      where.sql +
      " ORDER BY " +
      (near ? (map.id ? "TRIM(" + quoteIdent(map.id) + "::text)" : "1") : orderSql(map)) +
      " LIMIT $" +
      (where.params.length + 1) +
      " OFFSET $" +
      (where.params.length + 2),
    map,
    join,
    "subquery",
    geoExtras,
    { tenantId: tenantId, companyTag: filters.companyTag, params: listParams }
  );
  const rows = await execSql(sql, listSql, listParams);

  let shaped: CrmContact[] = [];
  for (let i = 0; i < rows.length; i++) {
    shaped.push(shapeContact(rows[i], map));
  }
  if (near && filters.origin) {
    const ranked = await attachDistances(sql, rows, {
      origin: filters.origin,
      addressOf: function (row) {
        return composeContactAddress(
          row,
          contactGeo,
          accountGeoRowFromAliases(row),
          accountGeo || ACCOUNT_GEO_ALIAS_COLUMNS
        );
      },
    });
    const byKey: Record<string, (typeof ranked)[number]> = {};
    for (let i = 0; i < ranked.length; i++) {
      const contact = shapeContact(ranked[i].row, map);
      byKey[contact.id] = ranked[i];
    }
    shaped = sortByDistance(shaped, function (contact) {
      const hit = byKey[contact.id];
      return hit ? hit.distanceMiles : null;
    }).map(function (contact) {
      const hit = byKey[contact.id];
      if (!hit || !hit.address) return contact;
      return {
        ...contact,
        geoLabel: hit.address.label,
        geoSource: hit.address.source,
        distanceMiles: hit.distanceMiles,
      };
    });
    const start = (filters.page - 1) * pageSize;
    shaped = shaped.slice(start, start + (lite ? pageSize + 1 : pageSize));
  }
  const sliced = lite ? sliceLiteList(shaped, pageSize) : { rows: shaped, truncated: false };
  const contacts = sliced.rows;

  let total = lite
    ? liteTotalGuess(filters.page, pageSize, contacts.length, sliced.truncated)
    : contacts.length;
  let partyTypes: string[] = [];

  if (!lite) {
    const countRows = await execSql(
      sql,
      "SELECT COUNT(*)::int AS n FROM " + rel + " WHERE " + where.sql,
      where.params
    );
    total = Number(countRows[0] && countRows[0].n ? countRows[0].n : 0);
    if (map.partyType) {
      const typeRows = await execSql(
        sql,
        "SELECT DISTINCT TRIM(" +
          quoteIdent(map.partyType) +
          "::text) AS party_type FROM " +
          rel +
          " WHERE " +
          contactCustomerOnlySql(map) +
          " AND NULLIF(TRIM(" +
          quoteIdent(map.partyType) +
          "::text), '') IS NOT NULL ORDER BY 1 LIMIT 80"
      );
      for (let i = 0; i < typeRows.length; i++) {
        const label = cellText(typeRows[i].party_type);
        if (label) partyTypes.push(label);
      }
    }
  }

  return {
    contacts: tenantId ? await applyContactOverrides(tenantId, contacts) : contacts,
    total: total,
    page: filters.page,
    pageSize: pageSize,
    partyTypes: partyTypes,
    source: source,
    lite: lite,
    meta: false,
    truncated: sliced.truncated,
    sort: near ? "near" : "name",
  };
  }, { inform: true });
}

async function withOverrides(
  tenantId: string | null | undefined,
  contact: CrmContact
): Promise<CrmContact> {
  const tenant = String(tenantId || "").trim();
  if (!tenant) return contact;
  const rows = await applyContactOverrides(tenant, [contact]);
  return rows[0] || contact;
}

export async function loadCrmContact(
  id: string,
  opts?: { tenantId?: string | null; companyTag?: string | null }
): Promise<{ contact: CrmContact; source: CrmContactsSource } | null> {
  const wanted = String(id || "").trim();
  if (!wanted) return null;
  return wrapCrmDb("public.nte_contacts", "SELECT, INSERT, UPDATE", async function () {
  const sql = asSql(getContactsSql());
  const resolved = await resolveContactsTable(sql);
  const map = mapContactColumns(resolved.columns);
  const rel = quoteRelation(resolved.schema, resolved.table);
  const source = sourceOf(
    resolved.schema,
    resolved.table,
    resolved.columns,
    map,
    resolved.contactTables,
    resolved.usedMasterName
  );

  const join = await resolveCustomerAccountJoin(sql);
  const tenantId = String((opts && opts.tenantId) || "");
  const companyTag = opts && opts.companyTag;

  if (map.id) {
    const byIdParams: unknown[] = [wanted];
    const tenantSql = bindContactTenantAnySql(
      map,
      tenantId,
      companyTag,
      byIdParams,
      byIdParams.length + 1
    );
    const rows = await execSql(
      sql,
      wrapWithAccountName(
        contactSelectSql(rel, resolved.columns) +
          " WHERE TRIM(" +
          quoteIdent(map.id) +
          "::text) = $1 AND " +
          contactCustomerOnlySql(map) +
          (tenantSql ? " AND " + tenantSql : "") +
          " LIMIT 2",
        map,
        join,
        "subquery",
        undefined,
        {
          tenantId: tenantId,
          companyTag: companyTag,
          params: byIdParams,
        }
      ),
      byIdParams
    );
    if (rows[0]) {
      return {
        contact: await withOverrides(opts && opts.tenantId, shapeContact(rows[0], map)),
        source: source,
      };
    }
  }

  const composite = decodeCompositeContactId(wanted);
  if (composite) {
    const clauses: string[] = [];
    const params: unknown[] = [];
    const cols = [map.nteCustomerId, map.email, map.name, map.firstName, map.lastName, map.phone];
    for (let i = 0; i < cols.length; i++) {
      const col = cols[i];
      const value = composite[i] || "";
      if (!col) continue;
      params.push(value);
      clauses.push("COALESCE(TRIM(" + quoteIdent(col) + "::text), '') = $" + params.length);
    }
    if (clauses.length) {
      const tenantSql = bindContactTenantAnySql(
        map,
        tenantId,
        companyTag,
        params,
        params.length + 1
      );
      const rows = await execSql(
        sql,
        wrapWithAccountName(
          contactSelectSql(rel, resolved.columns) +
            " WHERE " +
            andContactCustomerOnlySql(
              map,
              tenantSql ? clauses.join(" AND ") + " AND " + tenantSql : clauses.join(" AND ")
            ) +
            " LIMIT 2",
          map,
          join,
          "subquery",
          undefined,
          {
            tenantId: tenantId,
            companyTag: companyTag,
            params: params,
          }
        ),
        params
      );
      if (rows[0]) {
        return {
          contact: await withOverrides(opts && opts.tenantId, shapeContact(rows[0], map)),
          source: source,
        };
      }
    }
  }

  return null;
  }, { inform: true });
}

function contactWhereSql(
  map: ContactColumnMap,
  wanted: string,
  startIndex: number,
  tenant?: { tenantId?: string | null; companyTag?: string | null }
): { sql: string; params: unknown[] } | null {
  const tenantId = String((tenant && tenant.tenantId) || "");
  const companyTag = tenant && tenant.companyTag;
  if (map.id) {
    const params: unknown[] = [wanted];
    let sql = "TRIM(" + quoteIdent(map.id) + "::text) = $" + startIndex;
    const tenantSql = bindContactTenantAnySql(
      map,
      tenantId,
      companyTag,
      params,
      startIndex + params.length
    );
    if (tenantSql) sql += " AND " + tenantSql;
    return {
      sql: andContactCustomerOnlySql(map, sql),
      params: params,
    };
  }
  const composite = decodeCompositeContactId(wanted);
  if (!composite) return null;
  const clauses: string[] = [];
  const params: unknown[] = [];
  const cols = [map.nteCustomerId, map.email, map.name, map.firstName, map.lastName, map.phone];
  for (let i = 0; i < cols.length; i++) {
    const col = cols[i];
    if (!col) continue;
    params.push(composite[i] || "");
    clauses.push(
      "COALESCE(TRIM(" + quoteIdent(col) + "::text), '') = $" + (startIndex + params.length - 1)
    );
  }
  if (!clauses.length) return null;
  const tenantSql = bindContactTenantAnySql(
    map,
    tenantId,
    companyTag,
    params,
    startIndex + params.length
  );
  if (tenantSql) clauses.push(tenantSql);
  return { sql: andContactCustomerOnlySql(map, clauses.join(" AND ")), params: params };
}

/**
 * PATCH contact_type / is_primary_email / dont_send_mass_mail on public.nte_contacts.
 * Does not rename email or party_type.
 */
export async function updateCrmContactHygiene(
  id: string,
  patch: CrmContactHygienePatch,
  opts?: { tenantId?: string | null; companyTag?: string | null }
): Promise<{ contact: CrmContact; source: CrmContactsSource }> {
  const wanted = String(id || "").trim();
  if (!wanted) {
    throw new ContactHygieneWriteError("Contact id is required", 400);
  }
  return wrapCrmDb("public.nte_contacts", "SELECT, INSERT, UPDATE", async function () {

  const sql = asSql(getContactsSql());
  const resolved = await resolveContactsTable(sql);
  const map = mapContactColumns(resolved.columns);
  const rel = quoteRelation(resolved.schema, resolved.table);
  const source = sourceOf(
    resolved.schema,
    resolved.table,
    resolved.columns,
    map,
    resolved.contactTables,
    resolved.usedMasterName
  );

  const sets: string[] = [];
  const params: unknown[] = [];

  if (Object.prototype.hasOwnProperty.call(patch, "contactType")) {
    if (!map.contactType) {
      throw new ContactHygieneWriteError("public.nte_contacts is missing contact_type", 503);
    }
    params.push(patch.contactType);
    sets.push(quoteIdent(map.contactType) + " = $" + params.length);
  }
  if (Object.prototype.hasOwnProperty.call(patch, "isPrimaryEmail")) {
    if (!map.isPrimaryEmail) {
      throw new ContactHygieneWriteError("public.nte_contacts is missing is_primary_email", 503);
    }
    params.push(patch.isPrimaryEmail);
    sets.push(quoteIdent(map.isPrimaryEmail) + " = $" + params.length);
  }
  if (Object.prototype.hasOwnProperty.call(patch, "dontSendMassMail")) {
    if (!map.dontSendMassMail) {
      throw new ContactHygieneWriteError("public.nte_contacts is missing dont_send_mass_mail", 503);
    }
    params.push(patch.dontSendMassMail);
    sets.push(quoteIdent(map.dontSendMassMail) + " = $" + params.length);
  }
  if (!sets.length) {
    throw new ContactHygieneWriteError(
      "No hygiene fields to update (contactType, isPrimaryEmail, dontSendMassMail)",
      400
    );
  }

  const tenantOpts = {
    tenantId: String((opts && opts.tenantId) || ""),
    companyTag: opts && opts.companyTag,
  };
  const where = contactWhereSql(map, wanted, params.length + 1, tenantOpts);
  if (!where) {
    throw new ContactHygieneWriteError("Contact id is required", 400);
  }

  const found = await execSql(
    sql,
    contactSelectSql(rel, resolved.columns) +
      " WHERE " +
      contactWhereSql(map, wanted, 1, tenantOpts)!.sql +
      " LIMIT 2",
    where.params
  );
  if (!found[0]) {
    throw new ContactHygieneWriteError("Contact not found", 404);
  }
  if (found[1]) {
    throw new ContactHygieneWriteError("Contact id matched multiple rows", 409);
  }

  const join = await resolveCustomerAccountJoin(sql);
  const execParams = params.concat(where.params);
  const rows = await execSql(
    sql,
    wrapWithAccountName(
      "UPDATE " +
        rel +
        " SET " +
        sets.join(", ") +
        " WHERE " +
        where.sql +
        " " +
        contactReturningSql(resolved.columns),
      map,
      join,
      "cte",
      undefined,
      {
        tenantId: String((opts && opts.tenantId) || ""),
        companyTag: opts && opts.companyTag,
        params: execParams,
      }
    ),
    execParams
  );
  if (!rows[0]) {
    throw new ContactHygieneWriteError("Contact not found", 404);
  }
  return {
    contact: await withOverrides(opts && opts.tenantId, shapeContact(rows[0], map)),
    source: source,
  };
  }, { inform: true });
}

export const CONTACT_PROFILE_WRITE_PUBLIC = "Failed to save contact details";

/** Override-write failures: setup keeps a thrown TODO prefix; everything else is generic. */
export function rethrowContactProfileWrite(e: unknown): never {
  const msg = e && typeof e === "object" && "message" in e ? String((e as Error).message) : String(e || "");
  if (isCrmSchemaSetupError(e) || isCrmSetupMessage(msg)) {
    throw new Error(contactOverrideSetupError(e));
  }
  throw new Error(CONTACT_PROFILE_WRITE_PUBLIC);
}

export async function updateCrmContact(
  id: string,
  patch: { hygiene?: CrmContactHygienePatch; profile?: CrmContactProfilePatch },
  opts: { tenantId: string; companyTag?: string | null; actorId?: string | null }
): Promise<{ contact: CrmContact; source: CrmContactsSource }> {
  const wanted = String(id || "").trim();
  if (!wanted) {
    throw new ContactHygieneWriteError("Contact id is required", 400);
  }
  const tenantId = String(opts.tenantId || "").trim();
  if (!tenantId) {
    throw new ContactHygieneWriteError("tenant is required", 400);
  }
  if (!patch.hygiene && !patch.profile) {
    throw new ContactHygieneWriteError(
      "No contact fields to update (email, phone, title, contactType, isPrimaryEmail, dontSendMassMail)",
      400
    );
  }

  let result: { contact: CrmContact; source: CrmContactsSource } | null = null;
  if (patch.hygiene) {
    result = await updateCrmContactHygiene(wanted, patch.hygiene, {
      tenantId: tenantId,
      companyTag: opts.companyTag,
    });
  } else {
    result = await loadCrmContact(wanted, { tenantId: tenantId, companyTag: opts.companyTag });
  }
  if (!result) {
    throw new ContactHygieneWriteError("Contact not found", 404);
  }

  if (patch.profile) {
    try {
      await upsertContactOverride({
        tenantId: tenantId,
        contactId: result.contact.id,
        patch: patch.profile,
        actorId: opts.actorId,
      });
    } catch (e: unknown) {
      rethrowContactProfileWrite(e);
    }
    const reloaded = await loadCrmContact(result.contact.id, {
      tenantId: tenantId,
      companyTag: opts.companyTag,
    });
    if (reloaded) result = reloaded;
  }

  return result;
}

function idDefaultSql(dataType: string, hasDefault: boolean): string | null {
  if (hasDefault) return null;
  const type = String(dataType || "").toLowerCase();
  if (type.indexOf("uuid") >= 0) return "gen_random_uuid()";
  if (type.indexOf("int") >= 0) return null;
  return "gen_random_uuid()::text";
}

function findColumn(columns: PgColumn[], aliases: string[]): PgColumn | null {
  const byNorm: Record<string, PgColumn> = {};
  for (let i = 0; i < columns.length; i++) {
    const key = normalizeIdent(columns[i].name);
    if (key && !byNorm[key]) byNorm[key] = columns[i];
  }
  for (let i = 0; i < aliases.length; i++) {
    const hit = byNorm[normalizeIdent(aliases[i])];
    if (hit) return hit;
  }
  return null;
}

/**
 * INSERT a contact into public.nte_contacts. Existing columns only.
 * Audit write is best-effort and must not fail the create.
 */
export async function createCrmContact(opts: {
  write: CrmContactCreate;
  tenantId?: string | null;
  companyTag?: string | null;
  actorId?: string | null;
  actorLabel?: string | null;
}): Promise<{ contact: CrmContact; source: CrmContactsSource }> {
  return wrapCrmDb("public.nte_contacts", "SELECT, INSERT, UPDATE", async function () {
  const sql = asSql(getContactsSql());
  const resolved = await resolveContactsTable(sql);
  const map = mapContactColumns(resolved.columns);
  const rel = quoteRelation(resolved.schema, resolved.table);
  const source = sourceOf(
    resolved.schema,
    resolved.table,
    resolved.columns,
    map,
    resolved.contactTables,
    resolved.usedMasterName
  );

  if (!map.name && !map.firstName && !map.lastName) {
    throw new ContactHygieneWriteError("public.nte_contacts is missing a name column", 503);
  }

  const insertCols: string[] = [];
  const values: string[] = [];
  const params: unknown[] = [];

  function addValue(col: string | undefined, value: unknown, skipEmpty = false) {
    if (!col) return;
    if (skipEmpty && (value == null || value === "")) return;
    insertCols.push(quoteIdent(col));
    params.push(value);
    values.push("$" + params.length);
  }

  if (map.id) {
    const idCol = findColumn(resolved.columns, [map.id]);
    const expr = idDefaultSql(idCol ? idCol.dataType : "", !!(idCol && idCol.hasDefault));
    if (expr) {
      insertCols.push(quoteIdent(map.id));
      values.push(expr);
    }
  }

  addValue(map.name, opts.write.name, true);
  addValue(map.firstName, opts.write.firstName, true);
  addValue(map.lastName, opts.write.lastName, true);
  addValue(map.email, opts.write.email, true);
  addValue(map.phone, opts.write.phone, true);
  addValue(map.title, opts.write.title, true);
  addValue(map.contactType, opts.write.contactType, true);
  addValue(map.nteCustomerId, opts.write.nteCustomerId, true);
  addValue(map.partyType, CRM_CONTACT_CUSTOMER_PARTY);
  addValue(map.tenantId, opts.tenantId, true);
  const actor = crmAuthenticatedActor({ userId: opts.actorId, username: opts.actorLabel });
  const actorCols: string[] = [];
  for (let i = 0; i < resolved.columns.length; i++) actorCols.push(resolved.columns[i].name);
  const actorWrites = crmRecordActorWrites(actorCols, actor);
  for (let i = 0; i < actorWrites.length; i++) {
    addValue(actorWrites[i].column, actorWrites[i].value, true);
  }
  if (map.isPrimaryEmail && opts.write.isPrimaryEmail != null) {
    addValue(map.isPrimaryEmail, opts.write.isPrimaryEmail);
  }
  if (map.dontSendMassMail) {
    addValue(map.dontSendMassMail, opts.write.dontSendMassMail);
  }

  const created = findColumn(resolved.columns, ["created_at", "createdon", "insert_date"]);
  if (created && !created.hasDefault) {
    insertCols.push(quoteIdent(created.name));
    values.push("NOW()");
  }

  if (!insertCols.length) {
    throw new ContactHygieneWriteError("No nte_contacts columns available to insert", 503);
  }

  const join = await resolveCustomerAccountJoin(sql);
  const rows = await execSql(
    sql,
    wrapWithAccountName(
      "INSERT INTO " +
        rel +
        " (" +
        insertCols.join(", ") +
        ") VALUES (" +
        values.join(", ") +
        ") " +
        contactReturningSql(resolved.columns),
      map,
      join,
      "cte",
      undefined,
      {
        tenantId: String(opts.tenantId || ""),
        companyTag: opts.companyTag,
        params: params,
      }
    ),
    params
  );
  if (!rows[0]) {
    throw new ContactHygieneWriteError("Failed to create contact", 500);
  }
  const contact = await withOverrides(opts.tenantId, shapeContact(rows[0], map));
  await writeCrmAuditEvent({
    tenantId: String(opts.tenantId || ""),
    actorId: actor.actorId,
    actorLabel: actor.actorLabel,
    eventType: CRM_CONTACT_CREATED_EVENT_TYPE,
    entityType: "contact",
    entityId: contact.id,
    entityHref: crmContactDetailHref(contact.id),
    summary: contact.name ? "Contact added: " + contact.name : "Contact added: " + contact.id,
    metadata: {
      contactId: contact.id,
      nteCustomerId: contact.nteCustomerId,
      name: contact.name,
      accountName: contact.accountName,
    },
  });
  return { contact: contact, source: source };
  }, { inform: true });
}

