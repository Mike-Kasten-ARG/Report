import { getSql } from "../db";
import {
  collectionsSetupErrorMessage,
  collectionsTablesReadable,
  wrapCollectionsDb,
} from "./dbAccess";
import { parseStoredLogoUrl } from "./customerLogos";
import { decodeLogoUrlForPdf, type LetterPdfLogo } from "./pdfImage";

export const LETTERHEAD_PATH = "/api/collections/letterhead";
export const LETTERHEAD_SENDER_MAX = 120;
export const LETTERHEAD_SQL = "app/lib/collections/letterhead.sql";

export type LetterheadSettings = {
  senderName: string;
  logoUrl: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
};

export function letterheadDbSetupError(e: any) {
  return collectionsSetupErrorMessage(
    e,
    "TODO(backend): create public.collection_letterhead_settings as the database owner (see " +
      LETTERHEAD_SQL +
      "), then GRANT SELECT/INSERT/UPDATE/DELETE to the app role."
  );
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function isoOrNull(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const d = new Date(String(value));
  if (!isNaN(d.getTime())) return d.toISOString();
  return null;
}

export function parseSenderName(raw: unknown): string | null {
  const trimmed = text(raw);
  if (!trimmed || /[\x00-\x1f]/.test(trimmed)) return null;
  const name = trimmed.replace(/[ \t]+/g, " ");
  if (!name || name.length > LETTERHEAD_SENDER_MAX) return null;
  return name;
}

export function emptyLetterhead(): LetterheadSettings {
  return { senderName: "", logoUrl: null, updatedAt: null, updatedBy: null };
}

export function mapLetterheadRow(row: unknown): LetterheadSettings | null {
  if (!row || typeof row !== "object") return null;
  const rec = row as Record<string, unknown>;
  const senderName = text(rec.sender_name != null ? rec.sender_name : rec.senderName);
  const logoRaw = rec.logo_url != null ? rec.logo_url : rec.logoUrl;
  const logoUrl = logoRaw == null || text(logoRaw) === "" ? null : parseStoredLogoUrl(logoRaw);
  return {
    senderName: senderName,
    logoUrl: logoUrl,
    updatedAt: isoOrNull(rec.updated_at != null ? rec.updated_at : rec.updatedAt),
    updatedBy: text(rec.updated_by != null ? rec.updated_by : rec.updatedBy) || null,
  };
}

export function letterheadPublicJson(row: LetterheadSettings) {
  return {
    senderName: row.senderName,
    logoUrl: row.logoUrl,
    updatedAt: row.updatedAt,
    updatedBy: row.updatedBy,
  };
}

export async function ensureLetterheadSchema() {
  const sql = getSql();
  if (
    await collectionsTablesReadable(async function () {
      await sql`SELECT sender_name, logo_url, updated_at, updated_by FROM public.collection_letterhead_settings LIMIT 0`;
    }, letterheadDbSetupError)
  ) {
    return;
  }
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS public.collection_letterhead_settings (
        tenant_id uuid PRIMARY KEY,
        sender_name text NOT NULL DEFAULT '',
        logo_url text,
        updated_at timestamptz NOT NULL DEFAULT now(),
        updated_by text
      )
    `;
    await sql`ALTER TABLE public.collection_letterhead_settings ADD COLUMN IF NOT EXISTS sender_name text NOT NULL DEFAULT ''`;
    await sql`ALTER TABLE public.collection_letterhead_settings ADD COLUMN IF NOT EXISTS logo_url text`;
    await sql`ALTER TABLE public.collection_letterhead_settings ADD COLUMN IF NOT EXISTS updated_by text`;
  } catch (e: any) {
    throw new Error(letterheadDbSetupError(e));
  }
}

export async function getLetterheadSettings(opts: { tenantId: string }): Promise<LetterheadSettings> {
  const tenantId = text(opts.tenantId);
  if (!tenantId) return emptyLetterhead();
  await ensureLetterheadSchema();
  const sql = getSql();
  return wrapCollectionsDb(async function () {
    const rows = await sql`
      SELECT sender_name, logo_url, updated_at, updated_by
      FROM public.collection_letterhead_settings
      WHERE tenant_id = ${tenantId}::uuid
      LIMIT 1
    `;
    return rows[0] ? mapLetterheadRow(rows[0]) || emptyLetterhead() : emptyLetterhead();
  }, letterheadDbSetupError);
}

export async function upsertLetterheadSettings(opts: {
  tenantId: string;
  senderName: string;
  logoUrl?: string | null;
  keepLogo?: boolean;
  updatedBy?: string | null;
}): Promise<LetterheadSettings> {
  const tenantId = text(opts.tenantId);
  const senderName = parseSenderName(opts.senderName);
  if (!tenantId) throw new Error("Select a tenant");
  if (!senderName) {
    throw new Error("Company sender name is required (e.g. Y&B or the legal name).");
  }
  let logoUrl: string | null | undefined = undefined;
  if (!opts.keepLogo) {
    if (opts.logoUrl == null || text(opts.logoUrl) === "") logoUrl = null;
    else {
      const parsed = parseStoredLogoUrl(opts.logoUrl);
      if (!parsed) throw new Error("Logo must be an https image URL or a PNG/JPEG data URL.");
      logoUrl = parsed;
    }
  }
  await ensureLetterheadSchema();
  const sql = getSql();
  const updatedBy = text(opts.updatedBy) || null;
  return wrapCollectionsDb(async function () {
    if (opts.keepLogo) {
      await sql`
        INSERT INTO public.collection_letterhead_settings (
          tenant_id, sender_name, logo_url, updated_at, updated_by
        )
        VALUES (
          ${tenantId}::uuid,
          ${senderName},
          NULL,
          now(),
          ${updatedBy}
        )
        ON CONFLICT (tenant_id)
        DO UPDATE SET
          sender_name = EXCLUDED.sender_name,
          updated_at = now(),
          updated_by = EXCLUDED.updated_by
      `;
    } else {
      await sql`
        INSERT INTO public.collection_letterhead_settings (
          tenant_id, sender_name, logo_url, updated_at, updated_by
        )
        VALUES (
          ${tenantId}::uuid,
          ${senderName},
          ${logoUrl},
          now(),
          ${updatedBy}
        )
        ON CONFLICT (tenant_id)
        DO UPDATE SET
          sender_name = EXCLUDED.sender_name,
          logo_url = EXCLUDED.logo_url,
          updated_at = now(),
          updated_by = EXCLUDED.updated_by
      `;
    }
    return getLetterheadSettings({ tenantId: tenantId });
  }, letterheadDbSetupError);
}

export async function clearLetterheadLogo(opts: {
  tenantId: string;
  updatedBy?: string | null;
}): Promise<LetterheadSettings> {
  const tenantId = text(opts.tenantId);
  if (!tenantId) throw new Error("Select a tenant");
  const existing = await getLetterheadSettings({ tenantId: tenantId });
  if (!existing.logoUrl) return existing;
  await ensureLetterheadSchema();
  const sql = getSql();
  const updatedBy = text(opts.updatedBy) || null;
  return wrapCollectionsDb(async function () {
    await sql`
      UPDATE public.collection_letterhead_settings
      SET logo_url = NULL, updated_at = now(), updated_by = ${updatedBy}
      WHERE tenant_id = ${tenantId}::uuid
    `;
    return getLetterheadSettings({ tenantId: tenantId });
  }, letterheadDbSetupError);
}

export async function loadLetterheadPdfAssets(opts: { tenantId: string }): Promise<{
  senderName: string;
  logo: LetterPdfLogo | null;
}> {
  try {
    const settings = await getLetterheadSettings(opts);
    if (!settings.logoUrl) {
      return { senderName: settings.senderName, logo: null };
    }
    try {
      const logo = await decodeLogoUrlForPdf(settings.logoUrl);
      return { senderName: settings.senderName, logo: logo };
    } catch {
      return { senderName: settings.senderName, logo: null };
    }
  } catch {
    return { senderName: "", logo: null };
  }
}
