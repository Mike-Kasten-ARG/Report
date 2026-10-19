import { getSql } from "../db";
import { tenantDisplayLabel } from "./tenantFilter";
import {
  mergeUnmappedNteTags,
  parseCreateTenantInput,
  parseUpdateTenantInput,
  tenantsWriteSetupError,
  type UnmappedNteTag,
} from "./tenantMaster";
import type { TenantRow } from "./users";
import { defaultFlagsForCompanyTag, setTenantProductAccess } from "./productAccessStore";

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

function boolish(value: unknown) {
  if (value === true || value === 1) return true;
  const s = str(value).toLowerCase();
  return s === "t" || s === "true" || s === "1" || s === "yes" || s === "y";
}

function isPermissionError(e: unknown) {
  const msg = String(e && typeof e === "object" && "message" in e ? (e as { message?: string }).message : e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: unknown) {
  const msg = String(e && typeof e === "object" && "message" in e ? (e as { message?: string }).message : e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

function mapTenant(row: Record<string, unknown> | null | undefined): TenantRow | null {
  if (!row) return null;
  const id = str(row.id);
  const companyTag = str(row.company_tag);
  if (!id || !companyTag) return null;
  return {
    id: id,
    name: str(row.name) || companyTag,
    slug: str(row.slug) || null,
    company_tag: companyTag,
    active: row.active == null ? true : boolish(row.active),
  };
}

export type ManagedTenant = TenantRow & { displayLabel: string };

export function toManagedTenant(row: TenantRow): ManagedTenant {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    company_tag: row.company_tag,
    active: row.active,
    displayLabel: tenantDisplayLabel({ companyTag: row.company_tag, slug: row.slug, name: row.name }),
  };
}

export async function tenantsWritePrivileges() {
  const sql = getSql();
  const rows = await sql`
    SELECT
      has_table_privilege(current_user, 'public.tenants', 'INSERT') as can_insert,
      has_table_privilege(current_user, 'public.tenants', 'UPDATE') as can_update
  `;
  const row = (rows && rows[0]) as { can_insert?: unknown; can_update?: unknown } | undefined;
  return {
    canInsert: boolish(row && row.can_insert),
    canUpdate: boolish(row && row.can_update),
  };
}

export async function listManagedTenants(): Promise<ManagedTenant[]> {
  const sql = getSql();
  const rows = await sql`
    SELECT * FROM public.tenants
    WHERE deleted_at IS NULL
    ORDER BY name
  `;
  const out: ManagedTenant[] = [];
  for (let i = 0; i < rows.length; i++) {
    const tenant = mapTenant(rows[i] as Record<string, unknown>);
    if (tenant) out.push(toManagedTenant(tenant));
  }
  return out;
}

export async function getManagedTenant(tenantId: string): Promise<ManagedTenant | null> {
  const id = str(tenantId);
  if (!id) return null;
  const sql = getSql();
  const rows = await sql`
    SELECT * FROM public.tenants
    WHERE id = ${id}::uuid
      AND deleted_at IS NULL
    LIMIT 1
  `;
  const tenant = mapTenant(rows && rows[0] ? (rows[0] as Record<string, unknown>) : null);
  return tenant ? toManagedTenant(tenant) : null;
}

export async function updateManagedTenant(tenantId: string, input: { name?: unknown }) {
  const id = str(tenantId);
  if (!id) throw new Error("tenantId is required");
  const parsed = parseUpdateTenantInput(input);
  const priv = await tenantsWritePrivileges();
  if (!priv.canUpdate) throw new Error(tenantsWriteSetupError());
  const existing = await getManagedTenant(id);
  if (!existing) throw new Error("Tenant not found");
  const sql = getSql();
  try {
    await sql`
      UPDATE public.tenants
      SET name = ${parsed.name}
      WHERE id = ${id}::uuid
        AND deleted_at IS NULL
    `;
  } catch (e: unknown) {
    if (isPermissionError(e)) throw new Error(tenantsWriteSetupError(e));
    throw e;
  }
  const next = await getManagedTenant(id);
  if (!next) throw new Error("Tenant not found");
  return next;
}

export async function createManagedTenant(input: { name?: unknown; companyTag?: unknown; slug?: unknown }) {
  const parsed = parseCreateTenantInput(input);
  const priv = await tenantsWritePrivileges();
  if (!priv.canInsert) throw new Error(tenantsWriteSetupError());
  const sql = getSql();
  let rows: Record<string, unknown>[];
  try {
    rows = (await sql`
      INSERT INTO public.tenants (name, slug, company_tag, active)
      VALUES (${parsed.name}, ${parsed.slug}, ${parsed.companyTag}, TRUE)
      RETURNING *
    `) as Record<string, unknown>[];
  } catch (e: unknown) {
    if (isPermissionError(e)) throw new Error(tenantsWriteSetupError(e));
    const msg = String(e && typeof e === "object" && "message" in e ? (e as { message?: string }).message : "").toLowerCase();
    if (msg.indexOf("duplicate") >= 0 || msg.indexOf("unique") >= 0) {
      throw new Error("A tenant with that company tag or slug already exists");
    }
    throw e;
  }
  const tenant = mapTenant(rows && rows[0] ? (rows[0] as Record<string, unknown>) : null);
  if (!tenant) throw new Error("Failed to create tenant");
  try {
    await setTenantProductAccess(tenant.id, defaultFlagsForCompanyTag(tenant.company_tag));
  } catch {
    // Table may still need owner SQL. List/PATCH degrade to BI-only defaults.
  }
  return toManagedTenant(tenant);
}

export async function setManagedTenantActive(tenantId: string, active: boolean) {
  const id = str(tenantId);
  if (!id) throw new Error("tenantId is required");
  const priv = await tenantsWritePrivileges();
  if (!priv.canUpdate) throw new Error(tenantsWriteSetupError());
  const sql = getSql();
  const existingRows = await sql`
    SELECT * FROM public.tenants
    WHERE id = ${id}::uuid
      AND deleted_at IS NULL
    LIMIT 1
  `;
  const existing = mapTenant(existingRows && existingRows[0] ? (existingRows[0] as Record<string, unknown>) : null);
  if (!existing) throw new Error("Tenant not found");
  if (existing.active && !active) {
    const countRows = await sql`
      SELECT COUNT(*)::int as n
      FROM public.tenants
      WHERE active IS TRUE
        AND deleted_at IS NULL
        AND COALESCE(NULLIF(TRIM(company_tag), ''), '') <> ''
    `;
    const n = Number((countRows && countRows[0] && (countRows[0] as { n?: unknown }).n) || 0);
    if (n <= 1) throw new Error("Cannot deactivate the last active tenant");
  }
  try {
    await sql`
      UPDATE public.tenants
      SET active = ${!!active}
      WHERE id = ${id}::uuid
        AND deleted_at IS NULL
    `;
  } catch (e: unknown) {
    if (isPermissionError(e)) throw new Error(tenantsWriteSetupError(e));
    throw e;
  }
  const nextRows = await sql`
    SELECT * FROM public.tenants
    WHERE id = ${id}::uuid
      AND deleted_at IS NULL
    LIMIT 1
  `;
  const next = mapTenant(nextRows && nextRows[0] ? (nextRows[0] as Record<string, unknown>) : null);
  if (!next) throw new Error("Tenant not found");
  return toManagedTenant(next);
}

async function nteTagHits(table: "nte_gl_group" | "nte_glb" | "nte_customer") {
  const sql = getSql();
  try {
    const rows =
      table === "nte_gl_group"
        ? await sql`SELECT tenant_id::text as tag, COUNT(*)::int as n FROM public.nte_gl_group WHERE tenant_id IS NOT NULL GROUP BY 1`
        : table === "nte_glb"
          ? await sql`SELECT tenant_id::text as tag, COUNT(*)::int as n FROM public.nte_glb WHERE tenant_id IS NOT NULL GROUP BY 1`
          : await sql`SELECT tenant_id::text as tag, COUNT(*)::int as n FROM public.nte_customer WHERE tenant_id IS NOT NULL GROUP BY 1`;
    const hits: { table: string; tag: string; rows: number }[] = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] as { tag?: unknown; n?: unknown };
      hits.push({ table: table, tag: str(row.tag), rows: Number(row.n) || 0 });
    }
    return hits;
  } catch (e: unknown) {
    if (isMissingRelation(e) || isPermissionError(e)) return [];
    throw e;
  }
}

async function listMappedCompanyTags(): Promise<string[]> {
  const sql = getSql();
  const rows = await sql`
    SELECT company_tag
    FROM public.tenants
    WHERE COALESCE(NULLIF(TRIM(company_tag), ''), '') <> ''
  `;
  const out: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const tag = str((rows[i] as { company_tag?: unknown }).company_tag);
    if (tag) out.push(tag);
  }
  return out;
}

export async function listUnmappedNteCompanyTags(): Promise<UnmappedNteTag[]> {
  const mapped = await listMappedCompanyTags();
  const groupHits = await nteTagHits("nte_gl_group");
  const glbHits = await nteTagHits("nte_glb");
  const customerHits = await nteTagHits("nte_customer");
  return mergeUnmappedNteTags(mapped, groupHits.concat(glbHits, customerHits));
}
