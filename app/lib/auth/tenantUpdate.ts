/**
 * Master-only name / slug / zero-footprint company_tag update.
 * Check + rename run in one transaction: lock the tenant row, uniqueness
 * (including deleted tenants), COUNT probes, UPDATE, audit.
 * Never writes NTE_*. Optional tables use to_regclass.
 */

import { getSql } from "../db";
import { AUDIT_ACTIONS } from "../audit/actions";
import {
  allTagFootprintProbeSql,
  TAG_KEYED_TABLES,
  countTagRowsSql,
  toRegclassSelectSql,
} from "../tenants/tagKeyedTables";
import {
  parseUpdateTenantInput,
  TENANT_SLUG_TAKEN,
  TENANT_TAG_HAS_DATA,
  TENANT_TAG_TAKEN,
  tenantsWriteSetupError,
} from "./tenantMaster";
import { getManagedTenant, tenantsWritePrivileges, toManagedTenant, type ManagedTenant } from "./tenantStore";

export const TENANT_TAG_LOCKED = TENANT_TAG_HAS_DATA;

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

function isPermissionError(e: unknown) {
  const msg = String(e && typeof e === "object" && "message" in e ? (e as { message?: string }).message : e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isUniqueViolation(e: unknown) {
  const rec = e && typeof e === "object" ? (e as { code?: unknown; message?: unknown }) : null;
  if (rec && String(rec.code || "") === "23505") return true;
  const msg = String(rec && rec.message ? rec.message : e || "").toLowerCase();
  return msg.indexOf("duplicate") >= 0 || msg.indexOf("unique") >= 0;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function sqlLit(value: string): string {
  return "'" + String(value).replace(/'/g, "''") + "'";
}

function mapTxError(e: unknown): Error {
  const msg = String(e && typeof e === "object" && "message" in e ? (e as { message?: string }).message : e || "");
  if (isPermissionError(e)) return new Error(tenantsWriteSetupError(e));
  if (isUniqueViolation(e)) return new Error("A tenant with that company tag or slug already exists");
  if (msg.indexOf("TENANT_NOT_FOUND") >= 0) return new Error("Tenant not found");
  if (msg.indexOf("TAG_TAKEN") >= 0) return new Error(TENANT_TAG_TAKEN);
  if (msg.indexOf("SLUG_TAKEN") >= 0) return new Error(TENANT_SLUG_TAKEN);
  if (msg.indexOf("TAG_HAS_DATA:") >= 0 || msg.indexOf("TAG_LOOKUP_FAILED") >= 0) {
    return new Error(TENANT_TAG_HAS_DATA);
  }
  return e instanceof Error ? e : new Error("Failed to update tenant");
}

export function buildTenantIdentityUpdateSql(opts: {
  tenantId: string;
  name: string;
  slug: string;
  companyTag: string;
  actorUserId?: string | null;
  actorUsername?: string | null;
}): string {
  const id = str(opts.tenantId);
  if (!isUuid(id)) throw new Error("tenantId is required");
  const name = str(opts.name);
  const slug = str(opts.slug);
  const companyTag = str(opts.companyTag);
  const actorUsername = str(opts.actorUsername);
  const actorUserId = str(opts.actorUserId);
  const actorUuidSql = actorUserId && isUuid(actorUserId) ? sqlLit(actorUserId) + "::uuid" : "NULL";
  return (
    "DO $tenant_update$\n" +
    "DECLARE\n" +
    "  v_id uuid := " +
    sqlLit(id) +
    "::uuid;\n" +
    "  v_new_name text := " +
    sqlLit(name) +
    ";\n" +
    "  v_new_slug text := " +
    sqlLit(slug) +
    ";\n" +
    "  v_new_tag text := " +
    sqlLit(companyTag) +
    ";\n" +
    "  v_old_name text;\n" +
    "  v_old_slug text;\n" +
    "  v_old_tag text;\n" +
    "  v_old_active boolean;\n" +
    "  v_rel regclass;\n" +
    "  v_n bigint;\n" +
    "BEGIN\n" +
    "  SELECT name, slug, company_tag, active\n" +
    "    INTO v_old_name, v_old_slug, v_old_tag, v_old_active\n" +
    "  FROM public.tenants\n" +
    "  WHERE id = v_id\n" +
    "    AND deleted_at IS NULL\n" +
    "  FOR UPDATE;\n" +
    "  IF NOT FOUND THEN\n" +
    "    RAISE EXCEPTION 'TENANT_NOT_FOUND';\n" +
    "  END IF;\n" +
    "  IF LOWER(TRIM(v_new_tag)) IS DISTINCT FROM LOWER(TRIM(v_old_tag)) THEN\n" +
    "    IF EXISTS (\n" +
    "      SELECT 1 FROM public.tenants\n" +
    "      WHERE LOWER(TRIM(company_tag)) = LOWER(TRIM(v_new_tag))\n" +
    "        AND id <> v_id\n" +
    "    ) THEN\n" +
    "      RAISE EXCEPTION 'TAG_TAKEN';\n" +
    "    END IF;\n" +
    allTagFootprintProbeSql() +
    "  END IF;\n" +
    "  IF LOWER(TRIM(v_new_slug)) IS DISTINCT FROM LOWER(TRIM(COALESCE(v_old_slug, ''))) THEN\n" +
    "    IF EXISTS (\n" +
    "      SELECT 1 FROM public.tenants\n" +
    "      WHERE LOWER(TRIM(slug)) = LOWER(TRIM(v_new_slug))\n" +
    "        AND id <> v_id\n" +
    "    ) THEN\n" +
    "      RAISE EXCEPTION 'SLUG_TAKEN';\n" +
    "    END IF;\n" +
    "  END IF;\n" +
    "  UPDATE public.tenants\n" +
    "  SET name = v_new_name, slug = v_new_slug, company_tag = v_new_tag\n" +
    "  WHERE id = v_id\n" +
    "    AND deleted_at IS NULL;\n" +
    "  INSERT INTO public.audit_events (\n" +
    "    tenant_id, actor_user_id, actor_username, action, entity_type, entity_id,\n" +
    "    summary, before_json, after_json\n" +
    "  ) VALUES (\n" +
    "    v_id,\n" +
    "    " +
    actorUuidSql +
    ",\n" +
    "    " +
    sqlLit(actorUsername) +
    ",\n" +
    "    " +
    sqlLit(AUDIT_ACTIONS.TENANT_UPDATE) +
    ",\n" +
    "    'tenant',\n" +
    "    v_id::text,\n" +
    "    'Updated tenant ' || COALESCE(v_old_name, v_old_tag) || ' → ' || v_new_name,\n" +
    "    jsonb_build_object('name', v_old_name, 'slug', v_old_slug, 'companyTag', v_old_tag),\n" +
    "    jsonb_build_object('name', v_new_name, 'slug', v_new_slug, 'companyTag', v_new_tag)\n" +
    "  );\n" +
    "END\n" +
    "$tenant_update$;"
  );
}

function rawQuery(sql: ReturnType<typeof getSql>, text: string) {
  const q = sql as unknown as {
    query?: (s: string, p?: unknown[]) => unknown;
    unsafe?: (s: string) => unknown;
  } & ((s: string, p?: unknown[]) => unknown);
  if (typeof q.query === "function") return q.query(text);
  if (typeof q.unsafe === "function") return q.unsafe(text);
  return q(text);
}

export type TagFootprint = {
  empty: boolean;
  tables: string[];
};

function countFromRow(row: { n?: unknown } | null | undefined): number | null {
  if (!row || row.n == null) return null;
  const n = Number(row.n);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

export async function probeTagKeyedFootprint(companyTag: string): Promise<TagFootprint> {
  const tag = str(companyTag);
  if (!tag) return { empty: true, tables: [] };
  const sql = getSql();
  const presentRows = (await rawQuery(sql, toRegclassSelectSql())) as Record<string, unknown>[];
  const present = presentRows && presentRows[0] ? presentRows[0] : {};
  const hits: string[] = [];
  for (let i = 0; i < TAG_KEYED_TABLES.length; i++) {
    const row = TAG_KEYED_TABLES[i];
    if (!present[row.table]) continue;
    let found: Array<{ n?: unknown }>;
    try {
      found = (await rawQuery(sql, countTagRowsSql(row).replace("$1", sqlLit(tag)))) as Array<{ n?: unknown }>;
    } catch {
      throw new Error(TENANT_TAG_HAS_DATA);
    }
    const n = countFromRow(found && found[0]);
    if (n == null) throw new Error(TENANT_TAG_HAS_DATA);
    if (n !== 0) hits.push(row.table);
  }
  return { empty: hits.length === 0, tables: hits };
}

export async function updateManagedTenantIdentity(
  tenantId: string,
  input: { name?: unknown; slug?: unknown; companyTag?: unknown },
  actor?: { actorUserId?: string | null; actorUsername?: string | null }
): Promise<ManagedTenant> {
  const id = str(tenantId);
  if (!id) throw new Error("tenantId is required");
  const priv = await tenantsWritePrivileges();
  if (!priv.canUpdate) throw new Error(tenantsWriteSetupError());
  const existing = await getManagedTenant(id);
  if (!existing) throw new Error("Tenant not found");
  const parsed = parseUpdateTenantInput({
    name: input.name != null ? input.name : existing.name,
    slug: input.slug != null ? input.slug : existing.slug,
    companyTag: input.companyTag != null ? input.companyTag : existing.company_tag,
  });
  const nextName = parsed.name || existing.name;
  const nextSlug = parsed.slug || existing.slug || existing.company_tag;
  const nextTag = parsed.companyTag || existing.company_tag;
  const sql = getSql();
  if (typeof (sql as { transaction?: unknown }).transaction !== "function") {
    throw new Error("sql.transaction is required");
  }
  const doSql = buildTenantIdentityUpdateSql({
    tenantId: id,
    name: nextName,
    slug: nextSlug,
    companyTag: nextTag,
    actorUserId: actor && actor.actorUserId,
    actorUsername: actor && actor.actorUsername,
  });
  try {
    await (sql as { transaction: (q: unknown[]) => Promise<unknown> }).transaction([
      rawQuery(sql, doSql),
      sql`
        SELECT * FROM public.tenants
        WHERE id = ${id}::uuid
          AND deleted_at IS NULL
        LIMIT 1
      `,
    ]);
  } catch (e: unknown) {
    throw mapTxError(e);
  }
  const next = await getManagedTenant(id);
  if (!next) throw new Error("Tenant not found");
  return toManagedTenant(next);
}
