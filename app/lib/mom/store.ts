import { getSql } from "../db";
import { parseMonthKey } from "./clock";
import { ensureMomSchema, momDbSetupError } from "./schema";
import { isMomSection, type MomCaptureKind, type MomFrozenKpis, type MomSection, type MomSnapshotRow } from "./types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

function requireTenantUuid(value: unknown) {
  const id = str(value);
  if (!UUID_RE.test(id)) throw new Error("Select a tenant");
  return id;
}

function wrapMomDb(e: any): never {
  const msg = String((e && e.message) || e || "").toLowerCase();
  if (msg.indexOf("permission denied") >= 0 || msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0) {
    throw new Error(momDbSetupError(e));
  }
  throw e;
}

function parseKpis(value: unknown): MomFrozenKpis {
  let raw = value;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = null;
    }
  }
  const obj = raw && typeof raw === "object" ? (raw as MomFrozenKpis) : { version: 1 as const, asOf: null, cards: [], highlights: [] };
  return {
    version: 1,
    asOf: obj.asOf ? String(obj.asOf) : null,
    cards: Array.isArray(obj.cards) ? obj.cards : [],
    highlights: Array.isArray(obj.highlights) ? obj.highlights : [],
  };
}

function mapRow(row: any, tenantId: string): MomSnapshotRow | null {
  if (!row) return null;
  const section = str(row.section);
  if (!isMomSection(section)) return null;
  const monthKey = str(row.month_key);
  if (!parseMonthKey(monthKey)) return null;
  const captured = row.captured_at instanceof Date ? row.captured_at.toISOString() : str(row.captured_at);
  const kind = str(row.capture_kind) === "backfill" ? "backfill" : "auto";
  return {
    id: str(row.id),
    tenantId: tenantId,
    section: section,
    monthKey: monthKey,
    capturedAt: captured,
    captureKind: kind,
    asOf: row.as_of ? str(row.as_of) : null,
    kpis: parseKpis(row.kpis),
    hasPreview: !!(row.has_preview === true || row.has_preview === "t" || str(row.preview_svg)),
  };
}

let listMomSnapshotsForTests: ((tenantId: string, section: MomSection) => Promise<MomSnapshotRow[]>) | null = null;

export function setListMomSnapshotsForTests(
  reader: ((tenantId: string, section: MomSection) => Promise<MomSnapshotRow[]>) | null
) {
  listMomSnapshotsForTests = reader;
}

export async function listMomSnapshots(tenantId: string, section: MomSection): Promise<MomSnapshotRow[]> {
  if (listMomSnapshotsForTests) return listMomSnapshotsForTests(tenantId, section);
  const id = requireTenantUuid(tenantId);
  await ensureMomSchema();
  const sql = getSql();
  try {
    const rows = await sql`
    SELECT
      id,
      section,
      month_key,
      captured_at,
      capture_kind,
      as_of,
      kpis,
      (preview_svg IS NOT NULL AND length(preview_svg) > 0) as has_preview
    FROM public.mom_snapshots
    WHERE tenant_id = ${id}::uuid
      AND section = ${section}
    ORDER BY month_key DESC
  `;
    const out: MomSnapshotRow[] = [];
    for (let i = 0; i < rows.length; i++) {
      const mapped = mapRow(rows[i], id);
      if (mapped) out.push(mapped);
    }
    return out;
  } catch (e: any) {
    return wrapMomDb(e);
  }
}

export async function getMomSnapshot(tenantId: string, section: MomSection, monthKey: string): Promise<MomSnapshotRow | null> {
  const id = requireTenantUuid(tenantId);
  if (!parseMonthKey(monthKey)) return null;
  await ensureMomSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT
      id,
      section,
      month_key,
      captured_at,
      capture_kind,
      as_of,
      kpis,
      (preview_svg IS NOT NULL AND length(preview_svg) > 0) as has_preview
    FROM public.mom_snapshots
    WHERE tenant_id = ${id}::uuid
      AND section = ${section}
      AND month_key = ${monthKey}
    LIMIT 1
  `;
  return mapRow(rows && rows[0], id);
}

export async function getMomPreviewSvg(tenantId: string, section: MomSection, monthKey: string): Promise<string | null> {
  const id = requireTenantUuid(tenantId);
  if (!parseMonthKey(monthKey)) return null;
  await ensureMomSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT preview_svg
    FROM public.mom_snapshots
    WHERE tenant_id = ${id}::uuid
      AND section = ${section}
      AND month_key = ${monthKey}
    LIMIT 1
  `;
  const svg = rows && rows[0] ? str(rows[0].preview_svg) : "";
  return svg || null;
}

export async function insertMomSnapshot(opts: {
  tenantId: string;
  section: MomSection;
  monthKey: string;
  captureKind: MomCaptureKind;
  asOf: string | null;
  kpis: MomFrozenKpis;
  previewSvg: string;
}): Promise<{ inserted: boolean; row: MomSnapshotRow | null }> {
  const id = requireTenantUuid(opts.tenantId);
  if (!parseMonthKey(opts.monthKey)) throw new Error("Invalid month");
  await ensureMomSchema();
  const sql = getSql();
  const kpisJson = JSON.stringify(opts.kpis);
  const asOf = opts.asOf ? String(opts.asOf) : null;
  try {
    const rows = await sql`
    INSERT INTO public.mom_snapshots (
      tenant_id, section, month_key, capture_kind, as_of, kpis, preview_svg
    ) VALUES (
      ${id}::uuid,
      ${opts.section},
      ${opts.monthKey},
      ${opts.captureKind},
      ${asOf},
      ${kpisJson}::jsonb,
      ${opts.previewSvg}
    )
    ON CONFLICT (tenant_id, section, month_key) DO NOTHING
    RETURNING
      id,
      section,
      month_key,
      captured_at,
      capture_kind,
      as_of,
      kpis,
      (preview_svg IS NOT NULL AND length(preview_svg) > 0) as has_preview
  `;
    if (rows && rows[0]) {
      return { inserted: true, row: mapRow(rows[0], id) };
    }
    const existing = await getMomSnapshot(id, opts.section, opts.monthKey);
    return { inserted: false, row: existing };
  } catch (e: any) {
    return wrapMomDb(e);
  }
}
