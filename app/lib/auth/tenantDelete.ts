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

function countFromRow(row: Record<string, unknown> | null | undefined, key: keyof TenantDeleteCounts): number {
  const n = Number(row && row[key]);
  return Number.isFinite(n) ? n : 0;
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
  const actorUsername = str(opts.actorUsername);
  const actorUserId = str(opts.actorUserId) || null;
  const summary = "Deleted tenant " + existing.displayLabel + " (" + existing.company_tag + ")";
  const beforeJson = JSON.stringify({
    name: existing.name,
    companyTag: existing.company_tag,
    active: existing.active,
    deletedAt: null,
  });

  if (typeof (sql as { transaction?: unknown }).transaction !== "function") {
    throw new Error("sql.transaction is required");
  }

  let results: unknown;
  try {
    results = await (sql as { transaction: (q: unknown[]) => Promise<unknown> }).transaction([
      sql`
        WITH target AS (
          SELECT id, name, slug, company_tag, active
          FROM public.tenants
          WHERE id = ${id}::uuid
            AND deleted_at IS NULL
          FOR UPDATE
        ),
        active_rows AS (
          SELECT id
          FROM public.tenants
          WHERE active IS TRUE
            AND deleted_at IS NULL
            AND COALESCE(NULLIF(TRIM(company_tag), ''), '') <> ''
          FOR UPDATE
        ),
        active_n AS (
          SELECT COUNT(*)::int AS n
          FROM active_rows
        ),
        blocked AS (
          SELECT 1 AS x
          FROM target
          CROSS JOIN active_n
          WHERE target.active IS TRUE
            AND active_n.n <= 1
        ),
        proceed AS (
          SELECT target.id, target.name, target.slug, target.company_tag, target.active
          FROM target
          WHERE NOT EXISTS (SELECT 1 FROM blocked)
        ),
        del_memberships AS (
          DELETE FROM public.memberships
          WHERE tenant_id IN (SELECT id FROM proceed)
          RETURNING 1
        ),
        del_user_salesman_scope AS (
          DELETE FROM public.user_salesman_scope
          WHERE tenant_id IN (SELECT id FROM proceed)
          RETURNING 1
        ),
        del_crm_user_salesman AS (
          DELETE FROM public.crm_user_salesman
          WHERE tenant_id IN (SELECT id FROM proceed)
          RETURNING 1
        ),
        del_membership_tab_permissions AS (
          DELETE FROM public.membership_tab_permissions
          WHERE tenant_id IN (SELECT id FROM proceed)
          RETURNING 1
        ),
        del_user_group_default_report AS (
          DELETE FROM public.user_group_default_report
          WHERE tenant_id IN (SELECT id FROM proceed)
          RETURNING 1
        ),
        del_tenant_product_access AS (
          DELETE FROM public.tenant_product_access
          WHERE tenant_id IN (SELECT id FROM proceed)
          RETURNING 1
        ),
        del_crm_user_access AS (
          DELETE FROM public.crm_user_access
          WHERE tenant_id IN (SELECT id FROM proceed)
          RETURNING 1
        ),
        upd AS (
          UPDATE public.tenants t
          SET active = FALSE, deleted_at = now()
          FROM proceed
          WHERE t.id = proceed.id
          RETURNING t.id, t.name, t.slug, t.company_tag, t.active
        ),
        aud AS (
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
          )
          SELECT
            upd.id,
            ${actorUserId}::uuid,
            ${actorUsername},
            ${AUDIT_ACTIONS.TENANT_DELETED},
            ${"tenant"},
            upd.id::text,
            ${summary},
            ${beforeJson}::jsonb,
            jsonb_build_object(
              'tenantId', upd.id,
              'name', upd.name,
              'companyTag', upd.company_tag,
              'slug', upd.slug,
              'active', false,
              'counts', jsonb_build_object(
                'memberships', (SELECT COUNT(*)::int FROM del_memberships),
                'user_salesman_scope', (SELECT COUNT(*)::int FROM del_user_salesman_scope),
                'crm_user_salesman', (SELECT COUNT(*)::int FROM del_crm_user_salesman),
                'membership_tab_permissions', (SELECT COUNT(*)::int FROM del_membership_tab_permissions),
                'user_group_default_report', (SELECT COUNT(*)::int FROM del_user_group_default_report),
                'tenant_product_access', (SELECT COUNT(*)::int FROM del_tenant_product_access),
                'crm_user_access', (SELECT COUNT(*)::int FROM del_crm_user_access)
              )
            )
          FROM upd
          RETURNING 1
        )
        SELECT
          CASE
            WHEN EXISTS (SELECT 1 FROM blocked) THEN 'last_active'
            WHEN NOT EXISTS (SELECT 1 FROM target) THEN 'not_found'
            ELSE 'ok'
          END AS status,
          COALESCE((SELECT COUNT(*)::int FROM del_memberships), 0) AS memberships,
          COALESCE((SELECT COUNT(*)::int FROM del_user_salesman_scope), 0) AS user_salesman_scope,
          COALESCE((SELECT COUNT(*)::int FROM del_crm_user_salesman), 0) AS crm_user_salesman,
          COALESCE((SELECT COUNT(*)::int FROM del_membership_tab_permissions), 0) AS membership_tab_permissions,
          COALESCE((SELECT COUNT(*)::int FROM del_user_group_default_report), 0) AS user_group_default_report,
          COALESCE((SELECT COUNT(*)::int FROM del_tenant_product_access), 0) AS tenant_product_access,
          COALESCE((SELECT COUNT(*)::int FROM del_crm_user_access), 0) AS crm_user_access,
          (SELECT COUNT(*)::int FROM aud) AS audit_n,
          (SELECT id FROM upd) AS id,
          (SELECT name FROM upd) AS name,
          (SELECT slug FROM upd) AS slug,
          (SELECT company_tag FROM upd) AS company_tag,
          (SELECT active FROM upd) AS active
      `,
    ]);
  } catch (e: unknown) {
    if (isMissingDeletedAt(e)) throw new Error(TENANTS_DELETED_AT_SETUP_ERROR);
    if (isPermissionError(e)) throw new Error(tenantsWriteSetupError(e));
    if (isMissingRelation(e)) throw e;
    throw e;
  }

  const rows = Array.isArray(results) ? results : [];
  const first = Array.isArray(rows[0]) ? rows[0][0] : rows[0];
  const row = first && typeof first === "object" ? (first as Record<string, unknown>) : null;
  const status = str(row && row.status);
  if (status === "last_active") throw new Error(TENANT_DELETE_LAST_ACTIVE);
  if (status !== "ok" || !row || !row.id) throw new Error(TENANT_ALREADY_DELETED);

  const counts: TenantDeleteCounts = {
    memberships: countFromRow(row, "memberships"),
    user_salesman_scope: countFromRow(row, "user_salesman_scope"),
    crm_user_salesman: countFromRow(row, "crm_user_salesman"),
    membership_tab_permissions: countFromRow(row, "membership_tab_permissions"),
    user_group_default_report: countFromRow(row, "user_group_default_report"),
    tenant_product_access: countFromRow(row, "tenant_product_access"),
    crm_user_access: countFromRow(row, "crm_user_access"),
  };

  const tenant = toManagedTenant({
    id: str(row.id) || existing.id,
    name: str(row.name) || existing.name,
    slug: str(row.slug) || existing.slug,
    company_tag: str(row.company_tag) || existing.company_tag,
    active: row.active == null ? false : boolish(row.active),
  });

  return { tenant: tenant, counts: counts };
}
