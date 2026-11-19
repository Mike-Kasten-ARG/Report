import { CUSTOMER_LOGO_MAX_BYTES, parseStoredLogoUrl } from "./customerLogos";
import { collectionsClientError } from "./clientError";
import { decodeImageForPdf, imageKindFromBytes } from "./pdfImage";

export type PreparedLogo = {
  logoUrl: string;
  contentType: "image/png" | "image/jpeg";
  byteLength: number;
  storedVia: "vercel-blob" | "data-url" | "https-url";
};

function safeLogoName(tenantId: string, blobKey: string, ext: string) {
  const tenant = String(tenantId || "tenant").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 36);
  const key = String(blobKey || "logo").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 40);
  return "collections/logos/" + tenant + "/" + key + "." + ext;
}

async function putVercelBlob(pathname: string, bytes: Buffer, contentType: string): Promise<string | null> {
  const token = String(process.env.BLOB_READ_WRITE_TOKEN || "").trim();
  if (!token) return null;
  try {
    const blobMod = await import("@vercel/blob");
    const blob = await blobMod.put(pathname, bytes, {
      access: "public",
      token: token,
      contentType: contentType,
      addRandomSuffix: true,
    });
    return blob && blob.url ? String(blob.url) : null;
  } catch {
    return null;
  }
}

export async function deleteStoredLogoBlob(url: string): Promise<void> {
  const parsed = parseStoredLogoUrl(url);
  if (!parsed || parsed.indexOf("data:") === 0) return;
  const token = String(process.env.BLOB_READ_WRITE_TOKEN || "").trim();
  if (!token) return;
  try {
    const host = new URL(parsed).hostname.toLowerCase();
    if (host.indexOf("vercel-storage.com") < 0) return;
    const blobMod = await import("@vercel/blob");
    await blobMod.del(parsed, { token: token });
  } catch {
    // Replace still succeeds if the previous blob cannot be deleted.
  }
}

export async function prepareUploadedLogo(opts: {
  tenantId: string;
  customerId?: string | null;
  blobKey?: string | null;
  bytes: Buffer;
  filename?: string | null;
  contentType?: string | null;
}): Promise<PreparedLogo> {
  const bytes = opts.bytes;
  if (!bytes || !bytes.length) throw collectionsClientError(400, "Choose a PNG or JPEG logo.");
  if (bytes.length > CUSTOMER_LOGO_MAX_BYTES) {
    throw collectionsClientError(
      400,
      "Logo must be " + Math.round(CUSTOMER_LOGO_MAX_BYTES / 1024) + " KB or smaller."
    );
  }
  const kind = imageKindFromBytes(bytes);
  if (!kind) throw collectionsClientError(400, "Logo must be a PNG or JPEG image.");
  if (!decodeImageForPdf(bytes)) {
    throw collectionsClientError(400, "Logo image could not be read. Try a simpler PNG or JPEG.");
  }
  const contentType = kind === "png" ? "image/png" : "image/jpeg";
  const ext = kind === "png" ? "png" : "jpg";
  const blobKey = String(opts.blobKey || opts.customerId || "logo");
  const blobUrl = await putVercelBlob(safeLogoName(opts.tenantId, blobKey, ext), bytes, contentType);
  if (blobUrl) {
    return {
      logoUrl: blobUrl,
      contentType: contentType,
      byteLength: bytes.length,
      storedVia: "vercel-blob",
    };
  }
  return {
    logoUrl: "data:" + contentType + ";base64," + bytes.toString("base64"),
    contentType: contentType,
    byteLength: bytes.length,
    storedVia: "data-url",
  };
}

export function prepareHttpsLogoUrl(raw: unknown): PreparedLogo {
  const logoUrl = parseStoredLogoUrl(raw);
  if (!logoUrl || logoUrl.indexOf("data:") === 0) {
    throw collectionsClientError(400, "Paste an https:// image URL.");
  }
  return {
    logoUrl: logoUrl,
    contentType: "image/png",
    byteLength: 0,
    storedVia: "https-url",
  };
}
