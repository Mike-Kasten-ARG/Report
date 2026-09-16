import { getSql } from "../db";
import { newId, isUuid } from "./ids";
import { normalizeDoc } from "./normalize";
import type { ReportDoc, ReportListItem, SavedReport } from "./types";

function isPermissionError(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

export function reportsDbSetupError(e: any) {
  const msg = e && e.message ? String(e.message) : "database write failed";
  if (msg.indexOf("TODO(backend)") === 0) return msg;
  return (
    "TODO(backend): create public.mike_reports as the database owner (see app/lib/reports/schema.sql), then GRANT SELECT/INSERT/UPDATE/DELETE to the app role. " +
    msg
  );
}

export async function ensureReportsSchema() {
  const sql = getSql();
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS public.mike_reports (
        id uuid PRIMARY KEY,
        tenant_id uuid NOT NULL REFERENCES public.tenants(id),
        name text NOT NULL,
        doc jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_by text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS mike_reports_tenant_updated_idx
      ON public.mike_reports (tenant_id, updated_at DESC)
    `;
  } catch (e: any) {
    if (isPermissionError(e)) {
      throw new Error(reportsDbSetupError(e));
    }
    throw e;
  }
}

function countBlocks(doc: ReportDoc) {
  let n = 0;
  for (let i = 0; i < doc.pages.length; i++) n += doc.pages[i].blocks.length;
  return n;
}

function rowToSaved(row: any): SavedReport {
  const doc = normalizeDoc(row && row.doc);
  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    name: String(row.name || "Untitled report"),
    doc: doc,
    createdBy: row.created_by ? String(row.created_by) : null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  };
}

function toListItem(saved: SavedReport): ReportListItem {
  return {
    id: saved.id,
    name: saved.name,
    updatedAt: saved.updatedAt,
    createdAt: saved.createdAt,
    createdBy: saved.createdBy,
    pageCount: saved.doc.pages.length,
    blockCount: countBlocks(saved.doc),
  };
}

export async function listReports(tenantId: string): Promise<ReportListItem[]> {
  if (!isUuid(tenantId)) throw new Error("Select a tenant");
  await ensureReportsSchema();
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT id, tenant_id, name, doc, created_by, created_at, updated_at
      FROM public.mike_reports
      WHERE tenant_id = ${tenantId}::uuid
      ORDER BY updated_at DESC
      LIMIT 200
    `;
    const out: ReportListItem[] = [];
    for (let i = 0; i < rows.length; i++) out.push(toListItem(rowToSaved(rows[i])));
    return out;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(reportsDbSetupError(e));
    }
    throw e;
  }
}

export async function getReport(tenantId: string, id: string): Promise<SavedReport | null> {
  if (!isUuid(tenantId) || !isUuid(id)) return null;
  await ensureReportsSchema();
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT id, tenant_id, name, doc, created_by, created_at, updated_at
      FROM public.mike_reports
      WHERE id = ${id}::uuid AND tenant_id = ${tenantId}::uuid
      LIMIT 1
    `;
    return rows && rows[0] ? rowToSaved(rows[0]) : null;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(reportsDbSetupError(e));
    }
    throw e;
  }
}

export async function createReport(opts: {
  tenantId: string;
  name: string;
  doc: ReportDoc;
  createdBy?: string | null;
}): Promise<SavedReport> {
  if (!isUuid(opts.tenantId)) throw new Error("Select a tenant");
  await ensureReportsSchema();
  const id = newId();
  const name = String(opts.name || "Untitled report").trim().slice(0, 120) || "Untitled report";
  const doc = normalizeDoc(opts.doc);
  const docJson = JSON.stringify(doc);
  const createdBy = opts.createdBy ? String(opts.createdBy).slice(0, 80) : null;
  const sql = getSql();
  try {
    const rows = await sql`
      INSERT INTO public.mike_reports (id, tenant_id, name, doc, created_by, created_at, updated_at)
      VALUES (${id}::uuid, ${opts.tenantId}::uuid, ${name}, ${docJson}::jsonb, ${createdBy}, now(), now())
      RETURNING id, tenant_id, name, doc, created_by, created_at, updated_at
    `;
    return rowToSaved(rows[0]);
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(reportsDbSetupError(e));
    }
    throw e;
  }
}

export async function updateReport(opts: {
  tenantId: string;
  id: string;
  name?: string;
  doc?: ReportDoc;
}): Promise<SavedReport | null> {
  const existing = await getReport(opts.tenantId, opts.id);
  if (!existing) return null;
  const name =
    opts.name != null ? String(opts.name || "").trim().slice(0, 120) || existing.name : existing.name;
  const doc = opts.doc != null ? normalizeDoc(opts.doc) : existing.doc;
  const docJson = JSON.stringify(doc);
  const sql = getSql();
  try {
    const rows = await sql`
      UPDATE public.mike_reports
      SET name = ${name},
          doc = ${docJson}::jsonb,
          updated_at = now()
      WHERE id = ${opts.id}::uuid AND tenant_id = ${opts.tenantId}::uuid
      RETURNING id, tenant_id, name, doc, created_by, created_at, updated_at
    `;
    return rows && rows[0] ? rowToSaved(rows[0]) : null;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(reportsDbSetupError(e));
    }
    throw e;
  }
}

export async function deleteReport(tenantId: string, id: string): Promise<boolean> {
  if (!isUuid(tenantId) || !isUuid(id)) return false;
  await ensureReportsSchema();
  const sql = getSql();
  try {
    const rows = await sql`
      DELETE FROM public.mike_reports
      WHERE id = ${id}::uuid AND tenant_id = ${tenantId}::uuid
      RETURNING id
    `;
    return !!(rows && rows[0]);
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(reportsDbSetupError(e));
    }
    throw e;
  }
}
