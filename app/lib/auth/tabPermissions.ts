import { getSql } from "../db";
import {
  GRANTABLE_TAB_IDS,
  GRANTABLE_TABS,
  parseStoredAllowedTabs,
  sanitizeGrantableTabIds,
  storedTabsForSave,
} from "../nav/tabs";

export const TAB_PERMISSIONS_SETUP_ERROR =
  "TODO(backend): create public.membership_tab_permissions as the database owner, then GRANT SELECT/INSERT/UPDATE/DELETE to the app role.";

type EnsureState = "unknown" | "ok" | "missing";

let ensureState: EnsureState = "unknown";

function isPermissionError(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

export function tabPermissionsSetupError(e: any) {
  const msg = e && e.message ? String(e.message) : "database write failed";
  if (msg.indexOf("TODO(backend)") === 0) return msg;
  return TAB_PERMISSIONS_SETUP_ERROR + " " + msg;
}

export async function ensureTabPermissionsSchema(): Promise<boolean> {
  if (ensureState === "ok") return true;
  if (ensureState === "missing") return false;
  const sql = getSql();
  try {
    await sql`SELECT 1 FROM public.membership_tab_permissions LIMIT 0`;
    ensureState = "ok";
    return true;
  } catch (probeErr: any) {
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
      CREATE TABLE IF NOT EXISTS public.membership_tab_permissions (
        user_id uuid NOT NULL,
        tenant_id uuid NOT NULL,
        allowed_tabs jsonb NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, tenant_id)
      )
    `;
    ensureState = "ok";
    return true;
  } catch (e: any) {
    if (isPermissionError(e)) {
      ensureState = "missing";
      return false;
    }
    throw e;
  }
}

export function grantableTabCatalog() {
  return GRANTABLE_TABS.map(function (tab) {
    return { id: tab.id, name: tab.name };
  });
}

export function defaultAllowedTabIds() {
  return GRANTABLE_TAB_IDS.slice();
}

export async function loadMembershipAllowedTabs(
  userId: string,
  tenantId: string
): Promise<string[] | null> {
  const uid = String(userId || "").trim();
  const tid = String(tenantId || "").trim();
  if (!uid || !tid) return null;
  const ok = await ensureTabPermissionsSchema();
  if (!ok) return null;
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT allowed_tabs
      FROM public.membership_tab_permissions
      WHERE user_id = ${uid}::uuid AND tenant_id = ${tid}::uuid
      LIMIT 1
    `;
    const row = rows && rows[0] ? (rows[0] as Record<string, unknown>) : null;
    if (!row) return null;
    return parseStoredAllowedTabs(row.allowed_tabs);
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      ensureState = "missing";
      return null;
    }
    throw e;
  }
}

export async function loadMembershipAllowedTabsByUser(
  userId: string
): Promise<Record<string, string[] | null>> {
  const uid = String(userId || "").trim();
  const out: Record<string, string[] | null> = {};
  if (!uid) return out;
  const ok = await ensureTabPermissionsSchema();
  if (!ok) return out;
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT tenant_id, allowed_tabs
      FROM public.membership_tab_permissions
      WHERE user_id = ${uid}::uuid
    `;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] as Record<string, unknown>;
      const tenantId = String(row.tenant_id == null ? "" : row.tenant_id).trim();
      if (!tenantId) continue;
      out[tenantId] = parseStoredAllowedTabs(row.allowed_tabs);
    }
    return out;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      ensureState = "missing";
      return out;
    }
    throw e;
  }
}

export async function loadAllMembershipAllowedTabs(): Promise<Record<string, Record<string, string[] | null>>> {
  const byUser: Record<string, Record<string, string[] | null>> = {};
  const ok = await ensureTabPermissionsSchema();
  if (!ok) return byUser;
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT user_id, tenant_id, allowed_tabs
      FROM public.membership_tab_permissions
    `;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] as Record<string, unknown>;
      const userId = String(row.user_id == null ? "" : row.user_id).trim();
      const tenantId = String(row.tenant_id == null ? "" : row.tenant_id).trim();
      if (!userId || !tenantId) continue;
      if (!byUser[userId]) byUser[userId] = {};
      byUser[userId][tenantId] = parseStoredAllowedTabs(row.allowed_tabs);
    }
    return byUser;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      ensureState = "missing";
      return byUser;
    }
    throw e;
  }
}

export async function setMembershipAllowedTabs(
  userId: string,
  tenantId: string,
  selected: string[] | null | undefined
) {
  const uid = String(userId || "").trim();
  const tid = String(tenantId || "").trim();
  if (!uid) throw new Error("User is required");
  if (!tid) throw new Error("Tenant is required");
  const ok = await ensureTabPermissionsSchema();
  if (!ok) throw new Error(TAB_PERMISSIONS_SETUP_ERROR);
  const stored = selected == null ? null : storedTabsForSave(sanitizeGrantableTabIds(selected));
  const sql = getSql();
  try {
    if (stored == null) {
      await sql`
        DELETE FROM public.membership_tab_permissions
        WHERE user_id = ${uid}::uuid AND tenant_id = ${tid}::uuid
      `;
      return null;
    }
    const tabsJson = JSON.stringify(stored);
    await sql`
      INSERT INTO public.membership_tab_permissions (user_id, tenant_id, allowed_tabs, updated_at)
      VALUES (${uid}::uuid, ${tid}::uuid, ${tabsJson}::jsonb, now())
      ON CONFLICT (user_id, tenant_id) DO UPDATE SET
        allowed_tabs = EXCLUDED.allowed_tabs,
        updated_at = now()
    `;
    return stored;
  } catch (e: any) {
    if (isPermissionError(e) || isMissingRelation(e)) {
      ensureState = "missing";
      throw new Error(tabPermissionsSetupError(e));
    }
    throw e;
  }
}

export async function pruneMembershipAllowedTabs(userId: string) {
  const uid = String(userId || "").trim();
  if (!uid) return;
  const ok = await ensureTabPermissionsSchema();
  if (!ok) return;
  const sql = getSql();
  try {
    await sql`
      DELETE FROM public.membership_tab_permissions p
      WHERE p.user_id = ${uid}::uuid
        AND NOT EXISTS (
          SELECT 1
          FROM public.memberships m
          WHERE m.user_id = p.user_id AND m.tenant_id = p.tenant_id
        )
    `;
  } catch (e: any) {
    if (isPermissionError(e) || isMissingRelation(e)) {
      ensureState = "missing";
      return;
    }
    throw e;
  }
}
