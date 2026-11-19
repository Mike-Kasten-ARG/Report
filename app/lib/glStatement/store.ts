import { todoSetupMessage } from "../auth/setupHttpCopy";
import { getSql } from "../db";
import { emptyMapping, type StatementMapping } from "../glStatement";
import {
  defaultLayoutForKind,
  layoutDefinitionFromMapping,
  mappingWithDefinition,
  normalizeLayoutDefinition,
  parseStatementLayoutKind,
  type StatementLayoutDefinition,
  type StatementLayoutKind,
} from "../glStatementLayout";

function isPermissionError(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

function isKindConstraintError(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("gl_statement_layout_kind_ck") >= 0 || (msg.indexOf("kind") >= 0 && msg.indexOf("check") >= 0);
}

const GL_STATEMENT_SETUP_TODO =
  "TODO(backend): create public.gl_statement_layout as the database owner (see app/lib/glStatement/schema.sql), then GRANT SELECT/INSERT/UPDATE/DELETE to the app role.";

const GL_STATEMENT_KIND_TODO =
  "TODO(backend): expand public.gl_statement_layout kind check to include 'cf' " +
  "(see app/lib/glStatement/owner-setup.sql), then GRANT SELECT/INSERT/UPDATE/DELETE to the app role.";

export function glStatementLayoutSetupError(e: any) {
  const msg = e && e.message ? String(e.message) : "";
  if (isKindConstraintError(e)) return todoSetupMessage(msg, GL_STATEMENT_KIND_TODO);
  return todoSetupMessage(msg, GL_STATEMENT_SETUP_TODO);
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
        CONSTRAINT gl_statement_layout_kind_ck CHECK (kind IN ('pl', 'bs', 'cf')),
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

function defaultName(kind: StatementLayoutKind) {
  if (kind === "bs") return "Saved Balance Sheet";
  if (kind === "cf") return "Saved Cash Flow";
  return "Saved P&L";
}

export type SavedStatementLayout = {
  id: string;
  name: string;
  kind: StatementLayoutKind;
  mapping: StatementMapping;
  definition: StatementLayoutDefinition;
  isActive: boolean;
  updatedAt: string | null;
};

function rowToSaved(row: any, fallbackKind: StatementLayoutKind): SavedStatementLayout {
  const kind = parseStatementLayoutKind(row.kind || fallbackKind);
  return {
    id: String(row.id),
    name: String(row.name || defaultName(kind)),
    kind: kind,
    mapping: mappingFrom(row.mapping),
    definition: layoutDefinitionFromMapping(row.mapping, kind),
    isActive: row.is_active === true || row.is_active === "t",
    updatedAt: row.updated_at ? String(row.updated_at) : null,
  };
}

export async function listStatementLayouts(
  tenantId: string,
  kind: StatementLayoutKind
): Promise<SavedStatementLayout[]> {
  if (!tenantId) return [];
  await ensureGlStatementLayoutSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT id, name, kind, mapping, is_active, updated_at
    FROM public.gl_statement_layout
    WHERE tenant_id = ${tenantId}::uuid AND kind = ${kind}
    ORDER BY is_active DESC, updated_at DESC
  `;
  const out: SavedStatementLayout[] = [];
  for (let i = 0; i < rows.length; i++) {
    out.push(rowToSaved(rows[i], kind));
  }
  return out;
}

export async function loadStatementLayout(
  tenantId: string,
  id: string
): Promise<SavedStatementLayout | null> {
  if (!tenantId || !id) return null;
  await ensureGlStatementLayoutSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT id, name, kind, mapping, is_active, updated_at
    FROM public.gl_statement_layout
    WHERE tenant_id = ${tenantId}::uuid AND id = ${id}::uuid
    LIMIT 1
  `;
  const row = rows[0];
  if (!row) return null;
  return rowToSaved(row, parseStatementLayoutKind(row.kind));
}

export async function loadActiveStatementLayout(
  tenantId: string,
  kind: StatementLayoutKind
): Promise<SavedStatementLayout | null> {
  if (!tenantId) return null;
  await ensureGlStatementLayoutSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT id, name, kind, mapping, is_active, updated_at
    FROM public.gl_statement_layout
    WHERE tenant_id = ${tenantId}::uuid AND kind = ${kind} AND is_active = true
    ORDER BY updated_at DESC
    LIMIT 1
  `;
  const row = rows[0];
  if (!row) return null;
  return rowToSaved(row, kind);
}

async function deactivateKind(tenantId: string, kind: StatementLayoutKind, exceptId?: string) {
  const sql = getSql();
  if (exceptId) {
    await sql`
      UPDATE public.gl_statement_layout
      SET is_active = false, updated_at = now()
      WHERE tenant_id = ${tenantId}::uuid AND kind = ${kind} AND is_active = true AND id <> ${exceptId}::uuid
    `;
    return;
  }
  await sql`
    UPDATE public.gl_statement_layout
    SET is_active = false, updated_at = now()
    WHERE tenant_id = ${tenantId}::uuid AND kind = ${kind} AND is_active = true
  `;
}

export async function saveStatementLayout(opts: {
  tenantId: string;
  kind: StatementLayoutKind;
  name: string;
  mapping?: StatementMapping;
  definition?: unknown;
  id?: string | null;
  activate?: boolean;
}): Promise<SavedStatementLayout> {
  await ensureGlStatementLayoutSchema();
  const sql = getSql();
  const kind = opts.kind;
  const name = String(opts.name || "").trim() || defaultName(kind);
  const existing = opts.id ? await loadStatementLayout(opts.tenantId, opts.id) : null;
  const mapping = mappingFrom(opts.mapping || (existing && existing.mapping) || emptyMapping());
  const definition = normalizeIncomingDefinition(kind, opts.definition, existing, name);
  const payload = JSON.stringify(mappingWithDefinition(mapping, definition));
  const activate = opts.activate !== false;

  try {
    if (existing) {
      if (activate) await deactivateKind(opts.tenantId, kind, existing.id);
      await sql`
        UPDATE public.gl_statement_layout
        SET name = ${name},
            mapping = ${payload}::jsonb,
            is_active = ${activate},
            updated_at = now()
        WHERE id = ${existing.id}::uuid AND tenant_id = ${opts.tenantId}::uuid
      `;
      return {
        id: existing.id,
        name: name,
        kind: kind,
        mapping: mapping,
        definition: definition,
        isActive: activate,
        updatedAt: new Date().toISOString(),
      };
    }
    if (activate) await deactivateKind(opts.tenantId, kind);
    const rows = await sql`
      INSERT INTO public.gl_statement_layout (id, tenant_id, kind, name, is_active, mapping)
      VALUES (gen_random_uuid(), ${opts.tenantId}::uuid, ${kind}, ${name}, ${activate}, ${payload}::jsonb)
      RETURNING id, updated_at
    `;
    return {
      id: String(rows[0] && rows[0].id),
      name: name,
      kind: kind,
      mapping: mapping,
      definition: definition,
      isActive: activate,
      updatedAt: rows[0] && rows[0].updated_at ? String(rows[0].updated_at) : new Date().toISOString(),
    };
  } catch (e: any) {
    throw new Error(glStatementLayoutSetupError(e));
  }
}

function normalizeIncomingDefinition(
  kind: StatementLayoutKind,
  raw: unknown,
  existing: SavedStatementLayout | null,
  name: string
): StatementLayoutDefinition {
  const base = raw || (existing && existing.definition) || defaultLayoutForKind(kind);
  const next = normalizeLayoutDefinition(kind, base);
  next.name = name;
  return next;
}

export async function saveActiveStatementLayout(opts: {
  tenantId: string;
  kind: StatementLayoutKind;
  name: string;
  mapping: StatementMapping;
}): Promise<SavedStatementLayout> {
  const existing = await loadActiveStatementLayout(opts.tenantId, opts.kind);
  return saveStatementLayout({
    tenantId: opts.tenantId,
    kind: opts.kind,
    name: opts.name,
    mapping: opts.mapping,
    definition: existing ? existing.definition : defaultLayoutForKind(opts.kind),
    id: existing ? existing.id : null,
    activate: true,
  });
}

export async function activateStatementLayout(tenantId: string, id: string): Promise<SavedStatementLayout> {
  const existing = await loadStatementLayout(tenantId, id);
  if (!existing) throw new Error("Layout not found for this customer");
  await deactivateKind(tenantId, existing.kind, existing.id);
  const sql = getSql();
  await sql`
    UPDATE public.gl_statement_layout
    SET is_active = true, updated_at = now()
    WHERE id = ${existing.id}::uuid AND tenant_id = ${tenantId}::uuid
  `;
  return Object.assign({}, existing, { isActive: true, updatedAt: new Date().toISOString() });
}

export async function deleteStatementLayout(tenantId: string, id: string): Promise<{ deleted: string; activatedId: string | null }> {
  const existing = await loadStatementLayout(tenantId, id);
  if (!existing) throw new Error("Layout not found for this customer");
  const sql = getSql();
  await sql`
    DELETE FROM public.gl_statement_layout
    WHERE id = ${existing.id}::uuid AND tenant_id = ${tenantId}::uuid
  `;
  let activatedId: string | null = null;
  if (existing.isActive) {
    const rest = await listStatementLayouts(tenantId, existing.kind);
    if (rest[0]) {
      const next = await activateStatementLayout(tenantId, rest[0].id);
      activatedId = next.id;
    }
  }
  return { deleted: existing.id, activatedId: activatedId };
}
