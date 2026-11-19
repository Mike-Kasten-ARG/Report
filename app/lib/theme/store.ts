import { todoSetupMessage } from "../auth/setupHttpCopy";
import { getSql } from "../db";
import { normalizeThemeId, type ThemeId } from "./schemes";

function isPermissionError(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

export const THEME_SETUP_TODO =
  "TODO(backend): create public.user_theme_preferences as the database owner (see app/lib/theme/schema.sql), then GRANT SELECT/INSERT/UPDATE to the app role.";

export const THEME_SETUP_PUBLIC =
  "Color scheme preferences aren't available yet. An administrator needs to finish setup.";

export function themeDbSetupError(e?: any) {
  const msg = e && e.message ? String(e.message) : "";
  return todoSetupMessage(msg, THEME_SETUP_TODO);
}

export async function ensureThemeSchema() {
  const sql = getSql();
  try {
    await sql`SELECT 1 FROM public.user_theme_preferences LIMIT 0`;
    return;
  } catch (probeErr: any) {
    if (isPermissionError(probeErr) && !isMissingRelation(probeErr)) {
      throw new Error(themeDbSetupError(probeErr));
    }
    if (!isMissingRelation(probeErr) && !isPermissionError(probeErr)) {
      throw probeErr;
    }
  }
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS public.user_theme_preferences (
        user_id text PRIMARY KEY,
        theme_id text NOT NULL DEFAULT 'classic-teal',
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `;
  } catch (e: any) {
    if (isPermissionError(e)) {
      throw new Error(themeDbSetupError(e));
    }
    throw e;
  }
}

export async function loadUserThemeId(userId: string): Promise<ThemeId | null> {
  const id = String(userId || "").trim();
  if (!id) return null;
  await ensureThemeSchema();
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT theme_id FROM public.user_theme_preferences
      WHERE user_id = ${id}
      LIMIT 1
    `;
    const row = rows && rows[0] ? (rows[0] as { theme_id?: unknown }) : null;
    if (!row || row.theme_id == null || row.theme_id === "") return null;
    return normalizeThemeId(row.theme_id);
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(themeDbSetupError(e));
    }
    throw e;
  }
}

export async function saveUserThemeId(userId: string, themeId: ThemeId): Promise<ThemeId> {
  const id = String(userId || "").trim();
  if (!id) throw new Error("user is required");
  const next = normalizeThemeId(themeId);
  await ensureThemeSchema();
  const sql = getSql();
  try {
    await sql`
      INSERT INTO public.user_theme_preferences (user_id, theme_id, updated_at)
      VALUES (${id}, ${next}, now())
      ON CONFLICT (user_id)
      DO UPDATE SET theme_id = EXCLUDED.theme_id, updated_at = now()
    `;
    return next;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(themeDbSetupError(e));
    }
    throw e;
  }
}
