/**
 * Coder 3 locked Collections letter/PDF contract.
 * This module is the only place the Letters UI talks to letter-types / assign / pdf.
 * Do not generate PDFs here.
 *
 * 1) GET  /api/collections/letter-types → [{ id, name, key }]
 * 2) POST /api/collections/letters/assign { letterTypeId|key, invoiceIds, customerId? }
 * 3) POST /api/collections/letters/pdf    { letterTypeId|key, invoiceIds } → application/pdf
 * 4) POST /api/collections/letters/blast-email
 *      { letterTypeId|key, invoiceIds, overrides?, preview? }
 *      → one email per customer (server regroups; no mixed-customer send)
 *      Confirm is dry-run / mock only. Live bulk send is blocked.
 * 5) GET  /api/collections/letters/sends → outbound ledger
 */

import { LETTER_INVOICE_MAX } from "./letterTypes";
import { LETTERS_BLAST_EMAIL_PATH, type LetterBlastResult } from "./letterBlast";
import { LETTERS_SENDS_PATH, type LetterSendEvent, type LetterSendMode } from "./letterSendSafeguards";

export const LETTER_TYPES_PATH = "/api/collections/letter-types";
export const LETTERS_ASSIGN_PATH = "/api/collections/letters/assign";
export const LETTERS_PDF_PATH = "/api/collections/letters/pdf";
export { LETTER_INVOICE_MAX, LETTERS_BLAST_EMAIL_PATH, LETTERS_SENDS_PATH };

export type LetterType = {
  id: string;
  name: string;
  key: string;
};

export type LetterActionBody = {
  letterTypeId: string;
  key: string;
  invoiceIds: string[];
  customerId?: string;
};

/** Provisional labels used only when Coder 3's GET has not landed yet. */
export const STUB_LETTER_TYPES: LetterType[] = [
  { id: "reminder", name: "Reminder", key: "reminder" },
  { id: "past-due", name: "Past due", key: "past-due" },
  { id: "final-notice", name: "Final notice", key: "final-notice" },
];

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export function normalizeLetterType(value: unknown): LetterType | null {
  const row = asRecord(value);
  if (!row) return null;
  const id = text(row.id);
  const key = text(row.key) || text(row.slug) || id;
  const name = text(row.name) || text(row.label) || key;
  if (!id && !key) return null;
  return {
    id: id || key,
    name: name || key || id,
    key: key || id,
  };
}

export function parseLetterTypesPayload(payload: unknown): LetterType[] {
  let rows: unknown = payload;
  const wrapped = asRecord(payload);
  if (wrapped) {
    if (Array.isArray(wrapped.types)) rows = wrapped.types;
    else if (Array.isArray(wrapped.letterTypes)) rows = wrapped.letterTypes;
    else if (Array.isArray(wrapped.data)) rows = wrapped.data;
  }
  if (!Array.isArray(rows)) return [];
  const out: LetterType[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < rows.length; i++) {
    const type = normalizeLetterType(rows[i]);
    if (!type) continue;
    const dedupe = type.id + "::" + type.key;
    if (seen[dedupe]) continue;
    seen[dedupe] = true;
    out.push(type);
  }
  return out;
}

export function buildLetterActionBody(
  type: LetterType,
  invoiceIds: string[],
  customerId?: string | null
): LetterActionBody {
  const ids: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < invoiceIds.length; i++) {
    const id = text(invoiceIds[i]);
    if (!id || seen[id]) continue;
    seen[id] = true;
    ids.push(id);
    if (ids.length >= LETTER_INVOICE_MAX) break;
  }
  const body: LetterActionBody = {
    letterTypeId: type.id,
    key: type.key,
    invoiceIds: ids,
  };
  const customer = text(customerId);
  if (customer) body.customerId = customer;
  return body;
}

export type LetterTypesResult = {
  types: LetterType[];
  stub: boolean;
  error: string | null;
  status: number;
};

export async function fetchLetterTypes(fetcher: typeof fetch = fetch): Promise<LetterTypesResult> {
  try {
    const res = await fetcher(LETTER_TYPES_PATH, { cache: "no-store" });
    if (res.status === 401) {
      return { types: [], stub: false, error: "Unauthorized", status: 401 };
    }
    const payload = await res.json().catch(function () {
      return null;
    });
    if (!res.ok) {
      const err = asRecord(payload);
      const message = text(err && err.error) || "Letter types unavailable (" + res.status + ")";
      if (res.status === 403) {
        return { types: [], stub: false, error: message, status: 403 };
      }
      return { types: STUB_LETTER_TYPES, stub: true, error: message, status: res.status };
    }
    const types = parseLetterTypesPayload(payload);
    if (!types.length) {
      return {
        types: STUB_LETTER_TYPES,
        stub: true,
        error: "Letter types API returned no types",
        status: res.status,
      };
    }
    return { types: types, stub: false, error: null, status: res.status };
  } catch (e: any) {
    return {
      types: STUB_LETTER_TYPES,
      stub: true,
      error: e && e.message ? String(e.message) : "Letter types request failed",
      status: 0,
    };
  }
}

export type AssignLetterResult = {
  ok: boolean;
  optional: boolean;
  assignmentId: string | null;
  error: string | null;
  status: number;
};

export async function assignCollectionLetters(
  body: LetterActionBody,
  fetcher: typeof fetch = fetch
): Promise<AssignLetterResult> {
  try {
    const res = await fetcher(LETTERS_ASSIGN_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.status === 401) {
      return {
        ok: false,
        optional: false,
        assignmentId: null,
        error: "Unauthorized",
        status: 401,
      };
    }
    const payload = await res.json().catch(function () {
      return null;
    });
    const row = asRecord(payload);
    if (!res.ok) {
      return {
        ok: false,
        optional: false,
        assignmentId: null,
        error: text(row && row.error) || "Assign failed (" + res.status + ")",
        status: res.status,
      };
    }
    return {
      ok: true,
      optional: false,
      assignmentId: text(row && (row.assignmentId || row.id)) || null,
      error: null,
      status: res.status,
    };
  } catch (e: any) {
    return {
      ok: false,
      optional: false,
      assignmentId: null,
      error: e && e.message ? String(e.message) : "Assign request failed",
      status: 0,
    };
  }
}

export type PrintPdfResult =
  | { ok: true; kind: "pdf"; blob: Blob; filename: string }
  | { ok: true; kind: "url"; url: string }
  | { ok: false; error: string; status: number; pending: boolean };

function filenameFromDisposition(header: string | null): string {
  const raw = String(header || "");
  const star = /filename\*=UTF-8''([^;]+)/i.exec(raw);
  if (star && star[1]) {
    try {
      return decodeURIComponent(star[1].trim());
    } catch {
      return star[1].trim();
    }
  }
  const quoted = /filename="([^"]+)"/i.exec(raw);
  if (quoted && quoted[1]) return quoted[1];
  const plain = /filename=([^;]+)/i.exec(raw);
  if (plain && plain[1]) return plain[1].trim().replace(/^["']|["']$/g, "");
  return "collection-letter.pdf";
}

export async function printCollectionLettersPdf(
  body: LetterActionBody,
  fetcher: typeof fetch = fetch
): Promise<PrintPdfResult> {
  try {
    const res = await fetcher(LETTERS_PDF_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/pdf, application/json" },
      body: JSON.stringify({
        letterTypeId: body.letterTypeId,
        key: body.key,
        invoiceIds: body.invoiceIds,
      }),
    });
    const contentType = String(res.headers.get("content-type") || "").toLowerCase();
    if (res.status === 401) {
      return { ok: false, pending: false, status: 401, error: "Unauthorized" };
    }
    if (contentType.indexOf("application/pdf") >= 0) {
      if (!res.ok) {
        return { ok: false, pending: false, status: res.status, error: "PDF failed (" + res.status + ")" };
      }
      const blob = await res.blob();
      return {
        ok: true,
        kind: "pdf",
        blob: blob,
        filename: filenameFromDisposition(res.headers.get("content-disposition")),
      };
    }
    const payload = await res.json().catch(function () {
      return null;
    });
    const row = asRecord(payload);
    if (!res.ok) {
      return {
        ok: false,
        pending: false,
        status: res.status,
        error: text(row && row.error) || "PDF failed (" + res.status + ")",
      };
    }
    const url = text(row && (row.url || row.href));
    if (url) return { ok: true, kind: "url", url: url };
    return {
      ok: false,
      pending: false,
      status: res.status,
      error: "PDF API did not return application/pdf or { url }",
    };
  } catch (e: any) {
    return {
      ok: false,
      pending: false,
      status: 0,
      error: e && e.message ? String(e.message) : "PDF request failed",
    };
  }
}

export type LetterBlastBody = LetterActionBody & {
  preview?: boolean;
  overrides?: Record<string, string>;
  customers?: { customerId: string; invoiceIds: string[] }[];
};

export function buildLetterBlastBody(
  type: LetterType,
  invoiceIds: string[],
  overrides?: Record<string, string> | null,
  preview?: boolean,
  packs?: { customerId: string; invoiceIds: string[] }[] | null
): LetterBlastBody {
  const body: LetterBlastBody = buildLetterActionBody(type, invoiceIds);
  if (preview) body.preview = true;
  if (overrides && Object.keys(overrides).length) body.overrides = overrides;
  if (packs && packs.length) {
    body.customers = packs.map(function (pack) {
      return { customerId: pack.customerId, invoiceIds: pack.invoiceIds.slice() };
    });
  }
  return body;
}

export async function postCollectionLetterBlast(
  body: LetterBlastBody,
  fetcher: typeof fetch = fetch
): Promise<{ ok: boolean; status: number; error: string | null; result: LetterBlastResult | null }> {
  try {
    const res = await fetcher(LETTERS_BLAST_EMAIL_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.status === 401) {
      return { ok: false, status: 401, error: "Unauthorized", result: null };
    }
    const payload = await res.json().catch(function () {
      return null;
    });
    const row = asRecord(payload);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: text(row && row.error) || "Blast email failed (" + res.status + ")",
        result: null,
      };
    }
    return {
      ok: true,
      status: res.status,
      error: null,
      result: payload as LetterBlastResult,
    };
  } catch (e: any) {
    return {
      ok: false,
      status: 0,
      error: e && e.message ? String(e.message) : "Blast email request failed",
      result: null,
    };
  }
}

export type LetterSendListResult = {
  events: LetterSendEvent[];
  sendMode: LetterSendMode;
  liveSendEnabled: boolean;
  error: string | null;
  status: number;
};

export async function fetchLetterSends(
  query?: { customerId?: string; limit?: number } | null,
  fetcher: typeof fetch = fetch
): Promise<LetterSendListResult> {
  const params = new URLSearchParams();
  if (query && query.customerId) params.set("customerId", query.customerId);
  if (query && query.limit) params.set("limit", String(query.limit));
  const qs = params.toString();
  try {
    const res = await fetcher(LETTERS_SENDS_PATH + (qs ? "?" + qs : ""), { cache: "no-store" });
    if (res.status === 401) {
      return { events: [], sendMode: "mock", liveSendEnabled: false, error: "Unauthorized", status: 401 };
    }
    const payload = await res.json().catch(function () {
      return null;
    });
    const row = asRecord(payload);
    if (!res.ok) {
      return {
        events: [],
        sendMode: "mock",
        liveSendEnabled: false,
        error: text(row && row.error) || "Send history failed (" + res.status + ")",
        status: res.status,
      };
    }
    const events = row && Array.isArray(row.events) ? (row.events as LetterSendEvent[]) : [];
    const sendMode = row && text(row.sendMode) === "dry_run" ? "dry_run" : "mock";
    return {
      events: events,
      sendMode: sendMode,
      liveSendEnabled: !!(row && row.liveSendEnabled),
      error: null,
      status: res.status,
    };
  } catch (e: any) {
    return {
      events: [],
      sendMode: "mock",
      liveSendEnabled: false,
      error: e && e.message ? String(e.message) : "Send history request failed",
      status: 0,
    };
  }
}

export function triggerPdfDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename || "collection-letter.pdf";
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(function () {
    URL.revokeObjectURL(url);
  }, 1000);
}
