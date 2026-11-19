import { publicStoredLastError, thrownSetupError, todoSetupMessage } from "../auth/setupHttpCopy";
import { getSql } from "../db";
import { customBriefColumnsReady } from "./customBriefProbe";
import {
  customBriefDbSetupError,
  customBriefNeedsColumns,
  defaultCustomBriefConfig,
  isMissingColumn,
  normalizeCustomBriefPromptIds,
  normalizeCustomBriefUserId,
  pickCustomBriefFromRow,
} from "./customBriefShared";
import { defaultSelectedScorecardIds, getScorecardBrief } from "./scorecards";
import type { BriefingSettings } from "./types";

export const DEFAULT_BRIEFING_TIMEZONE = "America/New_York";
export const DEFAULT_SEND_TIME = "07:00";
export const DEFAULT_DAYS_OF_WEEK = [1, 2, 3, 4, 5];

function parseJsonArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function uniqueStrings(items: string[]): string[] {
  const seen: Record<string, boolean> = {};
  const out: string[] = [];
  for (let i = 0; i < items.length; i++) {
    const v = items[i];
    if (!v || seen[v]) continue;
    seen[v] = true;
    out.push(v);
  }
  return out;
}

export function isLikelyEmail(value: string) {
  const t = value.trim().toLowerCase();
  const at = t.indexOf("@");
  if (at <= 0) return false;
  const dot = t.indexOf(".", at + 1);
  return dot > at + 1 && dot < t.length - 1 && t.indexOf(" ") < 0;
}

export function normalizeRecipients(value: unknown): string[] {
  const raw = parseJsonArray(value);
  const emails: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const text = String(raw[i] || "").trim().toLowerCase();
    if (isLikelyEmail(text)) emails.push(text);
  }
  return uniqueStrings(emails);
}

export function normalizeDaysOfWeek(value: unknown): number[] {
  const raw = parseJsonArray(value);
  const seen: Record<string, boolean> = {};
  const out: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    const n = Number(raw[i]);
    if (!Number.isInteger(n) || n < 0 || n > 6) continue;
    const key = String(n);
    if (seen[key]) continue;
    seen[key] = true;
    out.push(n);
  }
  out.sort(function (a, b) {
    return a - b;
  });
  return out;
}

export function normalizeSendTime(value: unknown): string {
  const text = String(value || "").trim();
  if (!/^[0-9]{1,2}:[0-9]{2}$/.test(text)) return DEFAULT_SEND_TIME;
  const parts = text.split(":");
  const hour = parseInt(parts[0], 10);
  const minute = parseInt(parts[1], 10);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return DEFAULT_SEND_TIME;
  return String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
}

export function normalizeTimezone(value: unknown): string {
  const text = String(value || "").trim();
  if (!text) return DEFAULT_BRIEFING_TIMEZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: text }).format(new Date());
    return text;
  } catch {
    return DEFAULT_BRIEFING_TIMEZONE;
  }
}

export function normalizeSelectedScorecardIds(value: unknown): string[] {
  const raw = parseJsonArray(value);
  const ids: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const id = String(raw[i] || "").trim();
    if (!id) continue;
    if (!getScorecardBrief(id)) continue;
    ids.push(id);
  }
  return uniqueStrings(ids);
}

function boolish(value: unknown, fallback: boolean) {
  if (value === true || value === "t" || value === "true") return true;
  if (value === false || value === "f" || value === "false") return false;
  return fallback;
}

function isoOrNull(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const text = String(value);
  if (!text) return null;
  return text;
}

export function rowToSettings(row: any): BriefingSettings {
  const custom = pickCustomBriefFromRow(row);
  return {
    recipients: normalizeRecipients(row && row.recipients),
    daysOfWeek: normalizeDaysOfWeek(row && row.days_of_week),
    sendTime: normalizeSendTime(row && row.send_time),
    timezone: normalizeTimezone(row && row.tz_name),
    enabled: boolish(row && row.enabled, false),
    selectedScorecardIds: normalizeSelectedScorecardIds(row && row.selected_scorecard_ids),
    customBriefEnabled: custom.customBriefEnabled,
    customBriefPromptIds: custom.customBriefPromptIds,
    customBriefUserId: custom.customBriefUserId,
    lastSentAt: isoOrNull(row && row.last_sent_at),
    lastError: briefingLastErrorFromRow(row),
    lastSentLocalDate: row && row.last_sent_local_date ? String(row.last_sent_local_date) : null,
  };
}

export function defaultBriefingSettings(): BriefingSettings {
  const custom = defaultCustomBriefConfig();
  return {
    recipients: [],
    daysOfWeek: DEFAULT_DAYS_OF_WEEK.slice(),
    sendTime: DEFAULT_SEND_TIME,
    timezone: DEFAULT_BRIEFING_TIMEZONE,
    enabled: false,
    selectedScorecardIds: defaultSelectedScorecardIds(),
    customBriefEnabled: custom.customBriefEnabled,
    customBriefPromptIds: custom.customBriefPromptIds,
    customBriefUserId: custom.customBriefUserId,
    lastSentAt: null,
    lastError: null,
    lastSentLocalDate: null,
  };
}

function isPermissionError(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

export function isBriefingSetupError(e: any) {
  const msg = String((e && e.message) || "");
  return msg.indexOf("TODO(backend)") === 0 || msg.toLowerCase().indexOf("permission denied") >= 0;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function requireTenantUuid(value: unknown): string {
  const id = String(value || "").trim();
  if (!UUID_RE.test(id)) {
    throw new Error("Select a tenant");
  }
  return id;
}

export type TenantBriefingSettings = BriefingSettings & {
  tenantId: string;
  companyTag: string;
};

function rowTenantId(row: any): string {
  return String((row && (row.tenant_id || row.tenantId)) || "").trim();
}

function rowCompanyTag(row: any): string {
  return String((row && (row.company_tag || row.companyTag)) || "").trim();
}

export const BRIEFING_SETUP_TODO =
  "TODO(backend): create public.morning_brief_settings and morning_brief_send_log as the database owner, then GRANT SELECT/INSERT/UPDATE to the app role.";

export const BRIEFING_SETUP_PUBLIC =
  "Morning Brief settings aren't available yet. An administrator needs to finish setup.";

export const BRIEFING_LAST_ERROR_PUBLIC =
  "The last morning brief failed to send. Try again or check the recipient list.";

export function briefingLastErrorFromRow(row: { last_error?: unknown } | null | undefined): string | null {
  return publicStoredLastError(row && row.last_error, BRIEFING_LAST_ERROR_PUBLIC);
}

export function briefingDbSetupError(e?: any) {
  const msg = e && e.message ? String(e.message) : "";
  return todoSetupMessage(msg, BRIEFING_SETUP_TODO);
}

export async function ensureBriefingSchema() {
  // tenant_id already exists in production Neon — do not ALTER ADD it here.
  // Custom Brief columns are owner DDL only (app/lib/briefing/custom-brief.sql). Probe, never ALTER.
  const sql = getSql();
  try {
    await sql`SELECT 1 FROM public.morning_brief_settings LIMIT 0`;
    await sql`SELECT 1 FROM public.morning_brief_send_log LIMIT 0`;
    return;
  } catch (probeErr: any) {
    if (isPermissionError(probeErr) && !isMissingRelation(probeErr)) {
      throw thrownSetupError(BRIEFING_SETUP_TODO, probeErr);
    }
    if (!isMissingRelation(probeErr) && !isPermissionError(probeErr)) {
      throw probeErr;
    }
  }
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS public.morning_brief_settings (
        tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id),
        recipients jsonb NOT NULL DEFAULT '[]'::jsonb,
        days_of_week jsonb NOT NULL DEFAULT '[1,2,3,4,5]'::jsonb,
        send_time text NOT NULL DEFAULT '07:00',
        tz_name text NOT NULL DEFAULT 'America/New_York',
        enabled boolean NOT NULL DEFAULT false,
        selected_scorecard_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
        last_sent_at timestamptz,
        last_sent_local_date text,
        last_error text,
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    await sql`
      ALTER TABLE public.morning_brief_settings
        ADD COLUMN IF NOT EXISTS selected_scorecard_ids jsonb NOT NULL DEFAULT '[]'::jsonb
    `;
    await sql`
      ALTER TABLE public.morning_brief_settings
        ADD COLUMN IF NOT EXISTS last_sent_local_date text
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS public.morning_brief_send_log (
        id serial PRIMARY KEY,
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
      throw thrownSetupError(BRIEFING_SETUP_TODO, e);
    }
    throw e;
  }
}

async function loadRow(tenantId: string) {
  const id = requireTenantUuid(tenantId);
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT * FROM public.morning_brief_settings
      WHERE tenant_id = ${id}::uuid
      LIMIT 1
    `;
    return rows && rows[0] ? rows[0] : null;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw thrownSetupError(BRIEFING_SETUP_TODO, e);
    }
    throw e;
  }
}

export async function loadBriefingSettings(tenantId: string): Promise<BriefingSettings | null> {
  await ensureBriefingSchema();
  const row = await loadRow(tenantId);
  return row ? rowToSettings(row) : null;
}

export async function getBriefingSettings(tenantId: string): Promise<BriefingSettings> {
  const settings = await loadBriefingSettings(tenantId);
  return settings || defaultBriefingSettings();
}

export async function listBriefingTenantSettings(): Promise<TenantBriefingSettings[]> {
  await ensureBriefingSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT s.*, t.company_tag
    FROM public.morning_brief_settings s
    INNER JOIN public.tenants t ON t.id = s.tenant_id
    WHERE t.active IS TRUE
      AND t.deleted_at IS NULL
  `;
  const out: TenantBriefingSettings[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const tenantId = rowTenantId(row);
    const companyTag = rowCompanyTag(row);
    if (!UUID_RE.test(tenantId) || !companyTag) continue;
    const settings = rowToSettings(row);
    out.push({
      tenantId: tenantId,
      companyTag: companyTag,
      recipients: settings.recipients,
      daysOfWeek: settings.daysOfWeek,
      sendTime: settings.sendTime,
      timezone: settings.timezone,
      enabled: settings.enabled,
      selectedScorecardIds: settings.selectedScorecardIds,
      customBriefEnabled: settings.customBriefEnabled,
      customBriefPromptIds: settings.customBriefPromptIds,
      customBriefUserId: settings.customBriefUserId,
      lastSentAt: settings.lastSentAt,
      lastError: settings.lastError,
      lastSentLocalDate: settings.lastSentLocalDate,
    });
  }
  return out;
}

export async function saveBriefingSettings(
  tenantId: string,
  patch: {
    recipients: string[];
    daysOfWeek: number[];
    sendTime: string;
    timezone: string;
    enabled: boolean;
    selectedScorecardIds: string[];
    customBriefEnabled?: boolean;
    customBriefPromptIds?: string[];
    customBriefUserId?: string | null;
  }
): Promise<BriefingSettings> {
  const id = requireTenantUuid(tenantId);
  await ensureBriefingSchema();
  const sql = getSql();
  const recipients = normalizeRecipients(patch.recipients);
  const daysOfWeek = normalizeDaysOfWeek(patch.daysOfWeek);
  const sendTime = normalizeSendTime(patch.sendTime);
  const timezone = normalizeTimezone(patch.timezone);
  const selectedScorecardIds = normalizeSelectedScorecardIds(patch.selectedScorecardIds);
  const customBriefEnabled = patch.customBriefEnabled === true;
  const customBriefPromptIds = normalizeCustomBriefPromptIds(patch.customBriefPromptIds);
  const customBriefUserId = normalizeCustomBriefUserId(patch.customBriefUserId);
  const recipientsJson = JSON.stringify(recipients);
  const daysJson = JSON.stringify(daysOfWeek);
  const idsJson = JSON.stringify(selectedScorecardIds);
  const customIdsJson = JSON.stringify(customBriefPromptIds);
  let writeCustom = false;
  try {
    writeCustom = await customBriefColumnsReady();
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw thrownSetupError(BRIEFING_SETUP_TODO, e);
    }
    throw e;
  }
  if (
    !writeCustom &&
    customBriefNeedsColumns({
      customBriefEnabled: customBriefEnabled,
      customBriefPromptIds: customBriefPromptIds,
      customBriefUserId: customBriefUserId,
    })
  ) {
    throw new Error(customBriefDbSetupError());
  }
  try {
    if (writeCustom) {
      const updatedCustom = await sql`
        UPDATE public.morning_brief_settings
        SET recipients = ${recipientsJson}::jsonb,
            days_of_week = ${daysJson}::jsonb,
            send_time = ${sendTime},
            tz_name = ${timezone},
            enabled = ${patch.enabled},
            selected_scorecard_ids = ${idsJson}::jsonb,
            custom_brief_enabled = ${customBriefEnabled},
            custom_brief_prompt_ids = ${customIdsJson}::jsonb,
            custom_brief_user_id = ${customBriefUserId},
            updated_at = now()
        WHERE tenant_id = ${id}::uuid
        RETURNING *
      `;
      if (updatedCustom && updatedCustom[0]) return rowToSettings(updatedCustom[0]);
      const insertedCustom = await sql`
        INSERT INTO public.morning_brief_settings (
          tenant_id, recipients, days_of_week, send_time, tz_name, enabled, selected_scorecard_ids,
          custom_brief_enabled, custom_brief_prompt_ids, custom_brief_user_id, updated_at
        ) VALUES (
          ${id}::uuid,
          ${recipientsJson}::jsonb,
          ${daysJson}::jsonb,
          ${sendTime},
          ${timezone},
          ${patch.enabled},
          ${idsJson}::jsonb,
          ${customBriefEnabled},
          ${customIdsJson}::jsonb,
          ${customBriefUserId},
          now()
        )
        ON CONFLICT (tenant_id) DO UPDATE SET
          recipients = EXCLUDED.recipients,
          days_of_week = EXCLUDED.days_of_week,
          send_time = EXCLUDED.send_time,
          tz_name = EXCLUDED.tz_name,
          enabled = EXCLUDED.enabled,
          selected_scorecard_ids = EXCLUDED.selected_scorecard_ids,
          custom_brief_enabled = EXCLUDED.custom_brief_enabled,
          custom_brief_prompt_ids = EXCLUDED.custom_brief_prompt_ids,
          custom_brief_user_id = EXCLUDED.custom_brief_user_id,
          updated_at = now()
        RETURNING *
      `;
      return insertedCustom && insertedCustom[0] ? rowToSettings(insertedCustom[0]) : defaultBriefingSettings();
    }
    const updated = await sql`
    UPDATE public.morning_brief_settings
    SET recipients = ${recipientsJson}::jsonb,
        days_of_week = ${daysJson}::jsonb,
        send_time = ${sendTime},
        tz_name = ${timezone},
        enabled = ${patch.enabled},
        selected_scorecard_ids = ${idsJson}::jsonb,
        updated_at = now()
    WHERE tenant_id = ${id}::uuid
    RETURNING *
  `;
    if (updated && updated[0]) return rowToSettings(updated[0]);
    const inserted = await sql`
    INSERT INTO public.morning_brief_settings (
      tenant_id, recipients, days_of_week, send_time, tz_name, enabled, selected_scorecard_ids, updated_at
    ) VALUES (
      ${id}::uuid,
      ${recipientsJson}::jsonb,
      ${daysJson}::jsonb,
      ${sendTime},
      ${timezone},
      ${patch.enabled},
      ${idsJson}::jsonb,
      now()
    )
    ON CONFLICT (tenant_id) DO UPDATE SET
      recipients = EXCLUDED.recipients,
      days_of_week = EXCLUDED.days_of_week,
      send_time = EXCLUDED.send_time,
      tz_name = EXCLUDED.tz_name,
      enabled = EXCLUDED.enabled,
      selected_scorecard_ids = EXCLUDED.selected_scorecard_ids,
      updated_at = now()
    RETURNING *
  `;
    return inserted && inserted[0] ? rowToSettings(inserted[0]) : defaultBriefingSettings();
  } catch (e: any) {
    if (isMissingColumn(e) && customBriefNeedsColumns({
      customBriefEnabled: customBriefEnabled,
      customBriefPromptIds: customBriefPromptIds,
      customBriefUserId: customBriefUserId,
    })) {
      throw new Error(customBriefDbSetupError(e));
    }
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw thrownSetupError(BRIEFING_SETUP_TODO, e);
    }
    throw e;
  }
}

export async function recordBriefSend(opts: {
  tenantId: string;
  localDate: string | null;
  recipients: string[];
  subject: string;
  ok: boolean;
  error: string | null;
  isTest: boolean;
  updateLastSent: boolean;
}) {
  const tenantId = requireTenantUuid(opts.tenantId);
  await ensureBriefingSchema();
  const sql = getSql();
  const recipientsJson = JSON.stringify(opts.recipients);
  const err = opts.error ? String(opts.error).slice(0, 2000) : null;
  await sql`
    INSERT INTO public.morning_brief_send_log (
      tenant_id, local_date, recipients, subject, ok, error, is_test
    ) VALUES (
      ${tenantId}::uuid,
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
      UPDATE public.morning_brief_settings
      SET last_sent_at = now(),
          last_sent_local_date = ${localDate},
          last_error = NULL,
          updated_at = now()
      WHERE tenant_id = ${tenantId}::uuid
    `;
    return;
  }
  if (!opts.ok && err) {
    await sql`
      UPDATE public.morning_brief_settings
      SET last_error = ${err},
          updated_at = now()
      WHERE tenant_id = ${tenantId}::uuid
    `;
  }
}

export type ZonedClock = {
  weekday: number;
  minutes: number;
  localDate: string;
  hhmm: string;
};

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function zonedClock(now: Date, timeZone: string): ZonedClock {
  const tz = normalizeTimezone(timeZone);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const map: Record<string, string> = {};
  for (let i = 0; i < parts.length; i++) {
    map[parts[i].type] = parts[i].value;
  }
  let hour = parseInt(map.hour || "0", 10);
  if (hour === 24) hour = 0;
  const minute = parseInt(map.minute || "0", 10);
  const weekdayName = map.weekday || "Mon";
  const weekday = WEEKDAY_INDEX[weekdayName] != null ? WEEKDAY_INDEX[weekdayName] : 1;
  const hhmm = String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
  return {
    weekday: weekday,
    minutes: hour * 60 + minute,
    localDate: (map.year || "1970") + "-" + (map.month || "01") + "-" + (map.day || "01"),
    hhmm: hhmm,
  };
}

export function sendTimeToMinutes(sendTime: string) {
  const normalized = normalizeSendTime(sendTime);
  const parts = normalized.split(":");
  return parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
}

export function isBriefDue(settings: BriefingSettings, now: Date) {
  if (!settings.enabled) return { due: false, reason: "disabled" as const, clock: zonedClock(now, settings.timezone) };
  const clock = zonedClock(now, settings.timezone);
  let dayOk = false;
  for (let i = 0; i < settings.daysOfWeek.length; i++) {
    if (settings.daysOfWeek[i] === clock.weekday) {
      dayOk = true;
      break;
    }
  }
  if (!dayOk) return { due: false, reason: "wrong_day" as const, clock: clock };
  if (clock.minutes < sendTimeToMinutes(settings.sendTime)) {
    return { due: false, reason: "before_send_time" as const, clock: clock };
  }
  if (settings.lastSentLocalDate && settings.lastSentLocalDate === clock.localDate) {
    return { due: false, reason: "already_sent" as const, clock: clock };
  }
  return { due: true, reason: "due" as const, clock: clock };
}
