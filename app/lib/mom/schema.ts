import { todoSetupMessage } from "../auth/setupHttpCopy";
import { getSql } from "../db";

function isPermissionError(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

export const MOM_SETUP_TODO =
  "TODO(backend): create public.mom_snapshots as the database owner (see app/lib/mom/schema.sql), then GRANT SELECT/INSERT/UPDATE to the app role.";

export const MOM_SETUP_PUBLIC =
  "Month-over-month snapshots aren't available yet. An administrator needs to finish setup.";

export function momDbSetupError(e?: any) {
  const msg = e && e.message ? String(e.message) : "";
  return todoSetupMessage(msg, MOM_SETUP_TODO);
}

export function isMomSetupError(e: any) {
  const msg = String((e && e.message) || "");
  return msg.indexOf("TODO(backend)") === 0 || msg.toLowerCase().indexOf("permission denied") >= 0;
}

export async function ensureMomSchema() {
  const sql = getSql();
  try {
    await sql`SELECT 1 FROM public.mom_snapshots LIMIT 0`;
    return;
  } catch (probeErr: any) {
    if (isPermissionError(probeErr) && !isMissingRelation(probeErr)) {
      throw new Error(momDbSetupError(probeErr));
    }
    if (!isMissingRelation(probeErr) && !isPermissionError(probeErr)) {
      throw probeErr;
    }
  }
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS public.mom_snapshots (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES public.tenants(id),
        section text NOT NULL,
        month_key text NOT NULL,
        captured_at timestamptz NOT NULL DEFAULT now(),
        capture_kind text NOT NULL DEFAULT 'auto',
        as_of text,
        kpis jsonb NOT NULL DEFAULT '{}'::jsonb,
        preview_svg text,
        created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (tenant_id, section, month_key)
      )
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS mom_snapshots_tenant_section_month_idx
        ON public.mom_snapshots (tenant_id, section, month_key DESC)
    `;
  } catch (e: any) {
    if (isPermissionError(e)) {
      throw new Error(momDbSetupError(e));
    }
    throw e;
  }
}
