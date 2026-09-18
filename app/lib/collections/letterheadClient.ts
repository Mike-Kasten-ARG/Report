import { LETTERHEAD_PATH } from "./letterhead";

export type LetterheadPayload = {
  senderName: string;
  logoUrl: string | null;
  updatedAt: string | null;
  updatedBy?: string | null;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export function parseLetterheadPayload(payload: unknown): LetterheadPayload {
  const wrapped = asRecord(payload);
  const row = wrapped && wrapped.settings ? asRecord(wrapped.settings) : wrapped;
  if (!row) return { senderName: "", logoUrl: null, updatedAt: null, updatedBy: null };
  const logoRaw = row.logoUrl != null ? row.logoUrl : row.logo_url;
  return {
    senderName: text(row.senderName != null ? row.senderName : row.sender_name),
    logoUrl: logoRaw ? text(logoRaw) || null : null,
    updatedAt: text(row.updatedAt != null ? row.updatedAt : row.updated_at) || null,
    updatedBy: text(row.updatedBy != null ? row.updatedBy : row.updated_by) || null,
  };
}

function failResult(payload: unknown, status: number, fallback: string) {
  const row = asRecord(payload);
  return {
    settings: parseLetterheadPayload(null),
    error: text(row && row.error) || fallback,
    status: status,
  };
}

export async function fetchLetterhead(
  fetcher: typeof fetch = fetch
): Promise<{ settings: LetterheadPayload; error: string | null; status: number }> {
  try {
    const res = await fetcher(LETTERHEAD_PATH, { cache: "no-store" });
    const payload = await res.json().catch(function () {
      return null;
    });
    if (!res.ok) return failResult(payload, res.status, "Letterhead unavailable (" + res.status + ")");
    return { settings: parseLetterheadPayload(payload), error: null, status: res.status };
  } catch (e: any) {
    return {
      settings: parseLetterheadPayload(null),
      error: e && e.message ? String(e.message) : "Letterhead request failed",
      status: 0,
    };
  }
}

export async function saveLetterheadSender(
  senderName: string,
  fetcher: typeof fetch = fetch
): Promise<{ settings: LetterheadPayload; error: string | null; status: number }> {
  const name = text(senderName);
  if (!name) {
    return { settings: parseLetterheadPayload(null), error: "Company sender name is required.", status: 400 };
  }
  try {
    const res = await fetcher(LETTERHEAD_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ senderName: name, keepLogo: true }),
    });
    const payload = await res.json().catch(function () {
      return null;
    });
    if (!res.ok) return failResult(payload, res.status, "Save failed (" + res.status + ")");
    return { settings: parseLetterheadPayload(payload), error: null, status: res.status };
  } catch (e: any) {
    return {
      settings: parseLetterheadPayload(null),
      error: e && e.message ? String(e.message) : "Save failed",
      status: 0,
    };
  }
}

export async function uploadLetterheadLogo(
  senderName: string,
  file: File,
  fetcher: typeof fetch = fetch
): Promise<{ settings: LetterheadPayload; error: string | null; status: number }> {
  if (!file) {
    return { settings: parseLetterheadPayload(null), error: "Choose a PNG or JPEG logo.", status: 400 };
  }
  try {
    const form = new FormData();
    form.set("senderName", text(senderName));
    form.set("file", file);
    const res = await fetcher(LETTERHEAD_PATH, { method: "POST", body: form });
    const payload = await res.json().catch(function () {
      return null;
    });
    if (!res.ok) return failResult(payload, res.status, "Upload failed (" + res.status + ")");
    return { settings: parseLetterheadPayload(payload), error: null, status: res.status };
  } catch (e: any) {
    return {
      settings: parseLetterheadPayload(null),
      error: e && e.message ? String(e.message) : "Upload failed",
      status: 0,
    };
  }
}

export async function saveLetterheadLogoUrl(
  senderName: string,
  logoUrl: string,
  fetcher: typeof fetch = fetch
): Promise<{ settings: LetterheadPayload; error: string | null; status: number }> {
  const url = text(logoUrl);
  if (!url) {
    return { settings: parseLetterheadPayload(null), error: "Paste an https:// image URL.", status: 400 };
  }
  try {
    const res = await fetcher(LETTERHEAD_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ senderName: text(senderName), logoUrl: url }),
    });
    const payload = await res.json().catch(function () {
      return null;
    });
    if (!res.ok) return failResult(payload, res.status, "Save failed (" + res.status + ")");
    return { settings: parseLetterheadPayload(payload), error: null, status: res.status };
  } catch (e: any) {
    return {
      settings: parseLetterheadPayload(null),
      error: e && e.message ? String(e.message) : "Save failed",
      status: 0,
    };
  }
}

export async function removeLetterheadLogo(
  fetcher: typeof fetch = fetch
): Promise<{ settings: LetterheadPayload; error: string | null; status: number }> {
  try {
    const res = await fetcher(LETTERHEAD_PATH, { method: "DELETE" });
    const payload = await res.json().catch(function () {
      return null;
    });
    if (!res.ok) return failResult(payload, res.status, "Remove failed (" + res.status + ")");
    return { settings: parseLetterheadPayload(payload), error: null, status: res.status };
  } catch (e: any) {
    return {
      settings: parseLetterheadPayload(null),
      error: e && e.message ? String(e.message) : "Remove failed",
      status: 0,
    };
  }
}
