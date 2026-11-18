import { todoSetupMessage } from "../auth/setupHttpCopy";
import { getSql } from "../db";
import { isUuid, newId } from "./ids";
import { normalizeMode, normalizeName, requirePrompt } from "./normalize";
import { ASK_SAVED_LIST_MAX, type SavedPrompt } from "./types";

function isPermissionError(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

export const ASK_SAVED_SETUP_TODO =
  "TODO(backend): create public.ask_mike_saved_prompts as the database owner (see app/lib/askSaved/schema.sql), then GRANT SELECT/INSERT/UPDATE/DELETE to the app role.";

export const ASK_SAVED_SETUP_PUBLIC =
  "Saved prompts aren't available yet. An administrator needs to finish setup.";

export function askSavedDbSetupError(e?: any) {
  const msg = e && e.message ? String(e.message) : "";
  return todoSetupMessage(msg, ASK_SAVED_SETUP_TODO);
}

function requireOwnerId(value: unknown): string {
  const id = String(value || "").trim();
  if (!id) throw new Error("Sign in is required to save Ask Mike prompts");
  return id.slice(0, 80);
}

function boolish(value: unknown) {
  return value === true || value === "t" || value === "true";
}

function iso(value: unknown): string {
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const d = new Date(String(value || ""));
  if (!isNaN(d.getTime())) return d.toISOString();
  return new Date().toISOString();
}

function rowToSaved(row: any): SavedPrompt {
  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    userId: String(row.user_id || ""),
    name: String(row.name || "Untitled prompt"),
    prompt: String(row.prompt || ""),
    mode: normalizeMode(row.mode),
    pinned: boolish(row.pinned),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    lastUsedAt: iso(row.last_used_at),
  };
}

export async function ensureAskSavedSchema() {
  const sql = getSql();
  try {
    await sql`SELECT 1 FROM public.ask_mike_saved_prompts LIMIT 0`;
    return;
  } catch (probeErr: any) {
    if (isPermissionError(probeErr) && !isMissingRelation(probeErr)) {
      throw new Error(askSavedDbSetupError(probeErr));
    }
    if (!isMissingRelation(probeErr) && !isPermissionError(probeErr)) {
      throw probeErr;
    }
  }
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS public.ask_mike_saved_prompts (
        id uuid PRIMARY KEY,
        tenant_id uuid NOT NULL REFERENCES public.tenants(id),
        user_id text NOT NULL,
        name text NOT NULL,
        prompt text NOT NULL,
        mode text NOT NULL DEFAULT 'normal',
        pinned boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        last_used_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS ask_mike_saved_prompts_owner_recent_idx
      ON public.ask_mike_saved_prompts (tenant_id, user_id, pinned DESC, last_used_at DESC, updated_at DESC)
    `;
  } catch (e: any) {
    if (isPermissionError(e)) {
      throw new Error(askSavedDbSetupError(e));
    }
    throw e;
  }
}

function normalizeTenantIds(tenantId: string | string[]): string[] {
  const raw = Array.isArray(tenantId) ? tenantId : [tenantId];
  const ids: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const id = String(raw[i] || "").trim();
    if (!isUuid(id)) continue;
    if (ids.indexOf(id) < 0) ids.push(id);
  }
  return ids;
}

async function ownerCount(tenantId: string, userId: string): Promise<number> {
  const sql = getSql();
  const rows = await sql`
    SELECT COUNT(*)::int AS n
    FROM public.ask_mike_saved_prompts
    WHERE tenant_id = ${tenantId}::uuid
      AND user_id = ${userId}
  `;
  const n = rows && rows[0] ? Number((rows[0] as { n?: unknown }).n) : 0;
  return Number.isFinite(n) ? n : 0;
}

export async function listSavedPrompts(tenantId: string | string[], userId: string): Promise<SavedPrompt[]> {
  const tenantIds = normalizeTenantIds(tenantId);
  if (!tenantIds.length) throw new Error("Select a tenant");
  const owner = requireOwnerId(userId);
  await ensureAskSavedSchema();
  const sql = getSql();
  try {
    const rows =
      tenantIds.length === 1
        ? await sql`
            SELECT id, tenant_id, user_id, name, prompt, mode, pinned, created_at, updated_at, last_used_at
            FROM public.ask_mike_saved_prompts
            WHERE tenant_id = ${tenantIds[0]}::uuid
              AND user_id = ${owner}
            ORDER BY pinned DESC, last_used_at DESC, updated_at DESC
            LIMIT ${ASK_SAVED_LIST_MAX}
          `
        : await sql`
            SELECT id, tenant_id, user_id, name, prompt, mode, pinned, created_at, updated_at, last_used_at
            FROM public.ask_mike_saved_prompts
            WHERE tenant_id = ANY(${tenantIds}::uuid[])
              AND user_id = ${owner}
            ORDER BY pinned DESC, last_used_at DESC, updated_at DESC
            LIMIT ${ASK_SAVED_LIST_MAX}
          `;
    const out: SavedPrompt[] = [];
    for (let i = 0; i < rows.length; i++) out.push(rowToSaved(rows[i]));
    return out;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(askSavedDbSetupError(e));
    }
    throw e;
  }
}

export async function getSavedPrompt(
  tenantId: string | string[],
  userId: string,
  id: string
): Promise<SavedPrompt | null> {
  const tenantIds = normalizeTenantIds(tenantId);
  if (!tenantIds.length || !isUuid(id)) return null;
  const owner = requireOwnerId(userId);
  await ensureAskSavedSchema();
  const sql = getSql();
  try {
    const tenantId = tenantIds[0];
    const rows =
      tenantIds.length === 1
        ? await sql`
            SELECT id, tenant_id, user_id, name, prompt, mode, pinned, created_at, updated_at, last_used_at
            FROM public.ask_mike_saved_prompts
            WHERE id = ${id}::uuid
              AND tenant_id = ${tenantId}::uuid
              AND user_id = ${owner}
            LIMIT 1
          `
        : await sql`
            SELECT id, tenant_id, user_id, name, prompt, mode, pinned, created_at, updated_at, last_used_at
            FROM public.ask_mike_saved_prompts
            WHERE id = ${id}::uuid
              AND tenant_id = ANY(${tenantIds}::uuid[])
              AND user_id = ${owner}
            LIMIT 1
          `;
    return rows && rows[0] ? rowToSaved(rows[0]) : null;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(askSavedDbSetupError(e));
    }
    throw e;
  }
}

export async function createSavedPrompt(opts: {
  tenantId: string;
  userId: string;
  name?: unknown;
  prompt: unknown;
  mode?: unknown;
  pinned?: unknown;
}): Promise<SavedPrompt> {
  if (!isUuid(opts.tenantId)) throw new Error("Select a tenant");
  const owner = requireOwnerId(opts.userId);
  const prompt = requirePrompt(opts.prompt);
  const name = normalizeName(opts.name, prompt);
  const mode = normalizeMode(opts.mode);
  const pinned = opts.pinned === true;
  await ensureAskSavedSchema();
  const n = await ownerCount(opts.tenantId, owner);
  if (n >= ASK_SAVED_LIST_MAX) {
    throw new Error("Saved list is full (" + ASK_SAVED_LIST_MAX + "). Delete one before saving another.");
  }
  const id = newId();
  const sql = getSql();
  try {
    const rows = await sql`
      INSERT INTO public.ask_mike_saved_prompts (
        id, tenant_id, user_id, name, prompt, mode, pinned, created_at, updated_at, last_used_at
      ) VALUES (
        ${id}::uuid,
        ${opts.tenantId}::uuid,
        ${owner},
        ${name},
        ${prompt},
        ${mode},
        ${pinned},
        now(),
        now(),
        now()
      )
      RETURNING id, tenant_id, user_id, name, prompt, mode, pinned, created_at, updated_at, last_used_at
    `;
    return rowToSaved(rows[0]);
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(askSavedDbSetupError(e));
    }
    throw e;
  }
}

export async function updateSavedPrompt(opts: {
  tenantId: string | string[];
  userId: string;
  id: string;
  name?: unknown;
  prompt?: unknown;
  mode?: unknown;
  pinned?: unknown;
  lastUsed?: unknown;
}): Promise<SavedPrompt | null> {
  const existing = await getSavedPrompt(opts.tenantId, opts.userId, opts.id);
  if (!existing) return null;
  const owner = requireOwnerId(opts.userId);
  const tenantId = existing.tenantId;
  const prompt = opts.prompt != null ? requirePrompt(opts.prompt) : existing.prompt;
  const name = opts.name != null ? normalizeName(opts.name, prompt) : existing.name;
  const mode = opts.mode != null ? normalizeMode(opts.mode) : existing.mode;
  const pinned = opts.pinned != null ? opts.pinned === true : existing.pinned;
  const touchUsed = opts.lastUsed === true;
  const sql = getSql();
  try {
    const rows = touchUsed
      ? await sql`
          UPDATE public.ask_mike_saved_prompts
          SET name = ${name},
              prompt = ${prompt},
              mode = ${mode},
              pinned = ${pinned},
              updated_at = now(),
              last_used_at = now()
          WHERE id = ${opts.id}::uuid
            AND tenant_id = ${tenantId}::uuid
            AND user_id = ${owner}
          RETURNING id, tenant_id, user_id, name, prompt, mode, pinned, created_at, updated_at, last_used_at
        `
      : await sql`
          UPDATE public.ask_mike_saved_prompts
          SET name = ${name},
              prompt = ${prompt},
              mode = ${mode},
              pinned = ${pinned},
              updated_at = now()
          WHERE id = ${opts.id}::uuid
            AND tenant_id = ${tenantId}::uuid
            AND user_id = ${owner}
          RETURNING id, tenant_id, user_id, name, prompt, mode, pinned, created_at, updated_at, last_used_at
        `;
    return rows && rows[0] ? rowToSaved(rows[0]) : null;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(askSavedDbSetupError(e));
    }
    throw e;
  }
}

export async function deleteSavedPrompt(
  tenantId: string | string[],
  userId: string,
  id: string
): Promise<SavedPrompt | null> {
  const existing = await getSavedPrompt(tenantId, userId, id);
  if (!existing) return null;
  const owner = requireOwnerId(userId);
  const writeTenantId = existing.tenantId;
  const sql = getSql();
  try {
    const rows = await sql`
      DELETE FROM public.ask_mike_saved_prompts
      WHERE id = ${id}::uuid
        AND tenant_id = ${writeTenantId}::uuid
        AND user_id = ${owner}
      RETURNING id
    `;
    return rows && rows[0] ? existing : null;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(askSavedDbSetupError(e));
    }
    throw e;
  }
}
