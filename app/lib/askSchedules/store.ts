import { publicStoredLastError, todoSetupMessage } from "../auth/setupHttpCopy";
import { getSql } from "../db";
import { ensureAskSavedSchema, getSavedPrompt } from "../askSaved/store";
import { isUuid, newId } from "../askSaved/ids";
import { normalizeMode } from "../askSaved/normalize";
import {
  mergeRecipients,
  normalizeAskSendTime,
  normalizeAskTimezone,
  normalizeCadence,
  normalizeExtraRecipients,
  normalizeOwnerEmail,
  requireOwnerEmail,
} from "./normalize";
import {
  ASK_SCHEDULE_DEFAULT_CADENCE,
  ASK_SCHEDULE_DEFAULT_SEND_TIME,
  ASK_SCHEDULE_DEFAULT_TIMEZONE,
  ASK_SCHEDULE_LIST_MAX,
  type AskSchedule,
} from "./types";

function isPermissionError(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

export const ASK_SCHEDULE_SETUP_TODO =
  "TODO(backend): create public.ask_mike_schedules and ask_mike_schedule_send_log as the database owner (see app/lib/askSchedules/schema.sql), then GRANT SELECT/INSERT/UPDATE/DELETE to the app role.";

export const ASK_SCHEDULE_SETUP_PUBLIC =
  "Ask Mike schedules aren't available yet. An administrator needs to finish setup.";

export const ASK_SCHEDULE_LAST_ERROR_PUBLIC =
  "The last scheduled Ask Mike send failed. Try again or check the recipient list.";

export function askScheduleLastErrorFromRow(row: { last_error?: unknown } | null | undefined): string | null {
  return publicStoredLastError(row && row.last_error, ASK_SCHEDULE_LAST_ERROR_PUBLIC);
}

export function askScheduleDbSetupError(e?: any) {
  const msg = e && e.message ? String(e.message) : "";
  return todoSetupMessage(msg, ASK_SCHEDULE_SETUP_TODO);
}

function requireOwnerId(value: unknown): string {
  const id = String(value || "").trim();
  if (!id) throw new Error("Sign in is required to schedule Ask Mike prompts");
  return id.slice(0, 80);
}

function boolish(value: unknown, fallback: boolean) {
  if (value === true || value === "t" || value === "true") return true;
  if (value === false || value === "f" || value === "false") return false;
  return fallback;
}

function iso(value: unknown): string {
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const d = new Date(String(value || ""));
  if (!isNaN(d.getTime())) return d.toISOString();
  return new Date().toISOString();
}

function isoOrNull(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const text = String(value);
  return text || null;
}

export function rowToSchedule(row: any): AskSchedule {
  const ownerEmail = normalizeOwnerEmail(row && row.owner_email);
  const extraRecipients = normalizeExtraRecipients(row && row.extra_recipients);
  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    userId: String(row.user_id || ""),
    savedPromptId: String(row.saved_prompt_id),
    promptName: String(row.prompt_name || row.name || "Untitled prompt"),
    prompt: String(row.prompt || ""),
    mode: normalizeMode(row.mode),
    cadence: normalizeCadence(row && row.cadence),
    sendTime: normalizeAskSendTime(row && row.send_time),
    timezone: normalizeAskTimezone(row && row.tz_name),
    enabled: boolish(row && row.enabled, true),
    ownerEmail: ownerEmail,
    extraRecipients: extraRecipients,
    recipients: mergeRecipients(ownerEmail, extraRecipients),
    lastSentAt: isoOrNull(row && row.last_sent_at),
    lastError: askScheduleLastErrorFromRow(row),
    lastSentLocalDate: row && row.last_sent_local_date ? String(row.last_sent_local_date) : null,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

export async function ensureAskScheduleSchema() {
  await ensureAskSavedSchema();
  const sql = getSql();
  try {
    await sql`SELECT 1 FROM public.ask_mike_schedules LIMIT 0`;
    await sql`SELECT 1 FROM public.ask_mike_schedule_send_log LIMIT 0`;
    return;
  } catch (probeErr: any) {
    if (isPermissionError(probeErr) && !isMissingRelation(probeErr)) {
      throw new Error(askScheduleDbSetupError(probeErr));
    }
    if (!isMissingRelation(probeErr) && !isPermissionError(probeErr)) {
      throw probeErr;
    }
  }
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS public.ask_mike_schedules (
        id uuid PRIMARY KEY,
        tenant_id uuid NOT NULL REFERENCES public.tenants(id),
        user_id text NOT NULL,
        saved_prompt_id uuid NOT NULL REFERENCES public.ask_mike_saved_prompts(id) ON DELETE CASCADE,
        cadence text NOT NULL DEFAULT 'weekdays',
        send_time text NOT NULL DEFAULT '07:00',
        tz_name text NOT NULL DEFAULT 'America/New_York',
        enabled boolean NOT NULL DEFAULT true,
        owner_email text NOT NULL DEFAULT '',
        extra_recipients jsonb NOT NULL DEFAULT '[]'::jsonb,
        last_sent_at timestamptz,
        last_sent_local_date text,
        last_error text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS ask_mike_schedules_enabled_idx
      ON public.ask_mike_schedules (tenant_id, enabled)
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS ask_mike_schedules_owner_idx
      ON public.ask_mike_schedules (tenant_id, user_id, updated_at DESC)
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS public.ask_mike_schedule_send_log (
        id serial PRIMARY KEY,
        schedule_id uuid NOT NULL REFERENCES public.ask_mike_schedules(id) ON DELETE CASCADE,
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
  } catch (e: any) {
    if (isPermissionError(e)) {
      throw new Error(askScheduleDbSetupError(e));
    }
    throw e;
  }
}

async function ownerCount(tenantId: string, userId: string): Promise<number> {
  const sql = getSql();
  const rows = await sql`
    SELECT COUNT(*)::int AS n
    FROM public.ask_mike_schedules
    WHERE tenant_id = ${tenantId}::uuid
      AND user_id = ${userId}
  `;
  const n = rows && rows[0] ? Number((rows[0] as { n?: unknown }).n) : 0;
  return Number.isFinite(n) ? n : 0;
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

export async function listAskSchedules(tenantId: string | string[], userId: string): Promise<AskSchedule[]> {
  const tenantIds = normalizeTenantIds(tenantId);
  if (!tenantIds.length) throw new Error("Select a tenant");
  const owner = requireOwnerId(userId);
  await ensureAskScheduleSchema();
  const sql = getSql();
  try {
    const rows =
      tenantIds.length === 1
        ? await sql`
            SELECT
              s.id,
              s.tenant_id,
              s.user_id,
              s.saved_prompt_id,
              s.cadence,
              s.send_time,
              s.tz_name,
              s.enabled,
              s.owner_email,
              s.extra_recipients,
              s.last_sent_at,
              s.last_sent_local_date,
              s.last_error,
              s.created_at,
              s.updated_at,
              p.name AS prompt_name,
              p.prompt,
              p.mode
            FROM public.ask_mike_schedules s
            INNER JOIN public.ask_mike_saved_prompts p ON p.id = s.saved_prompt_id
            WHERE s.tenant_id = ${tenantIds[0]}::uuid
              AND s.user_id = ${owner}
              AND p.tenant_id = ${tenantIds[0]}::uuid
              AND p.user_id = ${owner}
            ORDER BY s.updated_at DESC
            LIMIT ${ASK_SCHEDULE_LIST_MAX}
          `
        : await sql`
            SELECT
              s.id,
              s.tenant_id,
              s.user_id,
              s.saved_prompt_id,
              s.cadence,
              s.send_time,
              s.tz_name,
              s.enabled,
              s.owner_email,
              s.extra_recipients,
              s.last_sent_at,
              s.last_sent_local_date,
              s.last_error,
              s.created_at,
              s.updated_at,
              p.name AS prompt_name,
              p.prompt,
              p.mode
            FROM public.ask_mike_schedules s
            INNER JOIN public.ask_mike_saved_prompts p ON p.id = s.saved_prompt_id
            WHERE s.tenant_id = ANY(${tenantIds}::uuid[])
              AND s.user_id = ${owner}
              AND p.tenant_id = ANY(${tenantIds}::uuid[])
              AND p.user_id = ${owner}
            ORDER BY s.updated_at DESC
            LIMIT ${ASK_SCHEDULE_LIST_MAX}
          `;
    const out: AskSchedule[] = [];
    for (let i = 0; i < rows.length; i++) out.push(rowToSchedule(rows[i]));
    return out;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(askScheduleDbSetupError(e));
    }
    throw e;
  }
}

export async function lastOwnerEmail(tenantId: string | string[], userId: string): Promise<string | null> {
  const tenantIds = normalizeTenantIds(tenantId);
  if (!tenantIds.length) return null;
  const owner = requireOwnerId(userId);
  await ensureAskScheduleSchema();
  const sql = getSql();
  try {
    const rows =
      tenantIds.length === 1
        ? await sql`
            SELECT owner_email
            FROM public.ask_mike_schedules
            WHERE tenant_id = ${tenantIds[0]}::uuid
              AND user_id = ${owner}
              AND owner_email IS NOT NULL
              AND TRIM(owner_email) <> ''
            ORDER BY updated_at DESC
            LIMIT 1
          `
        : await sql`
            SELECT owner_email
            FROM public.ask_mike_schedules
            WHERE tenant_id = ANY(${tenantIds}::uuid[])
              AND user_id = ${owner}
              AND owner_email IS NOT NULL
              AND TRIM(owner_email) <> ''
            ORDER BY updated_at DESC
            LIMIT 1
          `;
    const email = rows && rows[0] ? normalizeOwnerEmail((rows[0] as { owner_email?: unknown }).owner_email) : "";
    return email || null;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(askScheduleDbSetupError(e));
    }
    throw e;
  }
}

export async function getAskSchedule(
  tenantId: string | string[],
  userId: string,
  id: string
): Promise<AskSchedule | null> {
  const tenantIds = normalizeTenantIds(tenantId);
  if (!tenantIds.length || !isUuid(id)) return null;
  const owner = requireOwnerId(userId);
  await ensureAskScheduleSchema();
  const sql = getSql();
  try {
    const rows =
      tenantIds.length === 1
        ? await sql`
            SELECT
              s.id,
              s.tenant_id,
              s.user_id,
              s.saved_prompt_id,
              s.cadence,
              s.send_time,
              s.tz_name,
              s.enabled,
              s.owner_email,
              s.extra_recipients,
              s.last_sent_at,
              s.last_sent_local_date,
              s.last_error,
              s.created_at,
              s.updated_at,
              p.name AS prompt_name,
              p.prompt,
              p.mode
            FROM public.ask_mike_schedules s
            INNER JOIN public.ask_mike_saved_prompts p ON p.id = s.saved_prompt_id
            WHERE s.id = ${id}::uuid
              AND s.tenant_id = ${tenantIds[0]}::uuid
              AND s.user_id = ${owner}
              AND p.tenant_id = ${tenantIds[0]}::uuid
              AND p.user_id = ${owner}
            LIMIT 1
          `
        : await sql`
            SELECT
              s.id,
              s.tenant_id,
              s.user_id,
              s.saved_prompt_id,
              s.cadence,
              s.send_time,
              s.tz_name,
              s.enabled,
              s.owner_email,
              s.extra_recipients,
              s.last_sent_at,
              s.last_sent_local_date,
              s.last_error,
              s.created_at,
              s.updated_at,
              p.name AS prompt_name,
              p.prompt,
              p.mode
            FROM public.ask_mike_schedules s
            INNER JOIN public.ask_mike_saved_prompts p ON p.id = s.saved_prompt_id
            WHERE s.id = ${id}::uuid
              AND s.tenant_id = ANY(${tenantIds}::uuid[])
              AND s.user_id = ${owner}
              AND p.tenant_id = ANY(${tenantIds}::uuid[])
              AND p.user_id = ${owner}
            LIMIT 1
          `;
    return rows && rows[0] ? rowToSchedule(rows[0]) : null;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(askScheduleDbSetupError(e));
    }
    throw e;
  }
}

export async function createAskSchedule(opts: {
  tenantId: string | string[];
  userId: string;
  savedPromptId: unknown;
  cadence?: unknown;
  sendTime?: unknown;
  ownerEmail: unknown;
  extraRecipients?: unknown;
  enabled?: unknown;
}): Promise<AskSchedule> {
  const tenantIds = normalizeTenantIds(opts.tenantId);
  if (!tenantIds.length) throw new Error("Select a tenant");
  const owner = requireOwnerId(opts.userId);
  const promptId = String(opts.savedPromptId || "").trim();
  if (!isUuid(promptId)) throw new Error("Pick a saved prompt");
  const saved = await getSavedPrompt(tenantIds, owner, promptId);
  if (!saved) throw new Error("Saved prompt not found");
  const writeTenantId = saved.tenantId;
  const ownerEmail = requireOwnerEmail(opts.ownerEmail);
  const extraRecipients = normalizeExtraRecipients(opts.extraRecipients);
  const cadence = normalizeCadence(opts.cadence);
  const sendTime = normalizeAskSendTime(opts.sendTime);
  const timezone = ASK_SCHEDULE_DEFAULT_TIMEZONE;
  const enabled = opts.enabled !== false;
  if (enabled && !mergeRecipients(ownerEmail, extraRecipients).length) {
    throw new Error("Add at least one recipient");
  }
  await ensureAskScheduleSchema();
  const n = await ownerCount(writeTenantId, owner);
  if (n >= ASK_SCHEDULE_LIST_MAX) {
    throw new Error("Schedule list is full (" + ASK_SCHEDULE_LIST_MAX + "). Delete one before adding another.");
  }
  const id = newId();
  const extrasJson = JSON.stringify(extraRecipients);
  const sql = getSql();
  try {
    const rows = await sql`
      INSERT INTO public.ask_mike_schedules (
        id, tenant_id, user_id, saved_prompt_id, cadence, send_time, tz_name,
        enabled, owner_email, extra_recipients, created_at, updated_at
      ) VALUES (
        ${id}::uuid,
        ${writeTenantId}::uuid,
        ${owner},
        ${promptId}::uuid,
        ${cadence},
        ${sendTime},
        ${timezone},
        ${enabled},
        ${ownerEmail},
        ${extrasJson}::jsonb,
        now(),
        now()
      )
      RETURNING
        id, tenant_id, user_id, saved_prompt_id, cadence, send_time, tz_name,
        enabled, owner_email, extra_recipients, last_sent_at, last_sent_local_date,
        last_error, created_at, updated_at
    `;
    const row = rows && rows[0] ? rows[0] : null;
    if (!row) throw new Error("Could not save schedule");
    return rowToSchedule({
      ...row,
      prompt_name: saved.name,
      prompt: saved.prompt,
      mode: saved.mode,
    });
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(askScheduleDbSetupError(e));
    }
    throw e;
  }
}

export async function updateAskSchedule(opts: {
  tenantId: string | string[];
  userId: string;
  id: string;
  savedPromptId?: unknown;
  cadence?: unknown;
  sendTime?: unknown;
  ownerEmail?: unknown;
  extraRecipients?: unknown;
  enabled?: unknown;
}): Promise<AskSchedule | null> {
  const existing = await getAskSchedule(opts.tenantId, opts.userId, opts.id);
  if (!existing) return null;
  const owner = requireOwnerId(opts.userId);
  let savedPromptId = existing.savedPromptId;
  let promptName = existing.promptName;
  let prompt = existing.prompt;
  let mode = existing.mode;
  if (opts.savedPromptId != null) {
    const nextId = String(opts.savedPromptId || "").trim();
    if (!isUuid(nextId)) throw new Error("Pick a saved prompt");
    const saved = await getSavedPrompt(existing.tenantId, owner, nextId);
    if (!saved) throw new Error("Saved prompt not found");
    savedPromptId = saved.id;
    promptName = saved.name;
    prompt = saved.prompt;
    mode = saved.mode;
  }
  const ownerEmail = opts.ownerEmail != null ? requireOwnerEmail(opts.ownerEmail) : existing.ownerEmail;
  const extraRecipients =
    opts.extraRecipients != null ? normalizeExtraRecipients(opts.extraRecipients) : existing.extraRecipients;
  const cadence = opts.cadence != null ? normalizeCadence(opts.cadence) : existing.cadence;
  const sendTime = opts.sendTime != null ? normalizeAskSendTime(opts.sendTime) : existing.sendTime;
  const enabled = opts.enabled != null ? opts.enabled === true : existing.enabled;
  if (enabled && !mergeRecipients(ownerEmail, extraRecipients).length) {
    throw new Error("Add at least one recipient");
  }
  const extrasJson = JSON.stringify(extraRecipients);
  const sql = getSql();
  try {
    const rows = await sql`
      UPDATE public.ask_mike_schedules
      SET saved_prompt_id = ${savedPromptId}::uuid,
          cadence = ${cadence},
          send_time = ${sendTime},
          tz_name = ${ASK_SCHEDULE_DEFAULT_TIMEZONE},
          enabled = ${enabled},
          owner_email = ${ownerEmail},
          extra_recipients = ${extrasJson}::jsonb,
          updated_at = now()
      WHERE id = ${opts.id}::uuid
        AND tenant_id = ${existing.tenantId}::uuid
        AND user_id = ${owner}
      RETURNING
        id, tenant_id, user_id, saved_prompt_id, cadence, send_time, tz_name,
        enabled, owner_email, extra_recipients, last_sent_at, last_sent_local_date,
        last_error, created_at, updated_at
    `;
    const row = rows && rows[0] ? rows[0] : null;
    if (!row) return null;
    return rowToSchedule({
      ...row,
      prompt_name: promptName,
      prompt: prompt,
      mode: mode,
    });
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(askScheduleDbSetupError(e));
    }
    throw e;
  }
}

export async function deleteAskSchedule(
  tenantId: string | string[],
  userId: string,
  id: string
): Promise<AskSchedule | null> {
  const existing = await getAskSchedule(tenantId, userId, id);
  if (!existing) return null;
  const owner = requireOwnerId(userId);
  const sql = getSql();
  try {
    const rows = await sql`
      DELETE FROM public.ask_mike_schedules
      WHERE id = ${id}::uuid
        AND tenant_id = ${existing.tenantId}::uuid
        AND user_id = ${owner}
      RETURNING id
    `;
    return rows && rows[0] ? existing : null;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(askScheduleDbSetupError(e));
    }
    throw e;
  }
}

export type ScheduledAskJob = AskSchedule & {
  companyTag: string;
};

function jobFromRow(row: any): ScheduledAskJob | null {
  const companyTag = String(row.company_tag || "").trim();
  const tenantId = String(row.tenant_id || "").trim();
  if (!isUuid(tenantId) || !companyTag) return null;
  return {
    ...rowToSchedule(row),
    companyTag: companyTag,
  };
}

/**
 * Send-test lookup: owner + schedule id, using the schedule's tenant
 * (not the clicking user's current session tenant).
 */
export async function getOwnedAskScheduleJob(userId: string, id: string): Promise<ScheduledAskJob | null> {
  if (!isUuid(id)) return null;
  const owner = requireOwnerId(userId);
  await ensureAskScheduleSchema();
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT
        s.id,
        s.tenant_id,
        s.user_id,
        s.saved_prompt_id,
        s.cadence,
        s.send_time,
        s.tz_name,
        s.enabled,
        s.owner_email,
        s.extra_recipients,
        s.last_sent_at,
        s.last_sent_local_date,
        s.last_error,
        s.created_at,
        s.updated_at,
        p.name AS prompt_name,
        p.prompt,
        p.mode,
        t.company_tag
      FROM public.ask_mike_schedules s
      INNER JOIN public.ask_mike_saved_prompts p ON p.id = s.saved_prompt_id
      INNER JOIN public.tenants t ON t.id = s.tenant_id
      WHERE s.id = ${id}::uuid
        AND s.user_id = ${owner}
        AND t.active IS TRUE
        AND t.deleted_at IS NULL
        AND p.tenant_id = s.tenant_id
        AND p.user_id = s.user_id
      LIMIT 1
    `;
    return rows && rows[0] ? jobFromRow(rows[0]) : null;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(askScheduleDbSetupError(e));
    }
    throw e;
  }
}

export async function listEnabledAskScheduleJobs(): Promise<ScheduledAskJob[]> {
  await ensureAskScheduleSchema();
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT
        s.id,
        s.tenant_id,
        s.user_id,
        s.saved_prompt_id,
        s.cadence,
        s.send_time,
        s.tz_name,
        s.enabled,
        s.owner_email,
        s.extra_recipients,
        s.last_sent_at,
        s.last_sent_local_date,
        s.last_error,
        s.created_at,
        s.updated_at,
        p.name AS prompt_name,
        p.prompt,
        p.mode,
        t.company_tag
      FROM public.ask_mike_schedules s
      INNER JOIN public.ask_mike_saved_prompts p ON p.id = s.saved_prompt_id
      INNER JOIN public.tenants t ON t.id = s.tenant_id
      WHERE s.enabled IS TRUE
        AND t.active IS TRUE
        AND t.deleted_at IS NULL
        AND p.tenant_id = s.tenant_id
        AND p.user_id = s.user_id
    `;
    const out: ScheduledAskJob[] = [];
    for (let i = 0; i < rows.length; i++) {
      const job = jobFromRow(rows[i]);
      if (job) out.push(job);
    }
    return out;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(askScheduleDbSetupError(e));
    }
    throw e;
  }
}

export async function recordAskScheduleSend(opts: {
  scheduleId: string;
  tenantId: string;
  localDate: string | null;
  recipients: string[];
  subject: string;
  ok: boolean;
  error: string | null;
  isTest: boolean;
  updateLastSent: boolean;
}) {
  if (!isUuid(opts.scheduleId) || !isUuid(opts.tenantId)) return;
  await ensureAskScheduleSchema();
  const sql = getSql();
  const recipientsJson = JSON.stringify(opts.recipients);
  const err = opts.error ? String(opts.error).slice(0, 2000) : null;
  await sql`
    INSERT INTO public.ask_mike_schedule_send_log (
      schedule_id, tenant_id, local_date, recipients, subject, ok, error, is_test
    ) VALUES (
      ${opts.scheduleId}::uuid,
      ${opts.tenantId}::uuid,
      ${opts.localDate},
      ${recipientsJson}::jsonb,
      ${opts.subject},
      ${opts.ok},
      ${err},
      ${opts.isTest}
    )
  `;
  if (opts.updateLastSent && opts.ok) {
    const localDate = opts.localDate;
    await sql`
      UPDATE public.ask_mike_schedules
      SET last_sent_at = now(),
          last_sent_local_date = ${localDate},
          last_error = NULL,
          updated_at = now()
      WHERE id = ${opts.scheduleId}::uuid
        AND tenant_id = ${opts.tenantId}::uuid
    `;
    return;
  }
  if (!opts.ok && err) {
    await sql`
      UPDATE public.ask_mike_schedules
      SET last_error = ${err},
          updated_at = now()
      WHERE id = ${opts.scheduleId}::uuid
        AND tenant_id = ${opts.tenantId}::uuid
    `;
  }
}

export function defaultAskScheduleDraft(defaultEmail?: string | null): {
  cadence: string;
  sendTime: string;
  timezone: string;
  enabled: boolean;
  ownerEmail: string;
  extraRecipients: string[];
} {
  return {
    cadence: ASK_SCHEDULE_DEFAULT_CADENCE,
    sendTime: ASK_SCHEDULE_DEFAULT_SEND_TIME,
    timezone: ASK_SCHEDULE_DEFAULT_TIMEZONE,
    enabled: true,
    ownerEmail: defaultEmail || "",
    extraRecipients: [],
  };
}
