import { todoSetupMessage } from "../auth/setupHttpCopy";
import { attachLastOpenedAt, openedAtMapSafe } from "../builderOpens";
import { getSql } from "../db";
import { newId, isUuid } from "./ids";
import { uniqueReportName } from "./names";
import { isDraftDoc, listBlockTypes, normalizeDoc } from "./normalize";
import type { ReportDoc, ReportListItem, SavedReport } from "./types";

function isPermissionError(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

export const REPORTS_SETUP_TODO =
  "TODO(backend): create public.mike_reports / mike_report_schedules / mike_report_send_log as the database owner (see app/lib/reports/schema.sql), then GRANT SELECT/INSERT/UPDATE/DELETE to the app role.";

export function reportsDbSetupError(e: any) {
  const msg = e && e.message ? String(e.message) : "";
  return todoSetupMessage(msg, REPORTS_SETUP_TODO);
}

function requireOwnerId(value: unknown): string {
  const id = String(value || "").trim();
  if (!id) throw new Error("Sign in is required to save reports");
  return id.slice(0, 80);
}

function relPresent(value: unknown) {
  return value === true || value === "t" || value === "true";
}

export async function ensureReportsSchema() {
  const sql = getSql();
  let hasReports = false;
  let hasSchedules = false;
  let hasSendLog = false;
  try {
    const rows = await sql`
      SELECT
        (
          to_regclass('public.mike_reports') IS NOT NULL
          OR EXISTS (
            SELECT 1 FROM information_schema.tables
            WHERE table_schema = 'public' AND table_name = 'mike_reports'
          )
        ) AS reports,
        (
          to_regclass('public.mike_report_schedules') IS NOT NULL
          OR EXISTS (
            SELECT 1 FROM information_schema.tables
            WHERE table_schema = 'public' AND table_name = 'mike_report_schedules'
          )
        ) AS schedules,
        (
          to_regclass('public.mike_report_send_log') IS NOT NULL
          OR EXISTS (
            SELECT 1 FROM information_schema.tables
            WHERE table_schema = 'public' AND table_name = 'mike_report_send_log'
          )
        ) AS send_log
    `;
    const row = (rows && rows[0] ? rows[0] : {}) as {
      reports?: unknown;
      schedules?: unknown;
      send_log?: unknown;
    };
    hasReports = relPresent(row.reports);
    hasSchedules = relPresent(row.schedules);
    hasSendLog = relPresent(row.send_log);
  } catch (probeErr: any) {
    if (isPermissionError(probeErr) && !isMissingRelation(probeErr)) {
      throw new Error(reportsDbSetupError(probeErr));
    }
    throw probeErr;
  }
  if (hasReports && hasSchedules && hasSendLog) return;

  try {
    if (!hasReports) {
      await sql`
        CREATE TABLE IF NOT EXISTS public.mike_reports (
          id uuid PRIMARY KEY,
          tenant_id uuid NOT NULL REFERENCES public.tenants(id),
          created_by text NOT NULL,
          owner_username text,
          name text NOT NULL,
          doc jsonb NOT NULL DEFAULT '{}'::jsonb,
          shared boolean NOT NULL DEFAULT false,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS mike_reports_tenant_owner_updated_idx
        ON public.mike_reports (tenant_id, created_by, updated_at DESC)
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS mike_reports_tenant_shared_updated_idx
        ON public.mike_reports (tenant_id, updated_at DESC)
      `;
    }
    if (!hasSchedules) {
      await sql`
        CREATE TABLE IF NOT EXISTS public.mike_report_schedules (
          report_id uuid PRIMARY KEY REFERENCES public.mike_reports(id) ON DELETE CASCADE,
          tenant_id uuid NOT NULL REFERENCES public.tenants(id),
          created_by text NOT NULL,
          recipients jsonb NOT NULL DEFAULT '[]'::jsonb,
          days_of_week jsonb NOT NULL DEFAULT '[1,2,3,4,5]'::jsonb,
          send_time text NOT NULL DEFAULT '07:00',
          tz_name text NOT NULL DEFAULT 'America/New_York',
          enabled boolean NOT NULL DEFAULT false,
          attach_pdf boolean NOT NULL DEFAULT true,
          attach_csv boolean NOT NULL DEFAULT false,
          last_sent_at timestamptz,
          last_sent_local_date text,
          last_error text,
          updated_at timestamptz NOT NULL DEFAULT now()
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS mike_report_schedules_enabled_idx
        ON public.mike_report_schedules (tenant_id, enabled)
      `;
    }
    if (!hasSendLog) {
      await sql`
        CREATE TABLE IF NOT EXISTS public.mike_report_send_log (
          id serial PRIMARY KEY,
          report_id uuid NOT NULL REFERENCES public.mike_reports(id) ON DELETE CASCADE,
          tenant_id uuid NOT NULL REFERENCES public.tenants(id),
          sent_at timestamptz NOT NULL DEFAULT now(),
          local_date text,
          recipients jsonb,
          subject text,
          ok boolean NOT NULL DEFAULT false,
          error text,
          is_test boolean NOT NULL DEFAULT false
        )
      `;
    }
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

function boolish(value: unknown) {
  return value === true || value === "t" || value === "true";
}

function rowToSaved(row: any, viewerUserId: string): SavedReport {
  const doc = normalizeDoc(row && row.doc);
  const createdBy = String((row && row.created_by) || "").trim();
  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    name: String(row.name || "Untitled report"),
    doc: doc,
    createdBy: createdBy || null,
    ownerUsername: row.owner_username ? String(row.owner_username) : null,
    shared: boolish(row && row.shared),
    mine: !!(createdBy && createdBy === viewerUserId),
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
    lastOpenedAt: null,
  };
}

function toListItem(saved: SavedReport, emailEnabled: boolean): ReportListItem {
  return {
    id: saved.id,
    name: saved.name,
    updatedAt: saved.updatedAt,
    createdAt: saved.createdAt,
    createdBy: saved.createdBy,
    ownerUsername: saved.ownerUsername,
    shared: saved.shared,
    mine: saved.mine,
    emailEnabled: emailEnabled,
    pageCount: saved.doc.pages.length,
    blockCount: countBlocks(saved.doc),
    archived: saved.doc.archived === true,
    draft: isDraftDoc(saved.doc),
    templateId: saved.doc.templateId || null,
    blockTypes: listBlockTypes(saved.doc),
    lastOpenedAt: saved.lastOpenedAt,
  };
}

export async function listReports(
  tenantId: string,
  userId: string,
  opts?: { includeArchived?: boolean }
): Promise<ReportListItem[]> {
  if (!isUuid(tenantId)) throw new Error("Select a tenant");
  const owner = requireOwnerId(userId);
  await ensureReportsSchema();
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT r.id, r.tenant_id, r.name, r.doc, r.created_by, r.owner_username, r.shared,
             r.created_at, r.updated_at, s.enabled AS email_enabled
      FROM public.mike_reports r
      LEFT JOIN public.mike_report_schedules s ON s.report_id = r.id
      WHERE r.tenant_id = ${tenantId}::uuid
        AND (r.created_by = ${owner} OR r.shared IS TRUE)
      ORDER BY r.updated_at DESC
      LIMIT 200
    `;
    const out: ReportListItem[] = [];
    const includeArchived = !!(opts && opts.includeArchived);
    for (let i = 0; i < rows.length; i++) {
      const item = toListItem(rowToSaved(rows[i], owner), boolish(rows[i] && rows[i].email_enabled));
      if (item.archived && !includeArchived) continue;
      out.push(item);
    }
    const opens = await openedAtMapSafe(tenantId, owner, "report");
    return attachLastOpenedAt(out, opens);
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(reportsDbSetupError(e));
    }
    throw e;
  }
}

async function ownerNames(tenantId: string, owner: string, exceptId?: string): Promise<string[]> {
  const sql = getSql();
  const rows = exceptId
    ? await sql`
        SELECT name, doc FROM public.mike_reports
        WHERE tenant_id = ${tenantId}::uuid
          AND created_by = ${owner}
          AND id <> ${exceptId}::uuid
      `
    : await sql`
        SELECT name, doc FROM public.mike_reports
        WHERE tenant_id = ${tenantId}::uuid
          AND created_by = ${owner}
      `;
  const names: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const doc = normalizeDoc(rows[i] && rows[i].doc);
    if (doc.archived) continue;
    names.push(String((rows[i] && rows[i].name) || ""));
  }
  return names;
}

export async function getReport(
  tenantId: string,
  id: string,
  userId: string,
  opts?: { forWrite?: boolean }
): Promise<SavedReport | null> {
  if (!isUuid(tenantId) || !isUuid(id)) return null;
  const owner = requireOwnerId(userId);
  await ensureReportsSchema();
  const sql = getSql();
  try {
    const rows = opts && opts.forWrite
      ? await sql`
          SELECT id, tenant_id, name, doc, created_by, owner_username, shared, created_at, updated_at
          FROM public.mike_reports
          WHERE id = ${id}::uuid
            AND tenant_id = ${tenantId}::uuid
            AND created_by = ${owner}
          LIMIT 1
        `
      : await sql`
          SELECT id, tenant_id, name, doc, created_by, owner_username, shared, created_at, updated_at
          FROM public.mike_reports
          WHERE id = ${id}::uuid
            AND tenant_id = ${tenantId}::uuid
            AND (created_by = ${owner} OR shared IS TRUE)
          LIMIT 1
        `;
    if (!(rows && rows[0])) return null;
    const saved = rowToSaved(rows[0], owner);
    const opens = await openedAtMapSafe(tenantId, owner, "report");
    return attachLastOpenedAt([saved], opens)[0];
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(reportsDbSetupError(e));
    }
    throw e;
  }
}

export async function createReport(opts: {
  tenantId: string;
  userId: string;
  username?: string | null;
  name: string;
  doc: ReportDoc;
  shared?: boolean;
}): Promise<SavedReport> {
  if (!isUuid(opts.tenantId)) throw new Error("Select a tenant");
  const owner = requireOwnerId(opts.userId);
  await ensureReportsSchema();
  const id = newId();
  const taken = await ownerNames(opts.tenantId, owner);
  const name = uniqueReportName(opts.name || "Untitled report", taken);
  const doc = normalizeDoc(opts.doc);
  const docJson = JSON.stringify(doc);
  const ownerUsername = opts.username ? String(opts.username).trim().slice(0, 80) : null;
  const shared = opts.shared === true;
  const sql = getSql();
  try {
    const rows = await sql`
      INSERT INTO public.mike_reports (
        id, tenant_id, created_by, owner_username, name, doc, shared, created_at, updated_at
      ) VALUES (
        ${id}::uuid,
        ${opts.tenantId}::uuid,
        ${owner},
        ${ownerUsername},
        ${name},
        ${docJson}::jsonb,
        ${shared},
        now(),
        now()
      )
      RETURNING id, tenant_id, name, doc, created_by, owner_username, shared, created_at, updated_at
    `;
    return rowToSaved(rows[0], owner);
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(reportsDbSetupError(e));
    }
    throw e;
  }
}

export async function updateReport(opts: {
  tenantId: string;
  userId: string;
  id: string;
  name?: string;
  doc?: ReportDoc;
  shared?: boolean;
  archived?: boolean;
}): Promise<SavedReport | null> {
  const existing = await getReport(opts.tenantId, opts.id, opts.userId, { forWrite: true });
  if (!existing) return null;
  let name =
    opts.name != null ? String(opts.name || "").trim().slice(0, 120) || existing.name : existing.name;
  if (opts.name != null && name !== existing.name) {
    const taken = await ownerNames(opts.tenantId, requireOwnerId(opts.userId), opts.id);
    name = uniqueReportName(name, taken);
  }
  const nextDoc = opts.doc != null ? normalizeDoc(opts.doc) : existing.doc;
  if (existing.doc.templateId && !nextDoc.templateId) nextDoc.templateId = existing.doc.templateId;
  if (opts.archived != null) {
    if (opts.archived) nextDoc.archived = true;
    else delete nextDoc.archived;
  } else if (existing.doc.archived) {
    nextDoc.archived = true;
  }
  const doc = nextDoc;
  const shared = opts.shared != null ? opts.shared === true : existing.shared;
  const docJson = JSON.stringify(doc);
  const owner = requireOwnerId(opts.userId);
  const sql = getSql();
  try {
    const rows = await sql`
      UPDATE public.mike_reports
      SET name = ${name},
          doc = ${docJson}::jsonb,
          shared = ${shared},
          updated_at = now()
      WHERE id = ${opts.id}::uuid
        AND tenant_id = ${opts.tenantId}::uuid
        AND created_by = ${owner}
      RETURNING id, tenant_id, name, doc, created_by, owner_username, shared, created_at, updated_at
    `;
    return rows && rows[0] ? rowToSaved(rows[0], owner) : null;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(reportsDbSetupError(e));
    }
    throw e;
  }
}

export async function deleteReport(tenantId: string, id: string, userId: string): Promise<boolean> {
  if (!isUuid(tenantId) || !isUuid(id)) return false;
  const owner = requireOwnerId(userId);
  await ensureReportsSchema();
  const sql = getSql();
  try {
    const rows = await sql`
      DELETE FROM public.mike_reports
      WHERE id = ${id}::uuid
        AND tenant_id = ${tenantId}::uuid
        AND created_by = ${owner}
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
