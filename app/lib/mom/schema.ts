import { getSql } from "../db";

function isPermissionError(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

export function momDbSetupError(e: any) {
  const msg = e && e.message ? String(e.message) : "database write failed";
  if (msg.indexOf("TODO(backend)") === 0) return msg;
  return (
    "TODO(backend): create public.mom_snapshots as the database owner (see app/lib/mom/schema.sql), then GRANT SELECT/INSERT/UPDATE to the app role. " +
    msg
  );
}

export async function ensureMomSchema() {
  const sql = getSql();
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
