import {
  polishCompanyName,
  polishEmail,
  polishJobTitle,
  polishPersonName,
  polishPhone,
  polishPlace,
} from "../format/quality";
import { hygieneFromRow, type CrmContactHygienePatch } from "./contactHygiene";
import type { CrmContactProfilePatch } from "./contactOverrides";
import type { CrmContact, CrmContactsPage } from "./contacts";
import type { GeoPoint } from "./geo";
import { CRM_CONTACTS_API, crmContactsApiHref } from "./routes";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export function normalizeCrmContact(value: unknown): CrmContact | null {
  const row = asRecord(value);
  if (!row) return null;
  const id = text(row.id);
  if (!id) return null;
  const fields = asRecord(row.fields) || {};
  const fieldText: Record<string, string> = {};
  const keys = Object.keys(fields);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const next = text(fields[key]);
    if (next) fieldText[key] = next;
  }
  const hygiene = hygieneFromRow(row);
  const contact: CrmContact = {
    id: id,
    partyType: text(row.partyType),
    contactType: hygiene.contactType,
    isPrimaryEmail: hygiene.isPrimaryEmail,
    dontSendMassMail: hygiene.dontSendMassMail,
    name: polishPersonName(row.name) || text(row.name) || id,
    firstName: polishPersonName(row.firstName),
    lastName: polishPersonName(row.lastName),
    email: polishEmail(row.email),
    phone: polishPhone(row.phone),
    title: polishJobTitle(row.title),
    emailSource: text(row.emailSource) === "override" ? "override" : "inform",
    phoneSource: text(row.phoneSource) === "override" ? "override" : "inform",
    titleSource: text(row.titleSource) === "override" ? "override" : "inform",
    nteCustomerId: text(row.nteCustomerId),
    accountName: polishCompanyName(row.accountName || row.account_name),
    informCustomerId: text(row.informCustomerId),
    accountHref: text(row.accountHref) || null,
    fields: fieldText,
  };
  const geoLabel = polishPlace(row.geoLabel || row.geo_label);
  const geoSource = text(row.geoSource) || text(row.geo_source);
  const distanceRaw = row.distanceMiles != null ? row.distanceMiles : row.distance_miles;
  const distanceMiles = distanceRaw == null || distanceRaw === "" ? NaN : Number(distanceRaw);
  if (geoLabel) contact.geoLabel = geoLabel;
  if (geoSource) contact.geoSource = geoSource;
  if (Number.isFinite(distanceMiles)) contact.distanceMiles = distanceMiles;
  return contact;
}

export async function fetchCrmContacts(
  filters: {
    partyType?: string;
    contactType?: string;
    name?: string;
    email?: string;
    q?: string;
    nteCustomerId?: string;
    page?: number;
    pageSize?: number;
    lite?: boolean;
    meta?: boolean;
    origin?: GeoPoint | null;
  },
  fetcher: typeof fetch = fetch
): Promise<CrmContactsPage & { error?: string; status: number }> {
  const params = new URLSearchParams();
  if (filters.partyType) params.set("party_type", filters.partyType);
  if (filters.contactType) params.set("contactType", filters.contactType);
  if (filters.name) params.set("name", filters.name);
  if (filters.email) params.set("email", filters.email);
  if (filters.q) params.set("q", filters.q);
  if (filters.nteCustomerId) params.set("nteCustomerId", filters.nteCustomerId);
  if (filters.page) params.set("page", String(filters.page));
  if (filters.pageSize) params.set("pageSize", String(filters.pageSize));
  if (filters.lite) params.set("lite", "1");
  if (filters.meta) params.set("meta", "1");
  if (filters.origin) {
    params.set("sort", "near");
    params.set("lat", String(filters.origin.lat));
    params.set("lng", String(filters.origin.lng));
  }
  const qs = params.toString();
  const res = await fetcher(CRM_CONTACTS_API + (qs ? "?" + qs : ""));
  const body = await res.json().catch(function () {
    return {};
  });
  const record = asRecord(body) || {};
  const rows = Array.isArray(record.contacts) ? record.contacts : [];
  const contacts: CrmContact[] = [];
  for (let i = 0; i < rows.length; i++) {
    const contact = normalizeCrmContact(rows[i]);
    if (contact) contacts.push(contact);
  }
  const source = asRecord(record.source);
  return {
    contacts: contacts,
    total: Number(record.total || 0),
    page: Number(record.page || filters.page || 1),
    pageSize: Number(record.pageSize || filters.pageSize || 50),
    partyTypes: Array.isArray(record.partyTypes)
      ? record.partyTypes.map(function (value) {
          return text(value);
        }).filter(Boolean)
      : [],
    source: {
      env: "CRM_DATABASE_URL",
      table: text(source && source.table) || "public.nte_contacts",
      columns: source && Array.isArray(source.columns) ? source.columns.map(function (value) {
        return text(value);
      }).filter(Boolean) : [],
      mapped: ((source && asRecord(source.mapped)) || {}) as CrmContactsPage["source"]["mapped"],
      contactTables: source && Array.isArray(source.contactTables)
        ? source.contactTables.map(function (value) {
            return text(value);
          }).filter(Boolean)
        : [],
      usedMasterName: !!(source && source.usedMasterName),
    },
    lite: !!record.lite || !!filters.lite,
    meta: !!record.meta || !!filters.meta,
    truncated: !!record.truncated,
    sort: text(record.sort) === "near" ? "near" : "name",
    error: text(record.error) || (res.ok ? "" : "Failed to load contacts"),
    status: res.status,
  };
}

export async function fetchCrmContact(
  id: string,
  fetcher: typeof fetch = fetch
): Promise<{ contact: CrmContact | null; error?: string; status: number }> {
  const res = await fetcher(crmContactsApiHref(id));
  const body = await res.json().catch(function () {
    return {};
  });
  const record = asRecord(body) || {};
  return {
    contact: normalizeCrmContact(record.contact),
    error: text(record.error) || (res.ok ? "" : "Failed to load contact"),
    status: res.status,
  };
}

export async function createCrmContact(
  input: {
    name: string;
    email?: string;
    phone?: string;
    title?: string;
    contactType?: string | null;
    nteCustomerId?: string;
    isPrimaryEmail?: boolean | null;
    dontSendMassMail?: boolean;
  },
  fetcher: typeof fetch = fetch
): Promise<{ contact: CrmContact | null; error?: string; status: number }> {
  const res = await fetcher(CRM_CONTACTS_API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const body = await res.json().catch(function () {
    return {};
  });
  const record = asRecord(body) || {};
  return {
    contact: normalizeCrmContact(record.contact),
    error: text(record.error) || (res.ok ? "" : "Failed to create contact"),
    status: res.status,
  };
}

export async function patchCrmContact(
  id: string,
  patch: CrmContactHygienePatch & CrmContactProfilePatch,
  fetcher: typeof fetch = fetch
): Promise<{ contact: CrmContact | null; error?: string; status: number }> {
  const res = await fetcher(crmContactsApiHref(id), {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  const body = await res.json().catch(function () {
    return {};
  });
  const record = asRecord(body) || {};
  return {
    contact: normalizeCrmContact(record.contact),
    error: text(record.error) || (res.ok ? "" : "Failed to update contact"),
    status: res.status,
  };
}
