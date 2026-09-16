import { getContactsSql } from "./contactsDb";
import {
  CONTACTS_ALIAS_NORM,
  CONTACTS_SEARCHED_RELATIONS,
  CONTACTS_TABLE_SCHEMA,
  contactDisplayName,
  decodeCompositeContactId,
  encodeCompositeContactId,
  formatContactTableName,
  likePattern,
  mapContactColumns,
  pickContactsMasterTable,
  quoteIdent,
  quoteRelation,
  type ContactColumnMap,
  type ContactTableHit,
  type PgColumn,
} from "./contactsSource";
import { crmAccountHref } from "./routes";

/** B2 contact row. B3 fields (contactType, primaryEmail, dontSendMassMail) are Coder 3 after LIVE. */
export type CrmContact = {
  id: string;
  partyType: string;
  contactType: string;
  name: string;
  firstName: string;
  lastName: string;
  email: string;
  primaryEmail: string;
  phone: string;
  title: string;
  dontSendMassMail: string;
  nteCustomerId: string;
  informCustomerId: string;
  accountHref: string | null;
  fields: Record<string, string>;
};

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

function pick(row: Record<string, unknown>, column?: string): string {
  if (!column) return "";
  if (Object.prototype.hasOwnProperty.call(row, column)) {
    return cellText(row[column]);
  }
  const wanted = column.toLowerCase();
  const keys = Object.keys(row);
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === wanted) return cellText(row[keys[i]]);
  }
  return "";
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
  const firstName = pick(row, map.firstName);
  const lastName = pick(row, map.lastName);
  const named = pick(row, map.name);
  const email = pick(row, map.email);
  const primaryEmail = pick(row, map.primaryEmail) || email;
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
  return {
    id: id,
    partyType: pick(row, map.partyType),
    contactType: pick(row, map.contactType),
    name: name,
    firstName: firstName,
    lastName: lastName,
    email: email,
    primaryEmail: primaryEmail,
    phone: pick(row, map.phone),
    title: pick(row, map.title),
    dontSendMassMail: pick(row, map.dontSendMassMail),
    nteCustomerId: nteCustomerId,
    informCustomerId: pick(row, map.informCustomerId),
    accountHref: crmAccountHref(nteCustomerId),
    fields: rawFields(row),
  };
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

async function resolveContactsTable(sql: NeonSql): Promise<{
  schema: string;
  table: string;
  columns: PgColumn[];
  contactTables: ContactTableHit[];
  usedMasterName: boolean;
}> {
  const contactTables = await listPublicContactTables(sql);
  const picked = pickContactsMasterTable(contactTables);
  if (!picked) {
    throw missingMasterError(contactTables);
  }
  const schema = picked.schema;
  const table = picked.name;
  const cols = await execSql(
    sql,
    `SELECT table_schema, table_name, column_name, data_type
     FROM information_schema.columns
     WHERE table_schema = $1 AND table_name = $2
     ORDER BY ordinal_position`,
    [schema, table]
  );
  const columns: PgColumn[] = [];
  for (let i = 0; i < cols.length; i++) {
    const name = cellText(cols[i].column_name);
    if (!name) continue;
    columns.push({
      schema: cellText(cols[i].table_schema) || schema,
      table: cellText(cols[i].table_name) || table,
      name: name,
      dataType: cellText(cols[i].data_type),
    });
  }
  if (!columns.length) {
    throw new Error(
      formatContactTableName(picked) + " exists on CRM_DATABASE_URL but has no columns."
    );
  }
  return {
    schema: schema,
    table: table,
    columns: columns,
    contactTables: contactTables,
    usedMasterName: picked.name.replace(/[^A-Za-z0-9]/g, "").toLowerCase() === CONTACTS_ALIAS_NORM,
  };
}

function orIlike(columns: string[], paramIndex: number): string {
  const parts: string[] = [];
  for (let i = 0; i < columns.length; i++) {
    parts.push("COALESCE(" + quoteIdent(columns[i]) + "::text, '') ILIKE $" + paramIndex + " ESCAPE '\\'");
  }
  return parts.length ? "(" + parts.join(" OR ") + ")" : "TRUE";
}

function buildFilterSql(
  map: ContactColumnMap,
  filters: { partyType: string; name: string; email: string; q: string; nteCustomerId: string }
): { sql: string; params: unknown[] } {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (filters.partyType && map.partyType) {
    params.push(filters.partyType);
    clauses.push("lower(COALESCE(" + quoteIdent(map.partyType) + "::text, '')) = lower($" + params.length + ")");
  }

  if (filters.name) {
    const nameCols = [map.name, map.firstName, map.lastName].filter(Boolean) as string[];
    if (nameCols.length) {
      params.push(likePattern(filters.name));
      clauses.push(orIlike(nameCols, params.length));
    }
  }

  if (filters.email && map.email) {
    params.push(likePattern(filters.email));
    clauses.push(orIlike([map.email], params.length));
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
    if (qCols.length) {
      params.push(likePattern(filters.q));
      clauses.push(orIlike(qCols, params.length));
    }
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
  name: string;
  email: string;
  q: string;
  nteCustomerId: string;
  page: number;
  pageSize: number;
}): Promise<CrmContactsPage> {
  const sql = asSql(getContactsSql());
  const resolved = await resolveContactsTable(sql);
  const map = mapContactColumns(resolved.columns);
  const rel = quoteRelation(resolved.schema, resolved.table);
  const where = buildFilterSql(map, filters);
  const offset = (filters.page - 1) * filters.pageSize;

  const countRows = await execSql(sql,
    "SELECT COUNT(*)::int AS n FROM " + rel + " WHERE " + where.sql,
    where.params
  );
  const total = Number(countRows[0] && countRows[0].n ? countRows[0].n : 0);

  const listParams = where.params.concat([filters.pageSize, offset]);
  const rows = await execSql(
    sql,
    "SELECT * FROM " +
      rel +
      " WHERE " +
      where.sql +
      " ORDER BY " +
      orderSql(map) +
      " LIMIT $" +
      (where.params.length + 1) +
      " OFFSET $" +
      (where.params.length + 2),
    listParams
  );

  const contacts: CrmContact[] = [];
  for (let i = 0; i < rows.length; i++) {
    contacts.push(shapeContact(rows[i], map));
  }

  let partyTypes: string[] = [];
  if (map.partyType) {
    const typeRows = await execSql(
      sql,
      "SELECT DISTINCT TRIM(" +
        quoteIdent(map.partyType) +
        "::text) AS party_type FROM " +
        rel +
        " WHERE NULLIF(TRIM(" +
        quoteIdent(map.partyType) +
        "::text), '') IS NOT NULL ORDER BY 1 LIMIT 80"
    );
    for (let i = 0; i < typeRows.length; i++) {
      const label = cellText(typeRows[i].party_type);
      if (label) partyTypes.push(label);
    }
  }

  return {
    contacts: contacts,
    total: total,
    page: filters.page,
    pageSize: filters.pageSize,
    partyTypes: partyTypes,
    source: sourceOf(
      resolved.schema,
      resolved.table,
      resolved.columns,
      map,
      resolved.contactTables,
      resolved.usedMasterName
    ),
  };
}

export async function loadCrmContact(id: string): Promise<{ contact: CrmContact; source: CrmContactsSource } | null> {
  const wanted = String(id || "").trim();
  if (!wanted) return null;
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

  if (map.id) {
    const rows = await execSql(
      sql,
      "SELECT * FROM " + rel + " WHERE TRIM(" + quoteIdent(map.id) + "::text) = $1 LIMIT 2",
      [wanted]
    );
    if (rows[0]) {
      return { contact: shapeContact(rows[0], map), source: source };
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
      const rows = await execSql(
        sql,
        "SELECT * FROM " + rel + " WHERE " + clauses.join(" AND ") + " LIMIT 2",
        params
      );
      if (rows[0]) return { contact: shapeContact(rows[0], map), source: source };
    }
  }

  return null;
}
