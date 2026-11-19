/**
 * Master Tenant screen helpers. public.tenants is the sign-in catalog.
 * nte_* tenant_id is company_tag text and is not a login tenant until a row exists here.
 */

import { todoSetupMessage } from "./setupHttpCopy";

const TAG_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/;

export const TENANTS_WRITE_GRANT_SQL =
  "GRANT SELECT, INSERT, UPDATE ON public.tenants TO authenticator;";

export const TENANTS_WRITE_SETUP_TODO =
  "TODO(backend): the app role can only SELECT public.tenants. As neondb_owner run: " + TENANTS_WRITE_GRANT_SQL;

export const TENANTS_WRITE_SETUP_PUBLIC =
  "Tenant setup is incomplete. Ask the database owner to grant the app role.";

export function tenantsWriteSetupError(e?: unknown) {
  const msg = e && typeof e === "object" && "message" in e ? String((e as { message?: string }).message) : "";
  return todoSetupMessage(msg, TENANTS_WRITE_SETUP_TODO);
}

export function normalizeCompanyTag(value: unknown): string {
  return String(value == null ? "" : value)
    .replace(/[\s\u00a0]+/g, "")
    .toLowerCase();
}

export function normalizeTenantName(value: unknown): string {
  return String(value == null ? "" : value).replace(/\s+/g, " ").trim();
}

export function slugFromCompanyTag(companyTag: string): string {
  return normalizeCompanyTag(companyTag);
}

export type ParsedCreateTenant = {
  name: string;
  companyTag: string;
  slug: string;
};

export function parseCreateTenantInput(input: { name?: unknown; companyTag?: unknown; slug?: unknown }): ParsedCreateTenant {
  const companyTag = normalizeCompanyTag(input.companyTag);
  if (!companyTag) throw new Error("Company tag is required and must match this company's id (for example mg).");
  if (!TAG_RE.test(companyTag)) {
    throw new Error("Company tag must be 1–32 letters, numbers, underscore, or hyphen (no spaces).");
  }
  const name = normalizeTenantName(input.name) || companyTag.toUpperCase();
  if (!name) throw new Error("Name is required");
  if (name.length > 80) throw new Error("Name must be 80 characters or fewer");
  const slugRaw = input.slug == null || String(input.slug).trim() === "" ? companyTag : String(input.slug);
  const slug = slugFromCompanyTag(slugRaw);
  if (!slug || !TAG_RE.test(slug)) throw new Error("Slug must be 1–32 letters, numbers, underscore, or hyphen.");
  return { name: name, companyTag: companyTag, slug: slug };
}

export type ParsedUpdateTenant = {
  name: string;
};

/** Edit display name only. Company tag is the nte_* identity and stays immutable. */
export function parseUpdateTenantInput(input: { name?: unknown }): ParsedUpdateTenant {
  const name = normalizeTenantName(input.name);
  if (!name) throw new Error("Name is required");
  if (name.length > 80) throw new Error("Name must be 80 characters or fewer");
  return { name: name };
}

export type UnmappedNteTag = {
  companyTag: string;
  rows: number;
  tables: string[];
};

export function mergeUnmappedNteTags(
  mappedTags: string[],
  hits: { table: string; tag: string; rows: number }[]
): UnmappedNteTag[] {
  const mapped: Record<string, boolean> = {};
  for (let i = 0; i < mappedTags.length; i++) {
    const tag = normalizeCompanyTag(mappedTags[i]);
    if (tag) mapped[tag] = true;
  }
  const byTag: Record<string, UnmappedNteTag> = {};
  for (let i = 0; i < hits.length; i++) {
    const tag = normalizeCompanyTag(hits[i].tag);
    if (!tag || !TAG_RE.test(tag) || mapped[tag]) continue;
    if (!byTag[tag]) {
      byTag[tag] = { companyTag: tag, rows: 0, tables: [] };
    }
    byTag[tag].rows += hits[i].rows;
    if (byTag[tag].tables.indexOf(hits[i].table) < 0) byTag[tag].tables.push(hits[i].table);
  }
  const out: UnmappedNteTag[] = [];
  const keys = Object.keys(byTag);
  keys.sort();
  for (let i = 0; i < keys.length; i++) out.push(byTag[keys[i]]);
  return out;
}
