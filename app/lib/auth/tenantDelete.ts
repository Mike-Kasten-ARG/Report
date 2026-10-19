/**
 * Master-only soft-delete for public.tenants.
 * Requires app/lib/tenants/schema.sql (deleted_at) to have been applied as owner.
 * Never ALTER / DELETE NTE_*. Row and warehouse data stay; memberships and
 * entitlements for this tenant are removed in one transaction.
 */

import { getSql } from "../db";
import { AUDIT_ACTIONS } from "../audit/actions";
import { tenantsWriteSetupError } from "./tenantMaster";
import {
  getManagedTenant,
  tenantsWritePrivileges,
  toManagedTenant,
  type ManagedTenant,
} from "./tenantStore";

export const TENANTS_DELETED_AT_SQL = "app/lib/tenants/schema.sql";

export const TENANTS_DELETED_AT_SETUP_ERROR =
  "TODO(backend): add public.tenants.deleted_at as neondb_owner (see " +
  TENANTS_DELETED_AT_SQL +
  ") before deploying Delete tenant. The app does not ALTER tenants at runtime.";

export const TENANT_CONFIRM_MISMATCH = "Confirm id does not match";
export const TENANT_CONFIRM_REQUIRED = "Confirm id is required";
export const TENANT_ALREADY_DELETED = "Tenant not found";
export const TENANT_DELETE_LAST_ACTIVE = "Cannot delete the last active tenant";

export type TenantDeleteCounts = {
  memberships: number;
  user_salesman_scope: number;
  crm_user_salesman: number;
  membership_tab_permissions: number;
  user_group_default_report: number;
  tenant_product_access: number;
  crm_user_access: number;
};

export type DeletedTenantResult = {
  tenant: ManagedTenant;
  counts: TenantDeleteCounts;
};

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

function isMissingDeletedAt(e: unknown) {
  const msg = String(e && typeof e === "object" && "message" in e ? (e as { message?: string }).message : e || "").toLowerCase();
  return msg.indexOf("deleted_at") >= 0 && (msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined column") >= 0);
}

function asCount(rows: unknown): number {
  const row = Array.isArray(rows) && rows[0] ? (rows[0] as { n?: unknown; count?: unknown }) : null;
  const n = Number(row && (row.n != null ? row.n : row && row.count));
  return Number.isFinite(n) ? n : 0;
}

export function parseTenantDeleteConfirm(body: Record<string, unknown> | null | undefined): string {
  const raw = body || {};
  return str(raw.confirmId != null ? raw.confirmId : raw.confirm != null ? raw.confirm : raw.confirmTag);
}

export function confirmMatchesTenant(
  confirmId: string,
  tenant: { id: string; company_tag?: string; companyTag?: string; slug?: string | null }
): boolean {
  const wanted = str(confirmId).toLowerCase();
  if (!wanted) return false;
  if (wanted === str(tenant.id).toLowerCase()) return true;
  const tag = str(tenant.company_tag != null ? tenant.company_tag : tenant.companyTag).toLowerCase();
  if (tag && wanted === tag) return true;
  const slug = str(tenant.slug).toLowerCase();
  if (slug && wanted === slug) return true;
  return false;
}

async function countOrZero(run: () => Promise<unknown>): Promise<number> {
  try {
    return asCount(await run());
  } catch (e: unknown) {
    if (isMissingRelation(e) || isPermissionError(e)) return 0;
    if (isMissingDeletedAt(e)) throw new Error(TENANTS_DELETED_AT_SETUP_ERROR);
    throw e;
  }
}

async function canWriteTable(run: () => Promise<unknown>): Promise<boolean> {
  try {
    await run();
    return true;
  } catch (e: unknown) {
    if (isMissingRelation(e) || isPermissionError(e)) return false;
    if (isMissingDeletedAt(e)) throw new Error(TENANTS_DELETED_AT_SETUP_ERROR);
    throw e;
  }
}

export async function deleteManagedTenant(opts: {
  tenantId: string;
  confirmId: string;
  actorUserId?: string | null;
  actorUsername?: string | null;
}): Promise<DeletedTenantResult> {
  const id = str(opts.tenantId);
  if (!id) throw new Error("tenantId is required");
  const confirmId = str(opts.confirmId);
  if (!confirmId) throw new Error(TENANT_CONFIRM_REQUIRED);
  const priv = await tenantsWritePrivileges();
  if (!priv.canUpdate) throw new Error(tenantsWriteSetupError());
  const existing = await getManagedTenant(id);
  if (!existing) throw new Error(TENANT_ALREADY_DELETED);
  if (!confirmMatchesTenant(confirmId, existing)) throw new Error(TENANT_CONFIRM_MISMATCH);

  const sql = getSql();
  if (existing.active) {
    try {
      const countRows = await sql`
        SELECT COUNT(*)::int as n
        FROM public.tenants
        WHERE active IS TRUE
          AND deleted_at IS NULL
          AND COALESCE(NULLIF(TRIM(company_tag), ''), '') <> ''
      `;
      const n = Number((countRows && countRows[0] && (countRows[0] as { n?: unknown }).n) || 0);
      if (n <= 1) throw new Error(TENANT_DELETE_LAST_ACTIVE);
    } catch (e: unknown) {
      if (e instanceof Error && e.message === TENANT_DELETE_LAST_ACTIVE) throw e;
      if (isMissingDeletedAt(e)) throw new Error(TENANTS_DELETED_AT_SETUP_ERROR);
      throw e;
    }
  }

  const counts: TenantDeleteCounts = {
    memberships: await countOrZero(function () {
      return sql`SELECT COUNT(*)::int as n FROM public.memberships WHERE tenant_id = ${id}::uuid`;
    }),
    user_salesman_scope: await countOrZero(function () {
      return sql`SELECT COUNT(*)::int as n FROM public.user_salesman_scope WHERE tenant_id = ${id}::uuid`;
    }),
    crm_user_salesman: await countOrZero(function () {
      return sql`SELECT COUNT(*)::int as n FROM public.crm_user_salesman WHERE tenant_id = ${id}::uuid`;
    }),
    membership_tab_permissions: await countOrZero(function () {
      return sql`SELECT COUNT(*)::int as n FROM public.membership_tab_permissions WHERE tenant_id = ${id}::uuid`;
    }),
    user_group_default_report: await countOrZero(function () {
      return sql`SELECT COUNT(*)::int as n FROM public.user_group_default_report WHERE tenant_id = ${id}::uuid`;
    }),
    tenant_product_access: await countOrZero(function () {
      return sql`SELECT COUNT(*)::int as n FROM public.tenant_product_access WHERE tenant_id = ${id}::uuid`;
    }),
    crm_user_access: await countOrZero(function () {
      return sql`SELECT COUNT(*)::int as n FROM public.crm_user_access WHERE tenant_id = ${id}::uuid`;
    }),
  };

  const hasMemberships = await canWriteTable(function () {
    return sql`SELECT 1 FROM public.memberships LIMIT 0`;
  });
  const hasSalesmanScope = await canWriteTable(function () {
    return sql`SELECT 1 FROM public.user_salesman_scope LIMIT 0`;
  });
  const hasCrmSalesman = await canWriteTable(function () {
    return sql`SELECT 1 FROM public.crm_user_salesman LIMIT 0`;
  });
  const hasTabPerms = await canWriteTable(function () {
    return sql`SELECT 1 FROM public.membership_tab_permissions LIMIT 0`;
  });
  const hasGroupDefaults = await canWriteTable(function () {
    return sql`SELECT 1 FROM public.user_group_default_report LIMIT 0`;
  });
  const hasProductAccess = await canWriteTable(function () {
    return sql`SELECT 1 FROM public.tenant_product_access LIMIT 0`;
  });
  const hasCrmAccess = await canWriteTable(function () {
    return sql`SELECT 1 FROM public.crm_user_access LIMIT 0`;
  });

  const queries: unknown[] = [];
  if (hasMemberships) queries.push(sql`DELETE FROM public.memberships WHERE tenant_id = ${id}::uuid`);
  if (hasSalesmanScope) queries.push(sql`DELETE FROM public.user_salesman_scope WHERE tenant_id = ${id}::uuid`);
  if (hasCrmSalesman) queries.push(sql`DELETE FROM public.crm_user_salesman WHERE tenant_id = ${id}::uuid`);
  if (hasTabPerms) queries.push(sql`DELETE FROM public.membership_tab_permissions WHERE tenant_id = ${id}::uuid`);
  if (hasGroupDefaults) queries.push(sql`DELETE FROM public.user_group_default_report WHERE tenant_id = ${id}::uuid`);
  if (hasProductAccess) queries.push(sql`DELETE FROM public.tenant_product_access WHERE tenant_id = ${id}::uuid`);
  if (hasCrmAccess) queries.push(sql`DELETE FROM public.crm_user_access WHERE tenant_id = ${id}::uuid`);

  queries.push(sql`
    UPDATE public.tenants
    SET active = FALSE, deleted_at = now()
    WHERE id = ${id}::uuid
      AND deleted_at IS NULL
    RETURNING *
  `);

  const actorUsername = str(opts.actorUsername);
  const actorUserId = str(opts.actorUserId) || null;
  queries.push(sql`
    INSERT INTO public.audit_events (
      tenant_id,
      actor_user_id,
      actor_username,
      action,
      entity_type,
      entity_id,
      summary,
      before_json,
      after_json
    ) VALUES (
      ${existing.id}::uuid,
      ${actorUserId}::uuid,
      ${actorUsername},
      ${AUDIT_ACTIONS.TENANT_DELETED},
      ${"tenant"},
      ${existing.id},
      ${"Deleted tenant " + existing.displayLabel + " (" + existing.company_tag + ")"},
      ${JSON.stringify({
        name: existing.name,
        companyTag: existing.company_tag,
        active: existing.active,
        deletedAt: null,
      })}::jsonb,
      ${JSON.stringify({
        tenantId: existing.id,
        name: existing.name,
        companyTag: existing.company_tag,
        slug: existing.slug,
        active: false,
        counts: counts,
      })}::jsonb
    )
  `);

  if (typeof (sql as { transaction?: unknown }).transaction !== "function") {
    throw new Error("sql.transaction is required");
  }

  let results: unknown;
  try {
    results = await (sql as { transaction: (q: unknown[]) => Promise<unknown> }).transaction(queries);
  } catch (e: unknown) {
    if (isMissingDeletedAt(e)) throw new Error(TENANTS_DELETED_AT_SETUP_ERROR);
    if (isPermissionError(e)) throw new Error(tenantsWriteSetupError(e));
    throw e;
  }

  const rows = Array.isArray(results) ? results : [];
  const updateIndex = queries.length - 2;
  const updatedRows = rows[updateIndex] as Record<string, unknown>[] | undefined;
  const updated = updatedRows && updatedRows[0] ? updatedRows[0] : null;
  if (!updated) throw new Error(TENANT_ALREADY_DELETED);

  const tenant = toManagedTenant({
    id: str(updated.id) || existing.id,
    name: str(updated.name) || existing.name,
    slug: str(updated.slug) || existing.slug,
    company_tag: str(updated.company_tag) || existing.company_tag,
    active: updated.active == null ? false : boolish(updated.active),
  });

  return { tenant: tenant, counts: counts };
}
