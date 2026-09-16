import { getSql } from "../db";
import {
  DEFAULT_BRIEFING_TIMEZONE,
  DEFAULT_DAYS_OF_WEEK,
  DEFAULT_SEND_TIME,
  normalizeDaysOfWeek,
  normalizeRecipients,
  normalizeSendTime,
  normalizeTimezone,
  sendTimeToMinutes,
  zonedClock,
} from "../briefing/settings";
import { isUuid } from "./ids";
import { ensureReportsSchema, getReport, reportsDbSetupError } from "./schema";
import { normalizeDoc } from "./normalize";
import type { ReportDoc, ReportSchedule } from "./types";

function isPermissionError(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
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
  return text || null;
}

export function defaultReportSchedule(): ReportSchedule {
  return {
    recipients: [],
    daysOfWeek: DEFAULT_DAYS_OF_WEEK.slice(),
    sendTime: DEFAULT_SEND_TIME,
    timezone: DEFAULT_BRIEFING_TIMEZONE,
    enabled: false,
    attachPdf: true,
    attachCsv: false,
    lastSentAt: null,
    lastError: null,
    lastSentLocalDate: null,
  };
}

function rowToSchedule(row: any): ReportSchedule {
  return {
    recipients: normalizeRecipients(row && row.recipients),
    daysOfWeek: normalizeDaysOfWeek(row && row.days_of_week),
    sendTime: normalizeSendTime(row && row.send_time),
    timezone: normalizeTimezone(row && row.tz_name),
    enabled: boolish(row && row.enabled, false),
    attachPdf: boolish(row && row.attach_pdf, true),
    attachCsv: boolish(row && row.attach_csv, false),
    lastSentAt: isoOrNull(row && row.last_sent_at),
    lastError: row && row.last_error ? String(row.last_error) : null,
    lastSentLocalDate: row && row.last_sent_local_date ? String(row.last_sent_local_date) : null,
  };
}

export async function ensureReportScheduleSchema() {
  await ensureReportsSchema();
  const sql = getSql();
  try {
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
    await sql`
      CREATE INDEX IF NOT EXISTS mike_report_schedules_enabled_idx
      ON public.mike_report_schedules (tenant_id, enabled)
    `;
  } catch (e: any) {
    if (isPermissionError(e)) {
      throw new Error(reportsDbSetupError(e));
    }
    throw e;
  }
}

export async function getReportSchedule(
  tenantId: string,
  reportId: string,
  userId: string
): Promise<ReportSchedule | null> {
  const report = await getReport(tenantId, reportId, userId);
  if (!report) return null;
  await ensureReportScheduleSchema();
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT *
      FROM public.mike_report_schedules
      WHERE report_id = ${reportId}::uuid
        AND tenant_id = ${tenantId}::uuid
      LIMIT 1
    `;
    return rows && rows[0] ? rowToSchedule(rows[0]) : defaultReportSchedule();
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(reportsDbSetupError(e));
    }
    throw e;
  }
}

export async function saveReportSchedule(opts: {
  tenantId: string;
  reportId: string;
  userId: string;
  patch: {
    recipients: string[];
    daysOfWeek: number[];
    sendTime: string;
    timezone: string;
    enabled: boolean;
    attachPdf: boolean;
    attachCsv: boolean;
  };
}): Promise<ReportSchedule | null> {
  const report = await getReport(opts.tenantId, opts.reportId, opts.userId, { forWrite: true });
  if (!report) return null;
  await ensureReportScheduleSchema();
  const recipients = normalizeRecipients(opts.patch.recipients);
  const daysOfWeek = normalizeDaysOfWeek(opts.patch.daysOfWeek);
  const sendTime = normalizeSendTime(opts.patch.sendTime);
  const timezone = normalizeTimezone(opts.patch.timezone);
  const attachPdf = opts.patch.attachPdf !== false;
  const attachCsv = opts.patch.attachCsv === true;
  const enabled = opts.patch.enabled === true;
  const recipientsJson = JSON.stringify(recipients);
  const daysJson = JSON.stringify(daysOfWeek);
  const owner = String(report.createdBy || opts.userId);
  const sql = getSql();
  try {
    const rows = await sql`
      INSERT INTO public.mike_report_schedules (
        report_id, tenant_id, created_by, recipients, days_of_week, send_time, tz_name,
        enabled, attach_pdf, attach_csv, updated_at
      ) VALUES (
        ${opts.reportId}::uuid,
        ${opts.tenantId}::uuid,
        ${owner},
        ${recipientsJson}::jsonb,
        ${daysJson}::jsonb,
        ${sendTime},
        ${timezone},
        ${enabled},
        ${attachPdf},
        ${attachCsv},
        now()
      )
      ON CONFLICT (report_id) DO UPDATE SET
        recipients = EXCLUDED.recipients,
        days_of_week = EXCLUDED.days_of_week,
        send_time = EXCLUDED.send_time,
        tz_name = EXCLUDED.tz_name,
        enabled = EXCLUDED.enabled,
        attach_pdf = EXCLUDED.attach_pdf,
        attach_csv = EXCLUDED.attach_csv,
        updated_at = now()
      RETURNING *
    `;
    return rows && rows[0] ? rowToSchedule(rows[0]) : defaultReportSchedule();
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(reportsDbSetupError(e));
    }
    throw e;
  }
}

export function isReportScheduleDue(schedule: ReportSchedule, now: Date) {
  if (!schedule.enabled) return { due: false, reason: "disabled" as const, clock: zonedClock(now, schedule.timezone) };
  const clock = zonedClock(now, schedule.timezone);
  let dayOk = false;
  for (let i = 0; i < schedule.daysOfWeek.length; i++) {
    if (schedule.daysOfWeek[i] === clock.weekday) {
      dayOk = true;
      break;
    }
  }
  if (!dayOk) return { due: false, reason: "wrong_day" as const, clock: clock };
  if (clock.minutes < sendTimeToMinutes(schedule.sendTime)) {
    return { due: false, reason: "before_send_time" as const, clock: clock };
  }
  if (schedule.lastSentLocalDate && schedule.lastSentLocalDate === clock.localDate) {
    return { due: false, reason: "already_sent" as const, clock: clock };
  }
  return { due: true, reason: "due" as const, clock: clock };
}

export type ScheduledReportJob = {
  reportId: string;
  tenantId: string;
  companyTag: string;
  name: string;
  doc: ReportDoc;
  createdBy: string;
  ownerUsername: string | null;
  schedule: ReportSchedule;
};

export async function listEnabledReportJobs(): Promise<ScheduledReportJob[]> {
  await ensureReportScheduleSchema();
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT
        r.id,
        r.tenant_id,
        r.name,
        r.doc,
        r.created_by,
        r.owner_username,
        s.recipients,
        s.days_of_week,
        s.send_time,
        s.tz_name,
        s.enabled,
        s.attach_pdf,
        s.attach_csv,
        s.last_sent_at,
        s.last_sent_local_date,
        s.last_error,
        t.company_tag
      FROM public.mike_report_schedules s
      INNER JOIN public.mike_reports r ON r.id = s.report_id
      INNER JOIN public.tenants t ON t.id = s.tenant_id
      WHERE s.enabled IS TRUE
        AND t.active IS TRUE
    `;
    const out: ScheduledReportJob[] = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const tenantId = String(row.tenant_id || "").trim();
      const companyTag = String(row.company_tag || "").trim();
      const reportId = String(row.id || "").trim();
      if (!isUuid(tenantId) || !isUuid(reportId) || !companyTag) continue;
      out.push({
        reportId: reportId,
        tenantId: tenantId,
        companyTag: companyTag,
        name: String(row.name || "Untitled report"),
        doc: normalizeDoc(row.doc),
        createdBy: String(row.created_by || ""),
        ownerUsername: row.owner_username ? String(row.owner_username) : null,
        schedule: rowToSchedule(row),
      });
    }
    return out;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(reportsDbSetupError(e));
    }
    throw e;
  }
}

export async function recordReportSend(opts: {
  reportId: string;
  tenantId: string;
  localDate: string | null;
  recipients: string[];
  subject: string;
  ok: boolean;
  error: string | null;
  isTest: boolean;
  updateLastSent: boolean;
}) {
  if (!isUuid(opts.reportId) || !isUuid(opts.tenantId)) return;
  await ensureReportScheduleSchema();
  const sql = getSql();
  const recipientsJson = JSON.stringify(opts.recipients);
  const err = opts.error ? String(opts.error).slice(0, 2000) : null;
  await sql`
    INSERT INTO public.mike_report_send_log (
      report_id, tenant_id, local_date, recipients, subject, ok, error, is_test
    ) VALUES (
      ${opts.reportId}::uuid,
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
      UPDATE public.mike_report_schedules
      SET last_sent_at = now(),
          last_sent_local_date = ${localDate},
          last_error = NULL,
          updated_at = now()
      WHERE report_id = ${opts.reportId}::uuid
        AND tenant_id = ${opts.tenantId}::uuid
    `;
    return;
  }
  if (!opts.ok && err) {
    await sql`
      UPDATE public.mike_report_schedules
      SET last_error = ${err},
          updated_at = now()
      WHERE report_id = ${opts.reportId}::uuid
        AND tenant_id = ${opts.tenantId}::uuid
    `;
  }
}
