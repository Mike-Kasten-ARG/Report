/**
 * CRM B3 — contact type + email hygiene on public.nte_contacts.
 *
 * Schema lock (Hermes / CRM_DATABASE_URL): existing columns only. No ALTER, no side table.
 *   contact_type         text null     → JSON contactType  (AP | Buyer | Remit | Other)
 *   is_primary_email     boolean null  → JSON isPrimaryEmail
 *   dont_send_mass_mail  boolean NOT NULL default false → JSON dontSendMassMail
 *   email                text          → JSON email (owned by Contacts GET; do not rename)
 *   party_type           text          → JSON partyType (customer | vendor). CRM list/Near me keep customer only.
 *
 * Collections can import these helpers later for mass-mail / remit targeting.
 */

export const CRM_CONTACT_TYPES = ["AP", "Buyer", "Remit", "Other"] as const;
export type CrmContactType = (typeof CRM_CONTACT_TYPES)[number];

export const CRM_CONTACT_HYGIENE_JSON_FIELDS = {
  contactType: "contactType",
  isPrimaryEmail: "isPrimaryEmail",
  dontSendMassMail: "dontSendMassMail",
} as const;

export type CrmContactHygiene = {
  contactType: CrmContactType | null;
  isPrimaryEmail: boolean | null;
  dontSendMassMail: boolean;
};

export type CrmContactHygienePatch = {
  contactType?: CrmContactType | null;
  isPrimaryEmail?: boolean | null;
  dontSendMassMail?: boolean;
};

export type CrmContactHygieneParseError = {
  error: string;
};

const TYPE_BY_NORM: Record<string, CrmContactType> = {
  ap: "AP",
  buyer: "Buyer",
  remit: "Remit",
  other: "Other",
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function isCrmContactType(value: unknown): value is CrmContactType {
  return CRM_CONTACT_TYPES.indexOf(value as CrmContactType) >= 0;
}

export function parseContactType(value: unknown): CrmContactType | null {
  if (value == null) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  const hit = TYPE_BY_NORM[raw.toLowerCase()];
  return hit || null;
}

export function parseOptionalBoolean(value: unknown): boolean | null {
  if (value == null) return null;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (value === 1) return true;
    if (value === 0) return false;
    return null;
  }
  const raw = String(value).trim().toLowerCase();
  if (!raw) return null;
  if (raw === "true" || raw === "t" || raw === "yes" || raw === "y" || raw === "1") return true;
  if (raw === "false" || raw === "f" || raw === "no" || raw === "n" || raw === "0") return false;
  return null;
}

export function parseDontSendMassMail(value: unknown): boolean {
  const parsed = parseOptionalBoolean(value);
  return parsed === true;
}

export function hygieneFromRow(row: Record<string, unknown> | null | undefined): CrmContactHygiene {
  const source = row || {};
  return {
    contactType: parseContactType(firstPresent(source, ["contactType", "contact_type"])),
    isPrimaryEmail: parseOptionalBoolean(
      firstPresent(source, ["isPrimaryEmail", "is_primary_email", "primaryEmail", "primary_email"])
    ),
    dontSendMassMail: parseDontSendMassMail(
      firstPresent(source, ["dontSendMassMail", "dont_send_mass_mail"])
    ),
  };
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

function hasOwn(row: Record<string, unknown>, keys: string[]): boolean {
  for (let i = 0; i < keys.length; i++) {
    if (Object.prototype.hasOwnProperty.call(row, keys[i])) return true;
  }
  const wanted = keys.map(function (key) {
    return key.toLowerCase();
  });
  const names = Object.keys(row);
  for (let i = 0; i < names.length; i++) {
    if (wanted.indexOf(names[i].toLowerCase()) >= 0) return true;
  }
  return false;
}

/**
 * Partial PATCH body. Canonical JSON fields win; snake_case and primaryEmail are accepted.
 * Omit a field to leave it unchanged. contactType: null or "" clears the column.
 */
export function parseContactHygienePatch(
  body: unknown
): CrmContactHygienePatch | CrmContactHygieneParseError {
  const row = asRecord(body);
  if (!row) return { error: "JSON body is required" };

  const patch: CrmContactHygienePatch = {};
  let any = false;

  if (hasOwn(row, ["contactType", "contact_type"])) {
    const raw = firstPresent(row, ["contactType", "contact_type"]);
    if (raw == null || String(raw).trim() === "") {
      patch.contactType = null;
    } else {
      const parsed = parseContactType(raw);
      if (!parsed) {
        return { error: "contactType must be AP, Buyer, Remit, or Other" };
      }
      patch.contactType = parsed;
    }
    any = true;
  }

  if (hasOwn(row, ["isPrimaryEmail", "is_primary_email", "primaryEmail", "primary_email"])) {
    const raw = firstPresent(row, ["isPrimaryEmail", "is_primary_email", "primaryEmail", "primary_email"]);
    if (raw == null || String(raw).trim() === "") {
      patch.isPrimaryEmail = null;
    } else {
      const parsed = parseOptionalBoolean(raw);
      if (parsed == null) {
        return { error: "isPrimaryEmail must be a boolean" };
      }
      patch.isPrimaryEmail = parsed;
    }
    any = true;
  }

  if (hasOwn(row, ["dontSendMassMail", "dont_send_mass_mail"])) {
    const raw = firstPresent(row, ["dontSendMassMail", "dont_send_mass_mail"]);
    const parsed = parseOptionalBoolean(raw);
    if (parsed == null) {
      return { error: "dontSendMassMail must be a boolean" };
    }
    patch.dontSendMassMail = parsed;
    any = true;
  }

  if (!any) {
    return { error: "No hygiene fields to update (contactType, isPrimaryEmail, dontSendMassMail)" };
  }
  return patch;
}

export function isContactHygieneParseError(
  value: CrmContactHygienePatch | CrmContactHygieneParseError
): value is CrmContactHygieneParseError {
  return !!(value && typeof value === "object" && "error" in value);
}

/** Collections later: skip contacts flagged dont_send_mass_mail or missing email. */
export function contactAllowsMassMail(contact: {
  email?: string | null;
  dontSendMassMail?: boolean | null;
}): boolean {
  const email = String(contact.email == null ? "" : contact.email).trim();
  return !!email && contact.dontSendMassMail !== true;
}

export function contactHygieneJson(hygiene: CrmContactHygiene): CrmContactHygiene {
  return {
    contactType: hygiene.contactType,
    isPrimaryEmail: hygiene.isPrimaryEmail,
    dontSendMassMail: hygiene.dontSendMassMail,
  };
}
