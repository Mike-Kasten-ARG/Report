/**
 * POST /api/crm/contacts body. Existing nte_contacts columns only.
 */

import { parseContactType, parseDontSendMassMail, parseOptionalBoolean, type CrmContactType } from "./contactHygiene";
import { CRM_CONTACT_CUSTOMER_PARTY } from "./contactsSource";

export type CrmContactCreate = {
  name: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  title: string;
  contactType: CrmContactType | null;
  nteCustomerId: string;
  isPrimaryEmail: boolean | null;
  dontSendMassMail: boolean;
  partyType: string;
};

export type CrmContactCreateParseError = { error: string };

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function firstPresent(row: Record<string, unknown>, keys: string[]): unknown {
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (Object.prototype.hasOwnProperty.call(row, key) && row[key] !== undefined) {
      return row[key];
    }
  }
  const wanted = keys.map(function (key) {
    return key.toLowerCase();
  });
  const names = Object.keys(row);
  for (let i = 0; i < names.length; i++) {
    if (wanted.indexOf(names[i].toLowerCase()) >= 0) return row[names[i]];
  }
  return undefined;
}

export function splitContactName(name: string): { firstName: string; lastName: string } {
  const parts = text(name).split(/\s+/).filter(Boolean);
  if (!parts.length) return { firstName: "", lastName: "" };
  if (parts.length === 1) return { firstName: parts[0], lastName: "" };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

export function isContactCreateParseError(
  value: CrmContactCreate | CrmContactCreateParseError
): value is CrmContactCreateParseError {
  return !!(value && typeof value === "object" && "error" in value);
}

export function parseContactCreate(body: unknown): CrmContactCreate | CrmContactCreateParseError {
  const row = asRecord(body);
  if (!row) return { error: "JSON body is required" };

  const firstName = text(firstPresent(row, ["firstName", "first_name"]));
  const lastName = text(firstPresent(row, ["lastName", "last_name"]));
  const joined = (firstName + " " + lastName).trim();
  const name = text(firstPresent(row, ["name", "contactName", "fullName"])) || joined;
  if (!name) return { error: "name is required" };

  const split = splitContactName(name);
  const contactTypeRaw = firstPresent(row, ["contactType", "contact_type", "type"]);
  let contactType: CrmContactType | null = null;
  if (contactTypeRaw != null && text(contactTypeRaw)) {
    contactType = parseContactType(contactTypeRaw);
    if (!contactType) return { error: "contactType must be AP, Buyer, Remit, or Other" };
  }

  let isPrimaryEmail: boolean | null = null;
  const primaryRaw = firstPresent(row, ["isPrimaryEmail", "is_primary_email", "primaryEmail"]);
  if (primaryRaw != null && text(primaryRaw) !== "") {
    isPrimaryEmail = parseOptionalBoolean(primaryRaw);
    if (isPrimaryEmail == null) return { error: "isPrimaryEmail must be a boolean" };
  }

  return {
    name: name,
    firstName: firstName || split.firstName,
    lastName: lastName || split.lastName,
    email: text(firstPresent(row, ["email"])),
    phone: text(firstPresent(row, ["phone", "phoneNumber"])),
    title: text(firstPresent(row, ["title", "jobTitle"])),
    contactType: contactType,
    nteCustomerId: text(firstPresent(row, ["nteCustomerId", "nte_customer_id", "accountId"])),
    isPrimaryEmail: isPrimaryEmail,
    dontSendMassMail: parseDontSendMassMail(firstPresent(row, ["dontSendMassMail", "dont_send_mass_mail"])),
    partyType: CRM_CONTACT_CUSTOMER_PARTY,
  };
}
