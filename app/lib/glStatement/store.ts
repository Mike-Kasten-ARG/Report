import { getSql } from "../db";
import { emptyMapping, type StatementKind, type StatementMapping } from "../glStatement";

function isPermissionError(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

export function glStatementLayoutSetupError(e: any) {
  const msg = e && e.message ? String(e.message) : "database write failed";
  if (msg.indexOf("TODO(backend)") === 0) return msg;
  return (
    "TODO(backend): create public.gl_statement_layout as the database owner (see app/lib/glStatement/schema.sql), then GRANT SELECT/INSERT/UPDATE/DELETE to the app role. " +
    msg
  );
}

export async function ensureGlStatementLayoutSchema() {
  const sql = getSql();
  try {
    await sql`SELECT 1 FROM public.gl_statement_layout LIMIT 0`;
    return;
  } catch (probeErr: any) {
    if (isPermissionError(probeErr) && !isMissingRelation(probeErr)) {
      throw new Error(glStatementLayoutSetupError(probeErr));
    }
    if (!isMissingRelation(probeErr) && !isPermissionError(probeErr)) {
      throw probeErr;
    }
  }
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS public.gl_statement_layout (
        id uuid PRIMARY KEY,
        tenant_id uuid NOT NULL REFERENCES public.tenants(id),
        kind text NOT NULL,
        name text NOT NULL,
        is_active boolean NOT NULL DEFAULT true,
        mapping jsonb NOT NULL DEFAULT '{"groups":{},"accounts":{}}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT gl_statement_layout_kind_ck CHECK (kind IN ('pl', 'bs')),
        CONSTRAINT gl_statement_layout_name_ck CHECK (btrim(name) <> '')
      )
    `;
    await sql`
      CREATE UNIQUE INDEX IF NOT EXISTS gl_statement_layout_tenant_kind_active_uidx
        ON public.gl_statement_layout (tenant_id, kind)
        WHERE is_active
    `;
  } catch (e: any) {
    if (isPermissionError(e)) {
      throw new Error(glStatementLayoutSetupError(e));
    }
    throw e;
  }
}

function mappingFrom(value: unknown): StatementMapping {
  const row = value && typeof value === "object" ? (value as StatementMapping) : emptyMapping();
  const groups = row.groups && typeof row.groups === "object" ? row.groups : {};
  const accounts = row.accounts && typeof row.accounts === "object" ? row.accounts : {};
  return { groups: groups, accounts: accounts };
}

export type SavedStatementLayout = {
  id: string;
  name: string;
  kind: StatementKind;
  mapping: StatementMapping;
};

export async function loadActiveStatementLayout(
  tenantId: string,
  kind: StatementKind
): Promise<SavedStatementLayout | null> {
  if (!tenantId) return null;
  await ensureGlStatementLayoutSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT id, name, kind, mapping
    FROM public.gl_statement_layout
    WHERE tenant_id = ${tenantId}::uuid AND kind = ${kind} AND is_active = true
    ORDER BY updated_at DESC
    LIMIT 1
  `;
  const row = rows[0];
  if (!row) return null;
  return {
    id: String(row.id),
    name: String(row.name || "Saved layout"),
    kind: kind,
    mapping: mappingFrom(row.mapping),
  };
}

export async function saveActiveStatementLayout(opts: {
  tenantId: string;
  kind: StatementKind;
  name: string;
  mapping: StatementMapping;
}): Promise<SavedStatementLayout> {
  await ensureGlStatementLayoutSchema();
  const sql = getSql();
  const name = String(opts.name || "").trim() || (opts.kind === "bs" ? "Saved balance sheet" : "Saved P&L");
  const mapping = mappingFrom(opts.mapping);
  const mappingJson = JSON.stringify(mapping);
  const existing = await loadActiveStatementLayout(opts.tenantId, opts.kind);
  if (existing) {
    await sql`
      UPDATE public.gl_statement_layout
      SET name = ${name},
          mapping = ${mappingJson}::jsonb,
          updated_at = now()
      WHERE id = ${existing.id}::uuid
    `;
    return { id: existing.id, name: name, kind: opts.kind, mapping: mapping };
  }
  const rows = await sql`
    INSERT INTO public.gl_statement_layout (id, tenant_id, kind, name, is_active, mapping)
    VALUES (gen_random_uuid(), ${opts.tenantId}::uuid, ${opts.kind}, ${name}, true, ${mappingJson}::jsonb)
    RETURNING id
  `;
  return {
    id: String(rows[0] && rows[0].id),
    name: name,
    kind: opts.kind,
    mapping: mapping,
  };
}
