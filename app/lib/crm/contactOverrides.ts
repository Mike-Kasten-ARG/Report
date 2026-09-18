/**
 * App-owned CRM contact email / phone / job-title overrides.
 * Lives on BI DATABASE_URL (WebAppData). Never ALTER NTE_*.
 * Reads prefer override when the column is non-null; else Inform / nte_contacts.
 */

import { getSql } from "../db";
import {
  isContactHygieneParseError,
  parseContactHygienePatch,
  type CrmContactHygienePatch,
} from "./contactHygiene";
import { likePattern } from "./contactsSource";

export type ContactOverrideTarget = {
  id: string;
  email: string;
  phone: string;
  title: string;
  emailSource?: ContactFieldSource;
  phoneSource?: ContactFieldSource;
  titleSource?: ContactFieldSource;
};

export const CRM_CONTACT_OVERRIDES_TABLE = "public.crm_contact_overrides";
export const CRM_CONTACT_OVERRIDES_SQL = "app/lib/crm/contactOverrides.sql";

export type ContactFieldSource = "override" | "inform";

export type CrmContactProfilePatch = {
  email?: string | null;
  phone?: string | null;
  title?: string | null;
};

export type CrmContactOverride = {
  contactId: string;
  email: string | null;
  phone: string | null;
  title: string | null;
};

export type CrmContactProfileParseError = { error: string };

export const CONTACT_OVERRIDE_SETUP_ERROR =
  "TODO(backend): create public.crm_contact_overrides as the database owner (see app/lib/crm/contactOverrides.sql), then GRANT SELECT/INSERT/UPDATE/DELETE to the app role.";

type EnsureState = "unknown" | "ok" | "missing";

let ensureState: EnsureState = "unknown";

function errorText(e: unknown): string {
  if (e && typeof e === "object" && "message" in e && (e as Error).message) {
    return String((e as Error).message);
  }
  return String(e == null ? "" : e);
}

function isPermissionError(e: unknown) {
  const msg = errorText(e).toLowerCase();
  return msg.indexOf("permission denied") >= 0 || msg.indexOf("42501") >= 0;
}

function isMissingRelation(e: unknown) {
  const msg = errorText(e).toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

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

function nullableText(value: unknown): string | null {
  if (value == null) return null;
  return String(value);
}

export function contactOverrideSetupError(e?: unknown) {
  const msg = errorText(e);
  if (msg.indexOf("TODO(backend)") === 0) return msg;
  return CONTACT_OVERRIDE_SETUP_ERROR + (msg ? " " + msg : "");
}

export function resetContactOverridesForTests() {
  ensureState = "unknown";
}

export function isContactProfileParseError(
  value: CrmContactProfilePatch | CrmContactProfileParseError
): value is CrmContactProfileParseError {
  return !!(value && typeof value === "object" && "error" in value);
}

export function parseOptionalProfileText(
  raw: unknown,
  field: "email" | "phone" | "title"
): { value: string | null; error?: string } {
  if (raw == null) return { value: null };
  const next = String(raw).trim();
  if (field === "email") {
    if (next && (next.indexOf("@") < 1 || next.length > 254)) {
      return { value: null, error: "email must be a valid email address" };
    }
  }
  if (field === "phone" && next.length > 64) {
    return { value: null, error: "phone is too long" };
  }
  if (field === "title" && next.length > 200) {
    return { value: null, error: "title is too long" };
  }
  return { value: next };
}

/**
 * Partial PATCH for email / phone / job title.
 * Omit a field to leave the override unchanged. null or "" clears that override
 * (reads fall back to Inform). jobTitle is accepted as an alias for title.
 */
export function parseContactProfilePatch(
  body: unknown
): CrmContactProfilePatch | CrmContactProfileParseError {
  const row = asRecord(body);
  if (!row) return { error: "JSON body is required" };

  const patch: CrmContactProfilePatch = {};
  let any = false;

  if (hasOwn(row, ["email"])) {
    const parsed = parseOptionalProfileText(firstPresent(row, ["email"]), "email");
    if (parsed.error) return { error: parsed.error };
    patch.email = parsed.value;
    any = true;
  }
  if (hasOwn(row, ["phone", "phoneNumber", "phone_number"])) {
    const parsed = parseOptionalProfileText(
      firstPresent(row, ["phone", "phoneNumber", "phone_number"]),
      "phone"
    );
    if (parsed.error) return { error: parsed.error };
    patch.phone = parsed.value;
    any = true;
  }
  if (hasOwn(row, ["title", "jobTitle", "job_title"])) {
    const parsed = parseOptionalProfileText(
      firstPresent(row, ["title", "jobTitle", "job_title"]),
      "title"
    );
    if (parsed.error) return { error: parsed.error };
    patch.title = parsed.value;
    any = true;
  }

  if (!any) return { error: "No profile fields to update (email, phone, title)" };
  return patch;
}

export function applyOverrideToContact<T extends ContactOverrideTarget>(
  contact: T,
  row: CrmContactOverride | null | undefined
): T {
  const next: T = {
    ...contact,
    emailSource: "inform",
    phoneSource: "inform",
    titleSource: "inform",
  };
  if (!row) return next;
  if (row.email != null) {
    next.email = text(row.email);
    next.emailSource = "override";
  }
  if (row.phone != null) {
    next.phone = text(row.phone);
    next.phoneSource = "override";
  }
  if (row.title != null) {
    next.title = text(row.title);
    next.titleSource = "override";
  }
  return next;
}

export function mergeOverrideRow(
  current: CrmContactOverride | null,
  contactId: string,
  patch: CrmContactProfilePatch
): CrmContactOverride {
  const next: CrmContactOverride = {
    contactId: contactId,
    email: current ? current.email : null,
    phone: current ? current.phone : null,
    title: current ? current.title : null,
  };
  if (Object.prototype.hasOwnProperty.call(patch, "email")) {
    next.email = patch.email == null || patch.email === "" ? null : patch.email;
  }
  if (Object.prototype.hasOwnProperty.call(patch, "phone")) {
    next.phone = patch.phone == null || patch.phone === "" ? null : patch.phone;
  }
  if (Object.prototype.hasOwnProperty.call(patch, "title")) {
    next.title = patch.title == null || patch.title === "" ? null : patch.title;
  }
  return next;
}

export function overrideRowIsEmpty(row: CrmContactOverride): boolean {
  return row.email == null && row.phone == null && row.title == null;
}

export async function ensureContactOverridesSchema(): Promise<boolean> {
  if (ensureState === "ok") return true;
  if (ensureState === "missing") return false;
  const sql = getSql();
  try {
    await sql`SELECT 1 FROM public.crm_contact_overrides LIMIT 0`;
    ensureState = "ok";
    return true;
  } catch (probeErr: unknown) {
    if (isPermissionError(probeErr) && !isMissingRelation(probeErr)) {
      ensureState = "missing";
      return false;
    }
    if (!isMissingRelation(probeErr) && !isPermissionError(probeErr)) {
      throw probeErr;
    }
  }
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS public.crm_contact_overrides (
        tenant_id text NOT NULL,
        contact_id text NOT NULL,
        email text,
        phone text,
        title text,
        updated_at timestamptz NOT NULL DEFAULT now(),
        updated_by text,
        PRIMARY KEY (tenant_id, contact_id)
      )
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS crm_contact_overrides_contact_idx
        ON public.crm_contact_overrides (contact_id)
    `;
    ensureState = "ok";
    return true;
  } catch (e: unknown) {
    if (isPermissionError(e)) {
      ensureState = "missing";
      return false;
    }
    throw e;
  }
}

export async function loadContactOverrides(
  tenantId: string,
  contactIds: string[]
): Promise<Map<string, CrmContactOverride>> {
  const found = new Map<string, CrmContactOverride>();
  const tenant = text(tenantId);
  const ids: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < contactIds.length; i++) {
    const id = text(contactIds[i]);
    if (!id || seen[id]) continue;
    seen[id] = true;
    ids.push(id);
  }
  if (!tenant || !ids.length) return found;
  const ok = await ensureContactOverridesSchema().catch(function () {
    return false;
  });
  if (!ok) return found;
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT contact_id, email, phone, title
      FROM public.crm_contact_overrides
      WHERE tenant_id = ${tenant}
        AND contact_id = ANY(${ids})
    `;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] as Record<string, unknown>;
      const contactId = text(row.contact_id);
      if (!contactId) continue;
      found.set(contactId, {
        contactId: contactId,
        email: nullableText(row.email),
        phone: nullableText(row.phone),
        title: nullableText(row.title),
      });
    }
  } catch {
    return found;
  }
  return found;
}

export async function applyContactOverrides<T extends ContactOverrideTarget>(
  tenantId: string,
  contacts: T[]
): Promise<T[]> {
  if (!contacts.length) return contacts;
  const ids = contacts.map(function (contact) {
    return contact.id;
  });
  const overrides = await loadContactOverrides(tenantId, ids);
  return contacts.map(function (contact) {
    return applyOverrideToContact(contact, overrides.get(contact.id) || null);
  });
}

export async function findOverrideContactIds(
  tenantId: string,
  filters: { email?: string; q?: string }
): Promise<string[]> {
  const tenant = text(tenantId);
  const email = text(filters.email);
  const q = text(filters.q);
  if (!tenant || (!email && !q)) return [];
  const ok = await ensureContactOverridesSchema().catch(function () {
    return false;
  });
  if (!ok) return [];
  const sql = getSql();
  try {
    if (email) {
      const rows = await sql`
        SELECT contact_id
        FROM public.crm_contact_overrides
        WHERE tenant_id = ${tenant}
          AND COALESCE(email, '') ILIKE ${likePattern(email)} ESCAPE '\\'
        LIMIT 200
      `;
      return rows
        .map(function (row) {
          return text((row as Record<string, unknown>).contact_id);
        })
        .filter(Boolean);
    }
    const rows = await sql`
      SELECT contact_id
      FROM public.crm_contact_overrides
      WHERE tenant_id = ${tenant}
        AND (
          COALESCE(email, '') ILIKE ${likePattern(q)} ESCAPE '\\'
          OR COALESCE(phone, '') ILIKE ${likePattern(q)} ESCAPE '\\'
          OR COALESCE(title, '') ILIKE ${likePattern(q)} ESCAPE '\\'
        )
      LIMIT 200
    `;
    return rows
      .map(function (row) {
        return text((row as Record<string, unknown>).contact_id);
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

export async function upsertContactOverride(opts: {
  tenantId: string;
  contactId: string;
  patch: CrmContactProfilePatch;
  actorId?: string | null;
}): Promise<CrmContactOverride> {
  const tenant = text(opts.tenantId);
  const contactId = text(opts.contactId);
  if (!tenant) {
    throw new Error(contactOverrideSetupError(new Error("tenant is required")));
  }
  if (!contactId) {
    throw new Error("Contact id is required");
  }
  const ok = await ensureContactOverridesSchema();
  if (!ok) {
    throw new Error(contactOverrideSetupError());
  }
  const existing = await loadContactOverrides(tenant, [contactId]);
  const merged = mergeOverrideRow(existing.get(contactId) || null, contactId, opts.patch);
  const sql = getSql();
  const actor = text(opts.actorId) || null;
  try {
    if (overrideRowIsEmpty(merged)) {
      await sql`
        DELETE FROM public.crm_contact_overrides
        WHERE tenant_id = ${tenant} AND contact_id = ${contactId}
      `;
      return merged;
    }
    await sql`
      INSERT INTO public.crm_contact_overrides (
        tenant_id, contact_id, email, phone, title, updated_at, updated_by
      ) VALUES (
        ${tenant}, ${contactId}, ${merged.email}, ${merged.phone}, ${merged.title}, now(), ${actor}
      )
      ON CONFLICT (tenant_id, contact_id) DO UPDATE SET
        email = EXCLUDED.email,
        phone = EXCLUDED.phone,
        title = EXCLUDED.title,
        updated_at = now(),
        updated_by = EXCLUDED.updated_by
    `;
    return merged;
  } catch (e: unknown) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(contactOverrideSetupError(e));
    }
    throw e;
  }
}

export function profilePatchFromBody(
  body: unknown
): CrmContactProfilePatch | CrmContactProfileParseError | null {
  const row = asRecord(body);
  if (!row) return { error: "JSON body is required" };
  if (!hasOwn(row, ["email", "phone", "phoneNumber", "phone_number", "title", "jobTitle", "job_title"])) {
    return null;
  }
  return parseContactProfilePatch(body);
}

export type CrmContactWritePatch = {
  hygiene?: CrmContactHygienePatch;
  profile?: CrmContactProfilePatch;
};

export function parseContactWritePatch(
  body: unknown
): CrmContactWritePatch | CrmContactProfileParseError {
  const row = asRecord(body);
  if (!row) return { error: "JSON body is required" };

  let hygiene: CrmContactHygienePatch | undefined;
  if (
    hasOwn(row, [
      "contactType",
      "contact_type",
      "isPrimaryEmail",
      "is_primary_email",
      "primaryEmail",
      "primary_email",
      "dontSendMassMail",
      "dont_send_mass_mail",
    ])
  ) {
    const parsed = parseContactHygienePatch(body);
    if (isContactHygieneParseError(parsed)) return parsed;
    hygiene = parsed;
  }

  const profile = profilePatchFromBody(body);
  if (profile && isContactProfileParseError(profile)) return profile;

  if (!hygiene && !profile) {
    return {
      error:
        "No contact fields to update (email, phone, title, contactType, isPrimaryEmail, dontSendMassMail)",
    };
  }
  return { hygiene: hygiene, profile: profile || undefined };
}

export function isContactWriteParseError(
  value: CrmContactWritePatch | CrmContactProfileParseError
): value is CrmContactProfileParseError {
  return !!(value && typeof value === "object" && "error" in value);
}
