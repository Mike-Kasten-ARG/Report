/**
 * Master-only name / slug / zero-footprint company_tag update.
 * Check + rename run in one parameterized transaction: lock the tenant row,
 * uniqueness (including deleted tenants), COUNT re-check, UPDATE, audit.
 * User values are always bound — never interpolated into SQL.
 * Never writes NTE_*. Optional tables use to_regclass, then COUNT only.
 */

import { getSql } from "../db";
import { AUDIT_ACTIONS } from "../audit/actions";
import {
  TAG_KEYED_TABLES,
  countTagRowsForLockedSql,
  countTagRowsSql,
  toRegclassSelectSql,
  type TagKeyedTable,
} from "../tenants/tagKeyedTables";
import {
  parseCompanyTagInput,
  parseSlugInput,
  parseUpdateTenantInput,
  slugUnchanged,
  TENANT_SLUG_TAKEN,
  TENANT_TAG_HAS_DATA,
  TENANT_TAG_TAKEN,
  tenantsWriteSetupError,
} from "./tenantMaster";
import { getManagedTenant, tenantsWritePrivileges, toManagedTenant, type ManagedTenant } from "./tenantStore";

export const TENANT_TAG_LOCKED = TENANT_TAG_HAS_DATA;

export type TenantIdentityActor = {
  actorUserId?: string | null;
  actorUsername?: string | null;
  request?: Request;
  ip?: string | null;
  userAgent?: string | null;
};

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

function requestMeta(request?: Request) {
  if (!request) return { ip: null as string | null, userAgent: null as string | null };
  const forwarded = request.headers.get("x-forwarded-for") || "";
  const first = forwarded.split(",")[0] ? forwarded.split(",")[0].trim() : "";
  const ip = first || request.headers.get("x-real-ip") || request.headers.get("cf-connecting-ip") || null;
  const userAgent = request.headers.get("user-agent") || null;
  return { ip: ip, userAgent: userAgent };
}

function mapTxError(e: unknown): Error {
  const msg = String(e && typeof e === "object" && "message" in e ? (e as { message?: string }).message : e || "");
  if (msg.indexOf("TENANT_NOT_FOUND") >= 0) return new Error("Tenant not found");
  if (msg.indexOf("TAG_TAKEN") >= 0) return new Error(TENANT_TAG_TAKEN);
  if (msg.indexOf("SLUG_TAKEN") >= 0) return new Error(TENANT_SLUG_TAKEN);
  if (
    msg.indexOf("TAG_HAS_DATA") >= 0 ||
    msg.indexOf("TAG_LOOKUP_FAILED") >= 0 ||
    msg.indexOf("does not exist") >= 0 ||
    msg.indexOf("undefined column") >= 0 ||
    msg.indexOf("undefined table") >= 0
  ) {
    return new Error(TENANT_TAG_HAS_DATA);
  }
  if (isPermissionError(e)) return new Error(tenantsWriteSetupError(e));
  if (isUniqueViolation(e)) return new Error("A tenant with that company tag or slug already exists");
  return e instanceof Error ? e : new Error("Failed to update tenant");
}

function rawQuery(sql: ReturnType<typeof getSql>, text: string, params?: unknown[]) {
  const q = sql as unknown as {
    query?: (s: string, p?: unknown[]) => unknown;
    unsafe?: (s: string, p?: unknown[]) => unknown;
  } & ((s: string, p?: unknown[]) => unknown);
  if (typeof q.query === "function") return q.query(text, params);
  if (typeof q.unsafe === "function") return q.unsafe(text, params);
  return q(text, params);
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

function presentTablesFromRow(present: Record<string, unknown>): TagKeyedTable[] {
  const out: TagKeyedTable[] = [];
  for (let i = 0; i < TAG_KEYED_TABLES.length; i++) {
    const row = TAG_KEYED_TABLES[i];
    if (present[row.table]) out.push(row);
  }
  return out;
}

/**
 * Parameterized identity UPDATE + audit.
 * $1 tenant id, $2 slugChanging, $3 slug, $4 tagChanging, $5 tag, $6 name,
 * $7 actor user id, $8 actor username, $9 action, $10 after jsonb,
 * $11 ip, $12 user agent, $13 nameChanging.
 * Table identifiers come only from the TAG_KEYED_TABLES whitelist.
 */
export function buildTenantIdentityUpdateQuery(opts: {
  tenantId: string;
  name: string;
  slug: string;
  companyTag: string;
  slugChanging: boolean;
  tagChanging: boolean;
  nameChanging?: boolean;
  actorUserId?: string | null;
  actorUsername?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  presentTables?: TagKeyedTable[];
}): { text: string; values: unknown[] } {
  const id = str(opts.tenantId);
  if (!isUuid(id)) throw new Error("tenantId is required");
  const tables = opts.presentTables || [];
  let countsCte = "SELECT 0::bigint AS _empty";
  let hasDataPred = "FALSE";
  if (opts.tagChanging && tables.length) {
    const cols: string[] = [];
    const preds: string[] = [];
    for (let i = 0; i < tables.length; i++) {
      cols.push(countTagRowsForLockedSql(tables[i]));
      preds.push("COALESCE((SELECT " + tables[i].table + " FROM tag_counts), -1) <> 0");
    }
    countsCte = "SELECT\n    " + cols.join(",\n    ");
    hasDataPred = preds.join("\n      OR ");
  }

  const text = [
    "WITH locked AS (",
    "  SELECT id, name, slug, company_tag, active",
    "  FROM public.tenants",
    "  WHERE id = $1::uuid",
    "    AND deleted_at IS NULL",
    "  FOR UPDATE",
    "),",
    "slug_taken AS (",
    "  SELECT 1",
    "  FROM public.tenants t",
    "  CROSS JOIN locked",
    "  WHERE $2::boolean",
    "    AND t.id <> locked.id",
    "    AND LOWER(TRIM(t.slug)) = LOWER(TRIM($3::text))",
    "),",
    "tag_taken AS (",
    "  SELECT 1",
    "  FROM public.tenants t",
    "  CROSS JOIN locked",
    "  WHERE $4::boolean",
    "    AND t.id <> locked.id",
    "    AND LOWER(TRIM(t.company_tag)) = LOWER(TRIM($5::text))",
    "),",
    "tag_counts AS (",
    "  " + countsCte,
    "),",
    "ready AS (",
    "  SELECT locked.*,",
    "    CASE",
    "      WHEN $4::boolean AND EXISTS (SELECT 1 FROM tag_taken) THEN 'TAG_TAKEN'",
    "      WHEN $2::boolean AND EXISTS (SELECT 1 FROM slug_taken) THEN 'SLUG_TAKEN'",
    "      WHEN $4::boolean AND (" + hasDataPred + ") THEN 'TAG_HAS_DATA'",
    "      ELSE NULL",
    "    END AS err",
    "  FROM locked",
    "),",
    "upd AS (",
    "  UPDATE public.tenants t",
    "  SET name = CASE WHEN $13::boolean THEN $6::text ELSE t.name END,",
    "      slug = CASE WHEN $2::boolean THEN $3::text ELSE t.slug END,",
    "      company_tag = CASE WHEN $4::boolean THEN $5::text ELSE t.company_tag END",
    "  FROM ready",
    "  WHERE t.id = ready.id",
    "    AND t.deleted_at IS NULL",
    "    AND ready.err IS NULL",
    "  RETURNING t.id, t.name, t.slug, t.company_tag, t.active",
    "),",
    "aud AS (",
    "  INSERT INTO public.audit_events (",
    "    tenant_id, actor_user_id, actor_username, action, entity_type, entity_id,",
    "    summary, before_json, after_json, ip, user_agent",
    "  )",
    "  SELECT",
    "    upd.id,",
    "    $7::uuid,",
    "    $8::text,",
    "    $9::text,",
    "    'tenant',",
    "    upd.id::text,",
    "    'Updated tenant ' || COALESCE((SELECT name FROM locked), (SELECT company_tag FROM locked), '') || ' → ' || upd.name,",
    "    jsonb_build_object(",
    "      'name', (SELECT name FROM locked),",
    "      'slug', (SELECT slug FROM locked),",
    "      'companyTag', (SELECT company_tag FROM locked)",
    "    ),",
    "    jsonb_build_object('name', upd.name, 'slug', upd.slug, 'companyTag', upd.company_tag),",
    "    $11::text,",
    "    $12::text",
    "  FROM upd",
    "  RETURNING 1",
    ")",
    "SELECT",
    "  CASE",
    "    WHEN NOT EXISTS (SELECT 1 FROM locked) THEN 'TENANT_NOT_FOUND'",
    "    WHEN (SELECT err FROM ready LIMIT 1) IS NOT NULL THEN (SELECT err FROM ready LIMIT 1)",
    "    WHEN EXISTS (SELECT 1 FROM upd) THEN 'ok'",
    "    ELSE 'TENANT_NOT_FOUND'",
    "  END AS status,",
    "  (SELECT COUNT(*)::int FROM aud) AS audit_n,",
    "  (SELECT id FROM upd) AS id,",
    "  (SELECT name FROM upd) AS name,",
    "  (SELECT slug FROM upd) AS slug,",
    "  (SELECT company_tag FROM upd) AS company_tag",
  ].join("\n");

  const actorUserId = opts.actorUserId && isUuid(str(opts.actorUserId)) ? str(opts.actorUserId) : null;
  const afterJson = JSON.stringify({
    name: opts.name,
    slug: opts.slug,
    companyTag: opts.companyTag,
  });
  return {
    text: text,
    values: [
      id,
      !!opts.slugChanging,
      opts.slug,
      !!opts.tagChanging,
      opts.companyTag,
      opts.name,
      actorUserId,
      str(opts.actorUsername),
      AUDIT_ACTIONS.TENANT_UPDATE,
      afterJson,
      opts.ip || null,
      opts.userAgent || null,
      !!opts.nameChanging,
    ],
  };
}

/** @deprecated Use buildTenantIdentityUpdateQuery. Kept as the SQL text for tests. */
export function buildTenantIdentityUpdateSql(opts: {
  tenantId: string;
  name: string;
  slug: string;
  companyTag: string;
  actorUserId?: string | null;
  actorUsername?: string | null;
  slugChanging?: boolean;
  tagChanging?: boolean;
  nameChanging?: boolean;
  presentTables?: TagKeyedTable[];
  ip?: string | null;
  userAgent?: string | null;
}): string {
  return buildTenantIdentityUpdateQuery({
    tenantId: opts.tenantId,
    name: opts.name,
    slug: opts.slug,
    companyTag: opts.companyTag,
    slugChanging: opts.slugChanging !== false,
    tagChanging: opts.tagChanging !== false,
    nameChanging: opts.nameChanging !== false,
    actorUserId: opts.actorUserId,
    actorUsername: opts.actorUsername,
    presentTables: opts.presentTables || TAG_KEYED_TABLES,
    ip: opts.ip,
    userAgent: opts.userAgent,
  }).text;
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
      found = (await rawQuery(sql, countTagRowsSql(row), [tag])) as Array<{ n?: unknown }>;
    } catch {
      throw new Error(TENANT_TAG_HAS_DATA);
    }
    const n = countFromRow(found && found[0]);
    if (n == null) throw new Error(TENANT_TAG_HAS_DATA);
    if (n !== 0) hits.push(row.table);
  }
  return { empty: hits.length === 0, tables: hits };
}

async function loadPresentTagTables(sql: ReturnType<typeof getSql>): Promise<TagKeyedTable[]> {
  try {
    const presentRows = (await rawQuery(sql, toRegclassSelectSql())) as Record<string, unknown>[];
    const present = presentRows && presentRows[0] ? presentRows[0] : {};
    return presentTablesFromRow(present);
  } catch {
    throw new Error(TENANT_TAG_HAS_DATA);
  }
}

export async function updateManagedTenantIdentity(
  tenantId: string,
  input: { name?: unknown; slug?: unknown; companyTag?: unknown },
  actor?: TenantIdentityActor
): Promise<ManagedTenant> {
  const id = str(tenantId);
  if (!id) throw new Error("tenantId is required");
  const priv = await tenantsWritePrivileges();
  if (!priv.canUpdate) throw new Error(tenantsWriteSetupError());
  const existing = await getManagedTenant(id);
  if (!existing) throw new Error("Tenant not found");

  const parsed = parseUpdateTenantInput({
    name: input.name != null ? input.name : existing.name,
    slug: slugUnchanged(input.slug, existing.slug) ? undefined : input.slug,
    companyTag: input.companyTag != null ? input.companyTag : existing.company_tag,
  });
  const nextName = parsed.name || existing.name;
  const nextSlug = slugUnchanged(input.slug, existing.slug)
    ? existing.slug || existing.company_tag
    : parsed.slug || parseSlugInput(input.slug);
  const nextTag =
    input.companyTag == null || String(input.companyTag).trim() === ""
      ? existing.company_tag
      : parsed.companyTag || parseCompanyTagInput(input.companyTag);

  const nameChanging = nextName !== existing.name;
  const slugChanging = nextSlug !== (existing.slug || "");
  const tagChanging = nextTag.toLowerCase() !== String(existing.company_tag || "").toLowerCase();

  const sql = getSql();
  if (typeof (sql as { transaction?: unknown }).transaction !== "function") {
    throw new Error("sql.transaction is required");
  }

  let presentTables: TagKeyedTable[] = [];
  if (tagChanging) {
    presentTables = await loadPresentTagTables(sql);
  }

  const meta = requestMeta(actor && actor.request);
  const query = buildTenantIdentityUpdateQuery({
    tenantId: id,
    name: nextName,
    slug: nextSlug,
    companyTag: nextTag,
    slugChanging: slugChanging,
    tagChanging: tagChanging,
    nameChanging: nameChanging,
    actorUserId: actor && actor.actorUserId,
    actorUsername: actor && actor.actorUsername,
    ip: (actor && actor.ip) || meta.ip,
    userAgent: (actor && actor.userAgent) || meta.userAgent,
    presentTables: presentTables,
  });

  let rows: Array<{ status?: unknown }>;
  try {
    const txn = await (sql as { transaction: (q: unknown[]) => Promise<unknown> }).transaction([
      rawQuery(sql, query.text, query.values),
    ]);
    const first = Array.isArray(txn) ? txn[0] : txn;
    rows = (Array.isArray(first) ? first : []) as Array<{ status?: unknown }>;
  } catch (e: unknown) {
    throw mapTxError(e);
  }
  const status = str(rows && rows[0] ? rows[0].status : "");
  if (status && status !== "ok") throw mapTxError(new Error(status));
  if (!status) throw new Error("Failed to update tenant");

  const next = await getManagedTenant(id);
  if (!next) throw new Error("Tenant not found");
  return toManagedTenant(next);
}
