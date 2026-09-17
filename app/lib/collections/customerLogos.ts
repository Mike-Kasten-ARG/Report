import { getSql } from "../db";
import {
  collectionsSetupErrorMessage,
  collectionsTablesReadable,
  wrapCollectionsDb,
} from "./dbAccess";
import { decodeLogoUrlForPdf, type LetterPdfLogo } from "./pdfImage";

export const CUSTOMER_LOGOS_PATH = "/api/collections/customer-logos";
export const CUSTOMER_LOGO_MAX_BYTES = 400 * 1024;
export const CUSTOMER_LOGO_ID_MAX = 80;

export type CustomerLogoRow = {
  customerId: string;
  logoUrl: string;
  updatedAt: string | null;
  updatedBy: string | null;
};

export function customerLogoDbSetupError(e: any) {
  return collectionsSetupErrorMessage(
    e,
    "TODO(backend): create public.collection_customer_logos as the database owner (see app/lib/collections/customer-logos.sql), then GRANT SELECT/INSERT/UPDATE/DELETE to the app role."
  );
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export function parseCustomerLogoId(raw: unknown): string | null {
  const id = text(raw);
  if (!id || id.length > CUSTOMER_LOGO_ID_MAX) return null;
  if (id.toLowerCase() === "unknown") return null;
  if (/[\x00-\x1f]/.test(id)) return null;
  return id;
}

export function uniqueCustomerLogoIds(values: unknown[]): string[] {
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < values.length; i++) {
    const id = parseCustomerLogoId(values[i]);
    if (!id || seen[id]) continue;
    seen[id] = true;
    out.push(id);
  }
  return out;
}

/** Accept https:// image URLs or data:image/(png|jpeg) URLs. No http / javascript. */
export function parseStoredLogoUrl(raw: unknown): string | null {
  const url = text(raw);
  if (!url) return null;
  if (url.length > 700000) return null;
  if (/^data:image\/(png|jpe?g);base64,/i.test(url)) {
    const comma = url.indexOf(",");
    if (comma < 0 || comma === url.length - 1) return null;
    return url;
  }
  if (!/^https:\/\//i.test(url)) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    if (!parsed.hostname) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isVercelBlobLogoUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host.indexOf("vercel-storage.com") >= 0 || host.indexOf("blob.vercel-storage.com") >= 0;
  } catch {
    return false;
  }
}

function isoOrNull(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const d = new Date(String(value));
  if (!isNaN(d.getTime())) return d.toISOString();
  return null;
}

export function mapCustomerLogoRow(row: unknown): CustomerLogoRow | null {
  if (!row || typeof row !== "object") return null;
  const rec = row as Record<string, unknown>;
  const customerId = parseCustomerLogoId(rec.customer_id != null ? rec.customer_id : rec.customerId);
  const logoUrl = parseStoredLogoUrl(rec.logo_url != null ? rec.logo_url : rec.logoUrl);
  if (!customerId || !logoUrl) return null;
  return {
    customerId: customerId,
    logoUrl: logoUrl,
    updatedAt: isoOrNull(rec.updated_at != null ? rec.updated_at : rec.updatedAt),
    updatedBy: text(rec.updated_by != null ? rec.updated_by : rec.updatedBy) || null,
  };
}

export function customerLogoPublicJson(row: CustomerLogoRow) {
  return {
    customerId: row.customerId,
    logoUrl: row.logoUrl,
    updatedAt: row.updatedAt,
    updatedBy: row.updatedBy,
  };
}

export async function ensureCustomerLogoSchema() {
  const sql = getSql();
  if (
    await collectionsTablesReadable(async function () {
      await sql`SELECT 1 FROM public.collection_customer_logos LIMIT 0`;
    }, customerLogoDbSetupError)
  ) {
    return;
  }
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS public.collection_customer_logos (
        tenant_id uuid NOT NULL,
        customer_id text NOT NULL,
        logo_url text NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now(),
        updated_by text,
        PRIMARY KEY (tenant_id, customer_id)
      )
    `;
    await sql`ALTER TABLE public.collection_customer_logos ADD COLUMN IF NOT EXISTS updated_by text`;
    await sql`
      CREATE INDEX IF NOT EXISTS collection_customer_logos_tenant_updated_idx
      ON public.collection_customer_logos (tenant_id, updated_at DESC)
    `;
  } catch (e: any) {
    throw new Error(customerLogoDbSetupError(e));
  }
}

export async function getCustomerLogo(opts: {
  tenantId: string;
  customerId: string;
}): Promise<CustomerLogoRow | null> {
  const tenantId = text(opts.tenantId);
  const customerId = parseCustomerLogoId(opts.customerId);
  if (!tenantId || !customerId) return null;
  await ensureCustomerLogoSchema();
  const sql = getSql();
  return wrapCollectionsDb(async function () {
    const rows = await sql`
      SELECT customer_id, logo_url, updated_at, updated_by
      FROM public.collection_customer_logos
      WHERE tenant_id = ${tenantId}::uuid AND customer_id = ${customerId}
      LIMIT 1
    `;
    return rows[0] ? mapCustomerLogoRow(rows[0]) : null;
  }, customerLogoDbSetupError);
}

export async function loadCustomerLogoUrls(opts: {
  tenantId: string;
  customerIds: string[];
}): Promise<Record<string, string>> {
  const tenantId = text(opts.tenantId);
  const ids = uniqueCustomerLogoIds(opts.customerIds || []).slice(0, 250);
  if (!tenantId || !ids.length) return {};
  try {
    await ensureCustomerLogoSchema();
  } catch {
    return {};
  }
  const sql = getSql();
  const out: Record<string, string> = {};
  try {
    await Promise.all(
      ids.map(async function (customerId) {
        const rows = await sql`
          SELECT customer_id, logo_url
          FROM public.collection_customer_logos
          WHERE tenant_id = ${tenantId}::uuid AND customer_id = ${customerId}
          LIMIT 1
        `;
        const mapped = rows[0] ? mapCustomerLogoRow(rows[0]) : null;
        if (mapped) out[mapped.customerId] = mapped.logoUrl;
      })
    );
  } catch {
    return out;
  }
  return out;
}

export async function upsertCustomerLogo(opts: {
  tenantId: string;
  customerId: string;
  logoUrl: string;
  updatedBy?: string | null;
}): Promise<CustomerLogoRow> {
  const tenantId = text(opts.tenantId);
  const customerId = parseCustomerLogoId(opts.customerId);
  const logoUrl = parseStoredLogoUrl(opts.logoUrl);
  if (!tenantId) throw new Error("Select a tenant");
  if (!customerId) throw new Error("Customer # is required.");
  if (!logoUrl) throw new Error("Logo must be an https image URL or a PNG/JPEG data URL.");
  await ensureCustomerLogoSchema();
  const sql = getSql();
  const updatedBy = text(opts.updatedBy) || null;
  return wrapCollectionsDb(async function () {
    await sql`
      INSERT INTO public.collection_customer_logos (
        tenant_id, customer_id, logo_url, updated_at, updated_by
      )
      VALUES (
        ${tenantId}::uuid,
        ${customerId},
        ${logoUrl},
        now(),
        ${updatedBy}
      )
      ON CONFLICT (tenant_id, customer_id)
      DO UPDATE SET
        logo_url = EXCLUDED.logo_url,
        updated_at = now(),
        updated_by = EXCLUDED.updated_by
    `;
    const saved = await getCustomerLogo({ tenantId: tenantId, customerId: customerId });
    if (!saved) throw new Error("Logo was not saved.");
    return saved;
  }, customerLogoDbSetupError);
}

/** Soft-fail: missing table, bad URL, or undecodable image → that customer is omitted. */
export async function loadLetterPdfLogos(opts: {
  tenantId: string;
  customerIds: string[];
}): Promise<Record<string, LetterPdfLogo>> {
  const urls = await loadCustomerLogoUrls(opts);
  const ids = Object.keys(urls);
  const out: Record<string, LetterPdfLogo> = {};
  await Promise.all(
    ids.map(async function (customerId) {
      try {
        const logo = await decodeLogoUrlForPdf(urls[customerId]);
        if (logo) out[customerId] = logo;
      } catch {
        // Letter still prints without this image.
      }
    })
  );
  return out;
}

export async function deleteCustomerLogo(opts: {
  tenantId: string;
  customerId: string;
}): Promise<CustomerLogoRow | null> {
  const tenantId = text(opts.tenantId);
  const customerId = parseCustomerLogoId(opts.customerId);
  if (!tenantId) throw new Error("Select a tenant");
  if (!customerId) throw new Error("Customer # is required.");
  await ensureCustomerLogoSchema();
  const existing = await getCustomerLogo({ tenantId: tenantId, customerId: customerId });
  if (!existing) return null;
  const sql = getSql();
  return wrapCollectionsDb(async function () {
    await sql`
      DELETE FROM public.collection_customer_logos
      WHERE tenant_id = ${tenantId}::uuid AND customer_id = ${customerId}
    `;
    return existing;
  }, customerLogoDbSetupError);
}
