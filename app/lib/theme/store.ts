import { getSql } from "../db";
import { normalizeThemeId, type ThemeId } from "./schemes";

function isPermissionError(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

export function themeDbSetupError(e: any) {
  const msg = e && e.message ? String(e.message) : "database write failed";
  if (msg.indexOf("TODO(backend)") === 0) return msg;
  return (
    "TODO(backend): create public.user_theme_preferences as the database owner (see app/lib/theme/schema.sql), then GRANT SELECT/INSERT/UPDATE to the app role. " +
    msg
  );
}

export async function ensureThemeSchema() {
  const sql = getSql();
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
  const rows = await sql`
    SELECT theme_id FROM public.user_theme_preferences
    WHERE user_id = ${id}
    LIMIT 1
  `;
  const row = rows && rows[0] ? (rows[0] as { theme_id?: unknown }) : null;
  if (!row || row.theme_id == null || row.theme_id === "") return null;
  return normalizeThemeId(row.theme_id);
}

export async function saveUserThemeId(userId: string, themeId: ThemeId): Promise<ThemeId> {
  const id = String(userId || "").trim();
  if (!id) throw new Error("user is required");
  const next = normalizeThemeId(themeId);
  await ensureThemeSchema();
  const sql = getSql();
  await sql`
    INSERT INTO public.user_theme_preferences (user_id, theme_id, updated_at)
    VALUES (${id}, ${next}, now())
    ON CONFLICT (user_id)
    DO UPDATE SET theme_id = EXCLUDED.theme_id, updated_at = now()
  `;
  return next;
}
