/**
 * SQL for AskMike Service jobs / dispatch / My Day (Part C).
 * Writes only service_jobs and service_job_events. Reads other service_* tables.
 * Every query is tenant-scoped. Optional `sql` arg is for PGlite tests.
 */

import {
  getSql,
  isoOrNull,
  nextNumber,
  num,
  numOrNull,
  serviceClientError,
  serviceTenantSql,
  strOrNull,
  type ServiceSql,
} from "./db";
import {
  bookedHours,
  dayBoundsUtc,
  findOverlaps,
  instantToZonedHour,
  isInWorkingBand,
  isValidYmd,
  localDateInTz,
  parseDateParam,
  startOverrunsDayEnd,
  startPastDayEndMessage,
  withDayDefaults,
  zonedHourToInstant,
  DEFAULT_DAY_END_HOUR,
  DEFAULT_DAY_START_HOUR,
  DEFAULT_TIMEZONE,
} from "./dispatch";
import {
  applyAssign,
  canReassign,
  canTransition,
  customerLastWord,
  DEFAULT_ASSIGN_HOUR,
  illegalTransitionMessage,
  isJobStatus,
  isTechnicianActor,
  isUuid,
  JOB_STATUSES,
  JOBS_LIST_LIMIT,
  parseStartHour,
  reassignLockedMessage,
  TECH_FORBIDDEN,
  validateNewJob,
  validatePatchJob,
  type BoardDto,
  type FormOptionsDto,
  type JobActor,
  type JobCounts,
  type JobDetailDto,
  type JobEventDto,
  type JobListRow,
  type JobOverlapHit,
  type JobStatus,
  type MyDayDto,
  type ValidNewJob,
} from "./jobsModel";
import type { JobType, JobPriority } from "./types";

function sqlOrDefault(sql?: ServiceSql): ServiceSql {
  return sql || getSql();
}

const JOB_SELECT =
  "j.id, j.number, j.customer_id, j.location_id, j.job_type, j.priority, j.summary, j.status, " +
  "j.technician_id, j.scheduled_start, j.duration_hours, j.arrival_window_minutes, " +
  "j.completed_at, j.canceled_reason, j.created_at, j.updated_at";

function asStatus(value: unknown): JobStatus {
  const s = String(value || "");
  return isJobStatus(s) ? s : "unassigned";
}

function asType(value: unknown): JobType {
  return String(value || "Repair") as JobType;
}

function asPriority(value: unknown): JobPriority {
  return String(value || "Normal") as JobPriority;
}

function mapListRow(row: Record<string, unknown>): JobListRow {
  return {
    id: String(row.id),
    number: num(row.number),
    customerId: String(row.customer_id),
    customerName: String(row.customer_name || ""),
    summary: String(row.summary || ""),
    jobType: asType(row.job_type),
    technicianId: strOrNull(row.technician_id),
    technicianName: strOrNull(row.technician_name),
    scheduledStart: isoOrNull(row.scheduled_start),
    durationHours: num(row.duration_hours),
    status: asStatus(row.status),
    priority: asPriority(row.priority),
  };
}

/**
 * Upper bound on service_jobs.duration_hours enforced by the DB constraint
 * service_jobs_duration_hours_range_chk (duration_hours > 0 AND <= 24). The app only
 * writes JOB_DURATIONS (max MAX_DURATION_HOURS = 8); the DB ceiling is wider so
 * imports and manual fixes keep headroom. Lookbacks below rely on this CHECK:
 * a row with start + duration > X must start after X - DB_MAX_DURATION_HOURS.
 * Keep this in step with the constraint (see migrations service-jobs-duration-check).
 */
export const DB_MAX_DURATION_HOURS = 24;
export const DURATION_HOURS_RANGE_ERROR = "Duration must be greater than 0 and at most 24 hours.";
export const SAVED_DURATION_INVALID_ERROR =
  "This job's saved duration is invalid. Fix it on the job page before assigning.";
const LOOKBACK_SQL = "interval '" + DB_MAX_DURATION_HOURS + " hours'";

/** Write-path check matching service_jobs_duration_hours_range_chk. Non-finite-safe. */
export function assertDurationHoursInDbRange(durationHours: unknown): number {
  const n = typeof durationHours === "number" ? durationHours : Number(durationHours);
  if (!Number.isFinite(n) || n <= 0 || n > DB_MAX_DURATION_HOURS) {
    throw serviceClientError(400, DURATION_HOURS_RANGE_ERROR);
  }
  return n;
}

/** Assign-path check: same range, copy that points at the saved row, not the picker. */
export function assertSavedJobDurationHours(durationHours: unknown): number {
  const n = typeof durationHours === "number" ? durationHours : Number(durationHours);
  if (!Number.isFinite(n) || n <= 0 || n > DB_MAX_DURATION_HOURS) {
    throw serviceClientError(400, SAVED_DURATION_INVALID_ERROR);
  }
  return n;
}

/**
 * In-band assigned starts must finish by dayEnd (same inclusive last start as
 * startTimeOptions). Off-hours starts skip this so overnight jobs stay writable.
 */
export function assertAssignedStartFitsDay(
  startHour: number,
  durationHours: number,
  dayStartHour: number,
  dayEndHour: number
): void {
  if (!isInWorkingBand(startHour, dayStartHour, dayEndHour)) return;
  if (startOverrunsDayEnd(startHour, durationHours, dayEndHour)) {
    throw serviceClientError(400, startPastDayEndMessage(durationHours, dayEndHour));
  }
}

/** JS re-filter of spill-in SQL: start < D_start AND (start + duration) > D_start. */
export function spillInOverlapsDayStart(
  scheduledStartMs: number,
  durationHours: number,
  dayStartMs: number
): boolean {
  if (!Number.isFinite(scheduledStartMs) || !Number.isFinite(durationHours) || !Number.isFinite(dayStartMs)) {
    return false;
  }
  return scheduledStartMs < dayStartMs && scheduledStartMs + durationHours * 3600 * 1000 > dayStartMs;
}

/**
 * True overlap: start < other_end AND other_start < end, from start + duration.
 * Fixed lookback scheduled_start >= start - DB_MAX_DURATION_HOURS is implied by
 * start + duration > start param under the CHECK, so results are unchanged, and
 * it gives (tenant_id, scheduled_start) a bounded range (service_jobs_board_idx).
 */
function overlapRangeSql(alias: string, startParam: string, endParam: string): string {
  return (
    " AND " +
    alias +
    ".scheduled_start IS NOT NULL AND " +
    alias +
    ".scheduled_start >= " +
    startParam +
    "::timestamptz - " +
    LOOKBACK_SQL +
    " AND " +
    alias +
    ".scheduled_start < " +
    endParam +
    "::timestamptz AND " +
    alias +
    ".scheduled_start + (" +
    alias +
    ".duration_hours * interval '1 hour') > " +
    startParam +
    "::timestamptz"
  );
}

/** Companion window on (tenant_id, scheduled_start): [dayStart - max dur, dayEnd + max dur). */
function boardLookbackRangeSql(startParam: string, endParam: string): string {
  return (
    "j.scheduled_start >= " +
    startParam +
    "::timestamptz - " +
    LOOKBACK_SQL +
    " AND j.scheduled_start < " +
    endParam +
    "::timestamptz + " +
    LOOKBACK_SQL
  );
}

/** Index-friendly day window on (tenant_id, scheduled_start): start in [dayStart, dayEnd). */
function boardDayRangeSql(startParam: string, endParam: string): string {
  return (
    "j.scheduled_start >= " +
    startParam +
    "::timestamptz AND j.scheduled_start < " +
    endParam +
    "::timestamptz"
  );
}

/**
 * Display-only spill-in tails: started before dayStart, still running after it.
 * Bounded by the duration CHECK (scheduled_start >= dayStart - 24h). Same tenant
 * scoping as the in-day board select. Does not change which rows are "on this day".
 */
function boardSpillInRangeSql(startParam: string): string {
  return (
    "j.scheduled_start >= " +
    startParam +
    "::timestamptz - " +
    LOOKBACK_SQL +
    " AND j.scheduled_start < " +
    startParam +
    "::timestamptz AND j.scheduled_start + (j.duration_hours * interval '1 hour') > " +
    startParam +
    "::timestamptz"
  );
}

async function loadSettings(tenantId: string, sql: ServiceSql) {
  const rows = await sql(
    "SELECT timezone, day_start_hour, day_end_hour FROM public.service_settings WHERE " +
      serviceTenantSql("service_settings", "$1") +
      " LIMIT 1",
    [tenantId]
  );
  const row = rows[0];
  return withDayDefaults(
    row
      ? {
          timezone: strOrNull(row.timezone) || DEFAULT_TIMEZONE,
          dayStartHour: numOrNull(row.day_start_hour) ?? DEFAULT_DAY_START_HOUR,
          dayEndHour: numOrNull(row.day_end_hour) ?? DEFAULT_DAY_END_HOUR,
        }
      : null
  );
}

async function requireCustomer(sql: ServiceSql, tenantId: string, customerId: string) {
  const rows = await sql(
    "SELECT id FROM public.service_customers WHERE " +
      serviceTenantSql("service_customers", "$1") +
      " AND id = $2::uuid AND deleted_at IS NULL LIMIT 1",
    [tenantId, customerId]
  );
  if (!rows[0]) throw serviceClientError(400, "Customer was not found.");
}

async function requireLocationForCustomer(sql: ServiceSql, tenantId: string, locationId: string, customerId: string) {
  const rows = await sql(
    "SELECT id, customer_id FROM public.service_locations WHERE " +
      serviceTenantSql("service_locations", "$1") +
      " AND id = $2::uuid AND deleted_at IS NULL LIMIT 1",
    [tenantId, locationId]
  );
  if (!rows[0]) throw serviceClientError(400, "Location was not found.");
  if (String(rows[0].customer_id) !== customerId) {
    throw serviceClientError(400, "Location does not belong to that customer.");
  }
}

async function requireTechnician(sql: ServiceSql, tenantId: string, technicianId: string) {
  const rows = await sql(
    "SELECT id FROM public.service_technicians WHERE " +
      serviceTenantSql("service_technicians", "$1") +
      " AND id = $2::uuid AND deleted_at IS NULL AND active LIMIT 1",
    [tenantId, technicianId]
  );
  if (!rows[0]) throw serviceClientError(400, "Technician was not found.");
}

async function loadJobRow(sql: ServiceSql, tenantId: string, jobId: string, techId?: string | null) {
  const params: unknown[] = [tenantId, jobId];
  let extra = "";
  if (techId) {
    extra = " AND j.technician_id = $3::uuid";
    params.push(techId);
  }
  const rows = await sql(
    "SELECT " +
      JOB_SELECT +
      " FROM public.service_jobs j WHERE " +
      serviceTenantSql("j", "$1") +
      " AND j.id = $2::uuid AND j.deleted_at IS NULL" +
      extra +
      " LIMIT 1",
    params
  );
  return rows[0] || null;
}

function emptyCounts(): JobCounts {
  const counts = { all: 0 } as JobCounts;
  for (let i = 0; i < JOB_STATUSES.length; i++) counts[JOB_STATUSES[i]] = 0;
  return counts;
}

export async function listJobs(
  tenantId: string,
  opts: { status?: string | null; limit?: number; techId?: string | null } = {},
  sqlImpl?: ServiceSql
): Promise<{ jobs: JobListRow[]; counts: JobCounts; total: number }> {
  const sql = sqlOrDefault(sqlImpl);
  const limit = Math.min(JOBS_LIST_LIMIT, Math.max(1, Number(opts.limit) || JOBS_LIST_LIMIT));
  const params: unknown[] = [tenantId];
  let where =
    serviceTenantSql("j", "$1") +
    " AND j.deleted_at IS NULL AND " +
    serviceTenantSql("c", "$1");
  if (opts.techId) {
    params.push(opts.techId);
    where += " AND j.technician_id = $" + params.length + "::uuid";
  }
  const countRows = await sql(
    "SELECT j.status, COUNT(*)::int AS n FROM public.service_jobs j WHERE " +
      serviceTenantSql("j", "$1") +
      " AND j.deleted_at IS NULL" +
      (opts.techId ? " AND j.technician_id = $2::uuid" : "") +
      " GROUP BY j.status",
    opts.techId ? [tenantId, opts.techId] : [tenantId]
  );
  const counts = emptyCounts();
  for (let i = 0; i < countRows.length; i++) {
    const st = asStatus(countRows[i].status);
    const n = num(countRows[i].n);
    counts[st] = n;
    counts.all += n;
  }
  if (opts.status && isJobStatus(opts.status)) {
    params.push(opts.status);
    where += " AND j.status = $" + params.length;
  }
  params.push(limit);
  const rows = await sql(
    "SELECT " +
      JOB_SELECT +
      ", c.name AS customer_name, t.name AS technician_name " +
      "FROM public.service_jobs j " +
      "INNER JOIN public.service_customers c ON c.id = j.customer_id AND " +
      serviceTenantSql("c", "$1") +
      " AND c.deleted_at IS NULL " +
      "LEFT JOIN public.service_technicians t ON t.id = j.technician_id AND " +
      serviceTenantSql("t", "$1") +
      " " +
      "WHERE " +
      where +
      " ORDER BY j.number DESC LIMIT $" +
      params.length,
    params
  );
  return { jobs: rows.map(mapListRow), counts: counts, total: counts.all };
}

export async function getJobDetail(
  tenantId: string,
  jobId: string,
  opts: { techId?: string | null } = {},
  sqlImpl?: ServiceSql
): Promise<JobDetailDto | null> {
  const sql = sqlOrDefault(sqlImpl);
  if (!isUuid(jobId)) return null;
  const row = await loadJobRow(sql, tenantId, jobId, opts.techId || null);
  if (!row) return null;
  const customerId = String(row.customer_id);
  const locationId = String(row.location_id);
  const technicianId = strOrNull(row.technician_id);
  const [customers, locations, techs, estimates, invoices, members] = await Promise.all([
    sql(
      "SELECT id, name, phone, email FROM public.service_customers WHERE " +
        serviceTenantSql("service_customers", "$1") +
        " AND id = $2::uuid AND deleted_at IS NULL LIMIT 1",
      [tenantId, customerId]
    ),
    sql(
      "SELECT id, label, address, city, state, zip, access_notes FROM public.service_locations WHERE " +
        serviceTenantSql("service_locations", "$1") +
        " AND id = $2::uuid AND deleted_at IS NULL LIMIT 1",
      [tenantId, locationId]
    ),
    technicianId
      ? sql(
          "SELECT id, name, initials, trade, color_hue FROM public.service_technicians WHERE " +
            serviceTenantSql("service_technicians", "$1") +
            " AND id = $2::uuid LIMIT 1",
          [tenantId, technicianId]
        )
      : Promise.resolve([]),
    sql(
      "SELECT e.id, e.number, e.status, e.sold_option_id, o.snap_total " +
        "FROM public.service_estimates e " +
        "LEFT JOIN public.service_estimate_options o ON o.id = e.sold_option_id AND " +
        serviceTenantSql("o", "$1") +
        " WHERE " +
        serviceTenantSql("e", "$1") +
        " AND e.job_id = $2::uuid AND e.deleted_at IS NULL ORDER BY e.number",
      [tenantId, jobId]
    ),
    sql(
      "SELECT id, number FROM public.service_invoices WHERE " +
        serviceTenantSql("service_invoices", "$1") +
        " AND job_id = $2::uuid AND voided_at IS NULL ORDER BY created_at DESC LIMIT 1",
      [tenantId, jobId]
    ),
    sql(
      "SELECT 1 AS ok FROM public.service_memberships m WHERE " +
        serviceTenantSql("m", "$1") +
        " AND m.customer_id = $2::uuid AND m.status = 'active' LIMIT 1",
      [tenantId, customerId]
    ),
  ]);
  const cust = customers[0];
  const loc = locations[0];
  if (!cust || !loc) return null;
  const tech = techs[0];
  let soldTotal: number | null = null;
  const estimateDtos = estimates.map(function (e) {
    if (String(e.status) === "sold" && soldTotal == null) soldTotal = numOrNull(e.snap_total);
    return { id: String(e.id), number: num(e.number), status: String(e.status) };
  });
  const inv = invoices[0];
  return {
    job: {
      id: String(row.id),
      number: num(row.number),
      customerId: customerId,
      locationId: locationId,
      jobType: asType(row.job_type),
      priority: asPriority(row.priority),
      summary: String(row.summary || ""),
      status: asStatus(row.status),
      technicianId: technicianId,
      scheduledStart: isoOrNull(row.scheduled_start),
      durationHours: num(row.duration_hours),
      arrivalWindowMinutes: numOrNull(row.arrival_window_minutes),
      completedAt: isoOrNull(row.completed_at),
      canceledReason: strOrNull(row.canceled_reason),
      createdAt: isoOrNull(row.created_at) || "",
      updatedAt: isoOrNull(row.updated_at) || "",
    },
    customer: {
      id: String(cust.id),
      name: String(cust.name || ""),
      phone: strOrNull(cust.phone),
      email: strOrNull(cust.email),
    },
    location: {
      id: String(loc.id),
      label: String(loc.label || "Home"),
      address: String(loc.address || ""),
      city: strOrNull(loc.city),
      state: strOrNull(loc.state),
      zip: strOrNull(loc.zip),
      accessNotes: strOrNull(loc.access_notes),
    },
    technician: tech
      ? {
          id: String(tech.id),
          name: String(tech.name || ""),
          initials: strOrNull(tech.initials),
          trade: strOrNull(tech.trade),
          colorHue: numOrNull(tech.color_hue),
        }
      : null,
    member: !!members[0],
    money: {
      estimates: estimateDtos,
      soldTotal: soldTotal,
      invoice: inv ? { id: String(inv.id), number: num(inv.number) } : null,
    },
  };
}

async function overlapsForJob(
  sql: ServiceSql,
  tenantId: string,
  technicianId: string | null,
  scheduledStart: string | null,
  durationHours: number,
  jobId: string
): Promise<JobOverlapHit[]> {
  if (!technicianId || !scheduledStart) return [];
  const startMs = new Date(scheduledStart).getTime();
  if (!Number.isFinite(startMs)) return [];
  const jobEnd = new Date(startMs + durationHours * 3600 * 1000).toISOString();
  const rows = await sql(
    "SELECT id, number, technician_id, scheduled_start, duration_hours, status FROM public.service_jobs j WHERE " +
      serviceTenantSql("j", "$1") +
      " AND j.deleted_at IS NULL AND j.status <> 'canceled' AND j.technician_id = $2::uuid" +
      overlapRangeSql("j", "$3", "$4"),
    [tenantId, technicianId, scheduledStart, jobEnd]
  );
  const jobs = rows.map(function (r) {
    return {
      id: String(r.id),
      number: num(r.number),
      technicianId: strOrNull(r.technician_id),
      scheduledStart: isoOrNull(r.scheduled_start),
      durationHours: String(r.id) === jobId ? durationHours : num(r.duration_hours),
      status: asStatus(r.status),
    };
  });
  const pairs = findOverlaps(jobs);
  const hits: JobOverlapHit[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < pairs.length; i++) {
    const other = pairs[i].jobId === jobId ? pairs[i].withJobId : pairs[i].withJobId === jobId ? pairs[i].jobId : null;
    if (!other || seen[other]) continue;
    seen[other] = true;
    let number = 0;
    for (let j = 0; j < jobs.length; j++) if (jobs[j].id === other) number = jobs[j].number || 0;
    hits.push({ jobId: other, number: number });
  }
  return hits;
}

function scheduledStartFromInput(
  value: ValidNewJob,
  timezone: string
): { start: string | null; status: JobStatus } {
  if (value.date && value.startHour != null) {
    const start = zonedHourToInstant(value.date, value.startHour, timezone).toISOString();
    if (value.technicianId) return { start: start, status: "scheduled" };
    return { start: start, status: "unassigned" };
  }
  if (value.technicianId) {
    const date = value.date || localDateInTz(new Date(), timezone);
    const hour = value.startHour == null ? DEFAULT_ASSIGN_HOUR : value.startHour;
    return { start: zonedHourToInstant(date, hour, timezone).toISOString(), status: "scheduled" };
  }
  return { start: null, status: "unassigned" };
}

export async function createJob(
  tenantId: string,
  body: unknown,
  actor: JobActor,
  sqlImpl?: ServiceSql
): Promise<{ job: JobDetailDto; overlaps: JobOverlapHit[] }> {
  const sql = sqlOrDefault(sqlImpl);
  if (isTechnicianActor(actor)) throw serviceClientError(403, TECH_FORBIDDEN.create);
  const rawBody = (body || {}) as Record<string, unknown>;
  if (Object.prototype.hasOwnProperty.call(rawBody, "durationHours") && rawBody.durationHours !== "" && rawBody.durationHours != null) {
    assertDurationHoursInDbRange(rawBody.durationHours);
  }
  const parsed = validateNewJob(rawBody);
  if (!parsed.ok) throw serviceClientError(400, parsed.error);
  const value = parsed.value;
  assertDurationHoursInDbRange(value.durationHours);
  await requireCustomer(sql, tenantId, value.customerId);
  await requireLocationForCustomer(sql, tenantId, value.locationId, value.customerId);
  if (value.technicianId) await requireTechnician(sql, tenantId, value.technicianId);
  const settings = await loadSettings(tenantId, sql);
  const placed = scheduledStartFromInput(value, settings.timezone);
  if (placed.start) {
    const hour = instantToZonedHour(placed.start, settings.timezone);
    assertAssignedStartFitsDay(hour, value.durationHours, settings.dayStartHour, settings.dayEndHour);
  }
  const number = await nextNumber(sql, tenantId, "job");
  const inserted = await sql(
    "WITH j AS (" +
      "INSERT INTO public.service_jobs (" +
      "tenant_id, number, customer_id, location_id, job_type, priority, summary, status, " +
      "technician_id, scheduled_start, duration_hours, arrival_window_minutes, booked_by, created_by" +
      ") VALUES (" +
      "$1::uuid, $2, $3::uuid, $4::uuid, $5, $6, $7, $8, $9::uuid, $10::timestamptz, $11, $12, $13, $13" +
      ") RETURNING id, tenant_id, number, status, technician_id" +
      "), e1 AS (" +
      "INSERT INTO public.service_job_events (tenant_id, job_id, event, from_value, to_value, note, actor) " +
      "SELECT j.tenant_id, j.id, 'create', NULL, j.number::text, NULL, $13 FROM j RETURNING id" +
      "), e2 AS (" +
      "INSERT INTO public.service_job_events (tenant_id, job_id, event, from_value, to_value, note, actor) " +
      "SELECT j.tenant_id, j.id, 'assign', NULL, j.technician_id::text, NULL, $13 FROM j WHERE j.technician_id IS NOT NULL RETURNING id" +
      "), e3 AS (" +
      "INSERT INTO public.service_job_events (tenant_id, job_id, event, from_value, to_value, note, actor) " +
      "SELECT j.tenant_id, j.id, 'status:scheduled', 'unassigned', 'scheduled', NULL, $13 FROM j WHERE j.status = 'scheduled' RETURNING id" +
      ") SELECT id FROM j",
    [
      tenantId,
      number,
      value.customerId,
      value.locationId,
      value.jobType,
      value.priority,
      value.summary,
      placed.status,
      value.technicianId,
      placed.start,
      value.durationHours,
      value.arrivalWindowMinutes,
      actor.username,
    ]
  );
  if (!inserted[0]) throw serviceClientError(409, "Couldn't create the job.");
  const jobId = String(inserted[0].id);
  const detail = await getJobDetail(tenantId, jobId, {}, sql);
  if (!detail) throw serviceClientError(404, "Job not found");
  const overlaps = await overlapsForJob(
    sql,
    tenantId,
    detail.job.technicianId,
    detail.job.scheduledStart,
    detail.job.durationHours,
    jobId
  );
  return { job: detail, overlaps: overlaps };
}

export async function updateJob(
  tenantId: string,
  jobId: string,
  body: unknown,
  actor: JobActor,
  sqlImpl?: ServiceSql
): Promise<{ job: JobDetailDto }> {
  const sql = sqlOrDefault(sqlImpl);
  if (!isUuid(jobId)) throw serviceClientError(404, "Job not found");
  if (isTechnicianActor(actor)) throw serviceClientError(403, TECH_FORBIDDEN.edit);
  const rawBody = (body || {}) as Record<string, unknown>;
  if (Object.prototype.hasOwnProperty.call(rawBody, "durationHours")) {
    assertDurationHoursInDbRange(rawBody.durationHours);
  }
  const parsed = validatePatchJob(rawBody);
  if (!parsed.ok) throw serviceClientError(400, parsed.error);
  const existing = await loadJobRow(sql, tenantId, jobId);
  if (!existing) throw serviceClientError(404, "Job not found");
  const patch = parsed.value;
  const changed: string[] = [];
  const sets: string[] = ["updated_at = now()"];
  const params: unknown[] = [tenantId, jobId];
  if (patch.summary != null) {
    params.push(patch.summary);
    sets.push("summary = $" + params.length);
    changed.push("summary");
  }
  if (patch.priority != null) {
    params.push(patch.priority);
    sets.push("priority = $" + params.length);
    changed.push("priority");
  }
  if (patch.jobType != null) {
    params.push(patch.jobType);
    sets.push("job_type = $" + params.length);
    changed.push("jobType");
  }
  if (patch.durationHours != null) {
    assertDurationHoursInDbRange(patch.durationHours);
    const technicianId = strOrNull(existing.technician_id);
    const startIso = isoOrNull(existing.scheduled_start);
    if (technicianId && startIso) {
      const settings = await loadSettings(tenantId, sql);
      const hour = instantToZonedHour(startIso, settings.timezone);
      assertAssignedStartFitsDay(hour, patch.durationHours, settings.dayStartHour, settings.dayEndHour);
    }
    params.push(patch.durationHours);
    sets.push("duration_hours = $" + params.length);
    changed.push("durationHours");
  }
  if (Object.prototype.hasOwnProperty.call(patch, "arrivalWindowMinutes")) {
    params.push(patch.arrivalWindowMinutes);
    sets.push("arrival_window_minutes = $" + params.length);
    changed.push("arrivalWindowMinutes");
  }
  params.push(actor.username);
  const actorIdx = params.length;
  params.push(changed.join(", ") || null);
  const noteIdx = params.length;
  const written = await sql(
    "WITH u AS (" +
      "UPDATE public.service_jobs j SET " +
      sets.join(", ") +
      " WHERE " +
      serviceTenantSql("j", "$1") +
      " AND j.id = $2::uuid AND j.deleted_at IS NULL RETURNING j.id, j.tenant_id" +
      ") INSERT INTO public.service_job_events (tenant_id, job_id, event, from_value, to_value, note, actor) " +
      "SELECT u.tenant_id, u.id, 'edit', NULL, NULL, $" +
      noteIdx +
      ", $" +
      actorIdx +
      " FROM u RETURNING id",
    params
  );
  if (!written[0]) throw serviceClientError(404, "Job not found");
  const detail = await getJobDetail(tenantId, jobId, {}, sql);
  if (!detail) throw serviceClientError(404, "Job not found");
  return { job: detail };
}

export async function setJobStatus(
  tenantId: string,
  jobId: string,
  toRaw: unknown,
  actor: JobActor,
  opts: { reason?: string | null; note?: string | null; techId?: string | null } = {},
  sqlImpl?: ServiceSql
): Promise<{ job: JobDetailDto }> {
  const sql = sqlOrDefault(sqlImpl);
  if (!isUuid(jobId)) throw serviceClientError(404, "Job not found");
  if (toRaw === "invoiced") throw serviceClientError(409, illegalTransitionMessage("done", "invoiced"));
  if (typeof toRaw !== "string" || !isJobStatus(toRaw)) throw serviceClientError(400, "Status is invalid.");
  const to = toRaw;
  const techScope = isTechnicianActor(actor) ? actor.techId || opts.techId : null;
  if (isTechnicianActor(actor) && !techScope) throw serviceClientError(403, TECH_FORBIDDEN.manage);
  const existing = await loadJobRow(sql, tenantId, jobId, techScope || null);
  if (!existing) throw serviceClientError(404, "Job not found");
  const from = asStatus(existing.status);
  if (!canTransition(from, to)) throw serviceClientError(409, illegalTransitionMessage(from, to));
  if (isTechnicianActor(actor) && (to === "canceled" || from === "canceled")) {
    throw serviceClientError(403, TECH_FORBIDDEN.manage);
  }
  const reason = opts.reason ? String(opts.reason).slice(0, 500) : null;
  const completedAt = to === "done" ? new Date().toISOString() : isoOrNull(existing.completed_at);
  const canceledReason =
    to === "canceled" ? reason : to === "unassigned" ? null : strOrNull(existing.canceled_reason);
  const clearAssign = to === "unassigned";
  const note = opts.note || reason;
  const params: unknown[] = [
    tenantId,
    jobId,
    to,
    completedAt,
    canceledReason,
    clearAssign,
    from,
    "status:" + to,
    note,
    actor.username,
  ];
  const techPred =
    techScope && isUuid(techScope)
      ? " AND j.technician_id = $11::uuid"
      : "";
  if (techScope && isUuid(techScope)) params.push(techScope);
  const written = await sql(
    "WITH u AS (" +
      "UPDATE public.service_jobs j SET status = $3, completed_at = $4::timestamptz, canceled_reason = $5, " +
      "technician_id = CASE WHEN $6::boolean THEN NULL ELSE technician_id END, " +
      "scheduled_start = CASE WHEN $6::boolean THEN NULL ELSE scheduled_start END, " +
      "updated_at = now() WHERE " +
      serviceTenantSql("j", "$1") +
      " AND j.id = $2::uuid AND j.deleted_at IS NULL AND j.status = $7" +
      techPred +
      " RETURNING j.id, j.tenant_id" +
      ") INSERT INTO public.service_job_events (tenant_id, job_id, event, from_value, to_value, note, actor) " +
      "SELECT u.tenant_id, u.id, $8, $7, $3, $9, $10 FROM u RETURNING id",
    params
  );
  if (!written[0]) {
    const again = await loadJobRow(sql, tenantId, jobId, techScope || null);
    if (!again) throw serviceClientError(404, "Job not found");
    throw serviceClientError(409, illegalTransitionMessage(asStatus(again.status), to));
  }
  const detail = await getJobDetail(tenantId, jobId, { techId: techScope }, sql);
  if (!detail) throw serviceClientError(404, "Job not found");
  return { job: detail };
}

export async function assignJob(
  tenantId: string,
  jobId: string,
  body: { technicianId?: string | null; date?: string | null; startHour?: number | null },
  actor: JobActor,
  sqlImpl?: ServiceSql
): Promise<{ job: JobDetailDto; overlaps: JobOverlapHit[] }> {
  const sql = sqlOrDefault(sqlImpl);
  if (!isUuid(jobId)) throw serviceClientError(404, "Job not found");
  if (isTechnicianActor(actor)) throw serviceClientError(403, TECH_FORBIDDEN.assign);
  const existing = await loadJobRow(sql, tenantId, jobId);
  if (!existing) throw serviceClientError(404, "Job not found");
  const fromStatus = asStatus(existing.status);
  if (!canReassign(fromStatus)) throw serviceClientError(409, reassignLockedMessage(fromStatus));
  const settings = await loadSettings(tenantId, sql);
  const technicianId =
    body.technicianId == null || body.technicianId === "" ? null : String(body.technicianId);
  if (technicianId) {
    if (!isUuid(technicianId)) throw serviceClientError(400, "Technician is invalid.");
    await requireTechnician(sql, tenantId, technicianId);
  }
  if (body.date != null && body.date !== "" && !isValidYmd(String(body.date))) {
    throw serviceClientError(400, "Date is invalid.");
  }
  if (body.startHour != null && parseStartHour(body.startHour) == null) {
    throw serviceClientError(400, "Start hour is invalid.");
  }
  let startIso: string | null = isoOrNull(existing.scheduled_start);
  if (!technicianId) {
    startIso = null;
  } else {
    const date =
      body.date && isValidYmd(body.date)
        ? body.date
        : startIso
          ? localDateInTz(startIso, settings.timezone)
          : localDateInTz(new Date(), settings.timezone);
    const hour =
      body.startHour != null && parseStartHour(body.startHour) != null
        ? (parseStartHour(body.startHour) as number)
        : startIso
          ? instantToZonedHour(startIso, settings.timezone)
          : DEFAULT_ASSIGN_HOUR;
    startIso = zonedHourToInstant(date, hour, settings.timezone).toISOString();
    const durationHours = assertSavedJobDurationHours(num(existing.duration_hours));
    assertAssignedStartFitsDay(hour, durationHours, settings.dayStartHour, settings.dayEndHour);
  }
  const next = applyAssign(
    {
      status: fromStatus,
      technicianId: strOrNull(existing.technician_id),
      scheduledStart: isoOrNull(existing.scheduled_start),
    },
    technicianId,
    startIso
  );
  if (!next.ok) throw serviceClientError(409, next.error);
  const fromTech = strOrNull(existing.technician_id);
  const fromStart = isoOrNull(existing.scheduled_start);
  const startChanged = fromStart !== next.scheduledStart;
  const statusChanged = fromStatus !== next.status;
  const written = await sql(
    "WITH u AS (" +
      "UPDATE public.service_jobs j SET technician_id = $3::uuid, scheduled_start = $4::timestamptz, status = $5, updated_at = now() WHERE " +
      serviceTenantSql("j", "$1") +
      " AND j.id = $2::uuid AND j.deleted_at IS NULL AND j.status = $6 " +
      "AND j.technician_id IS NOT DISTINCT FROM $7::uuid " +
      "AND j.scheduled_start IS NOT DISTINCT FROM $8::timestamptz " +
      "RETURNING j.id, j.tenant_id" +
      "), e1 AS (" +
      "INSERT INTO public.service_job_events (tenant_id, job_id, event, from_value, to_value, note, actor) " +
      "SELECT u.tenant_id, u.id, 'assign', $9, $3::text, NULL, $10 FROM u RETURNING id" +
      "), e2 AS (" +
      "INSERT INTO public.service_job_events (tenant_id, job_id, event, from_value, to_value, note, actor) " +
      "SELECT u.tenant_id, u.id, 'reschedule', $14, $15, NULL, $10 FROM u WHERE $11::boolean RETURNING id" +
      "), e3 AS (" +
      "INSERT INTO public.service_job_events (tenant_id, job_id, event, from_value, to_value, note, actor) " +
      "SELECT u.tenant_id, u.id, $12, $6, $5, NULL, $10 FROM u WHERE $13::boolean RETURNING id" +
      ") SELECT id FROM u",
    [
      tenantId,
      jobId,
      next.technicianId,
      next.scheduledStart,
      next.status,
      fromStatus,
      fromTech,
      fromStart,
      fromTech,
      actor.username,
      startChanged,
      "status:" + next.status,
      statusChanged,
      fromStart,
      next.scheduledStart,
    ]
  );
  if (!written[0]) {
    const again = await loadJobRow(sql, tenantId, jobId);
    if (!again) throw serviceClientError(404, "Job not found");
    const againStatus = asStatus(again.status);
    if (!canReassign(againStatus)) throw serviceClientError(409, reassignLockedMessage(againStatus));
    throw serviceClientError(409, "Couldn't update the job.");
  }
  const detail = await getJobDetail(tenantId, jobId, {}, sql);
  if (!detail) throw serviceClientError(404, "Job not found");
  const overlaps = await overlapsForJob(
    sql,
    tenantId,
    detail.job.technicianId,
    detail.job.scheduledStart,
    detail.job.durationHours,
    jobId
  );
  return { job: detail, overlaps: overlaps };
}

export async function listJobEvents(
  tenantId: string,
  jobId: string,
  opts: { techId?: string | null } = {},
  sqlImpl?: ServiceSql
): Promise<{ events: JobEventDto[] }> {
  const sql = sqlOrDefault(sqlImpl);
  if (!isUuid(jobId)) throw serviceClientError(404, "Job not found");
  const job = await loadJobRow(sql, tenantId, jobId, opts.techId || null);
  if (!job) throw serviceClientError(404, "Job not found");
  const rows = await sql(
    "SELECT event, from_value, to_value, note, actor, created_at FROM public.service_job_events e WHERE " +
      serviceTenantSql("e", "$1") +
      " AND e.job_id = $2::uuid ORDER BY e.created_at DESC, CASE" +
      " WHEN e.event LIKE 'status:%' THEN 1 WHEN e.event = 'reschedule' THEN 2 WHEN e.event = 'assign' THEN 3" +
      " WHEN e.event = 'edit' THEN 4 WHEN e.event = 'create' THEN 5 ELSE 6 END, e.id DESC",
    [tenantId, jobId]
  );
  return {
    events: rows.map(function (r) {
      return {
        event: String(r.event || ""),
        fromValue: strOrNull(r.from_value),
        toValue: strOrNull(r.to_value),
        note: strOrNull(r.note),
        actor: strOrNull(r.actor),
        createdAt: isoOrNull(r.created_at) || "",
      };
    }),
  };
}

export async function loadFormOptions(
  tenantId: string,
  actor: JobActor,
  sqlImpl?: ServiceSql
): Promise<FormOptionsDto> {
  const sql = sqlOrDefault(sqlImpl);
  const settings = await loadSettings(tenantId, sql);
  if (isTechnicianActor(actor)) {
    const techs = await sql(
      "SELECT id, name, initials, trade, color_hue FROM public.service_technicians t WHERE " +
        serviceTenantSql("t", "$1") +
        " AND t.deleted_at IS NULL AND t.active" +
        (actor.techId && isUuid(actor.techId) ? " AND t.id = $2::uuid" : " AND 1 = 0") +
        " ORDER BY t.sort_order, t.name",
      actor.techId && isUuid(actor.techId) ? [tenantId, actor.techId] : [tenantId]
    );
    return {
      customers: [],
      technicians: techs.map(function (t) {
        return {
          id: String(t.id),
          name: String(t.name || ""),
          initials: strOrNull(t.initials),
          trade: strOrNull(t.trade),
          colorHue: numOrNull(t.color_hue),
        };
      }),
      settings: settings,
      self: {
        serviceRole: actor.serviceRole,
        techId: actor.techId,
        isMaster: actor.isMaster,
      },
    };
  }
  const [customers, locations, techs] = await Promise.all([
    sql(
      "SELECT id, name, phone FROM public.service_customers c WHERE " +
        serviceTenantSql("c", "$1") +
        " AND c.deleted_at IS NULL ORDER BY lower(c.name)",
      [tenantId]
    ),
    sql(
      "SELECT id, customer_id, label, address, city, is_primary FROM public.service_locations l WHERE " +
        serviceTenantSql("l", "$1") +
        " AND l.deleted_at IS NULL ORDER BY l.is_primary DESC, l.label",
      [tenantId]
    ),
    sql(
      "SELECT id, name, initials, trade, color_hue FROM public.service_technicians t WHERE " +
        serviceTenantSql("t", "$1") +
        " AND t.deleted_at IS NULL AND t.active ORDER BY t.sort_order, t.name",
      [tenantId]
    ),
  ]);
  const locsByCust: Record<string, FormOptionsDto["customers"][number]["locations"]> = {};
  for (let i = 0; i < locations.length; i++) {
    const loc = locations[i];
    const cid = String(loc.customer_id);
    if (!locsByCust[cid]) locsByCust[cid] = [];
    locsByCust[cid].push({
      id: String(loc.id),
      label: String(loc.label || "Home"),
      address: String(loc.address || ""),
      city: strOrNull(loc.city),
      isPrimary: loc.is_primary === true || loc.is_primary === "t",
    });
  }
  return {
    customers: customers.map(function (c) {
      return {
        id: String(c.id),
        name: String(c.name || ""),
        phone: strOrNull(c.phone),
        locations: locsByCust[String(c.id)] || [],
      };
    }),
    technicians: techs.map(function (t) {
      return {
        id: String(t.id),
        name: String(t.name || ""),
        initials: strOrNull(t.initials),
        trade: strOrNull(t.trade),
        colorHue: numOrNull(t.color_hue),
      };
    }),
    settings: settings,
    self: {
      serviceRole: actor.serviceRole,
      techId: actor.techId,
      isMaster: actor.isMaster,
    },
  };
}

export async function loadBoard(tenantId: string, dateYmd: string | null, sqlImpl?: ServiceSql): Promise<BoardDto> {
  const sql = sqlOrDefault(sqlImpl);
  const settings = await loadSettings(tenantId, sql);
  const date = parseDateParam(dateYmd, settings.timezone);
  const bounds = dayBoundsUtc(date, settings.timezone);
  const today = localDateInTz(new Date(), settings.timezone);
  let nowHour: number | null = null;
  if (date === today) {
    const h = instantToZonedHour(new Date(), settings.timezone);
    if (h >= settings.dayStartHour && h <= settings.dayEndHour) nowHour = h;
  }
  const boardJobSelect =
    "SELECT j.id, j.number, j.summary, j.job_type, j.status, j.priority, j.technician_id, j.scheduled_start, j.duration_hours, c.name AS customer_name " +
    "FROM public.service_jobs j INNER JOIN public.service_customers c ON c.id = j.customer_id AND " +
    serviceTenantSql("c", "$1") +
    " AND c.deleted_at IS NULL WHERE " +
    serviceTenantSql("j", "$1") +
    " AND j.deleted_at IS NULL AND j.status <> 'canceled' AND j.technician_id IS NOT NULL AND ";
  const boardBounds = [tenantId, bounds.start.toISOString(), bounds.end.toISOString()];
  const overlapCompanionSql =
    "EXISTS (SELECT 1 FROM public.service_jobs d WHERE " +
    serviceTenantSql("d", "$1") +
    " AND d.deleted_at IS NULL AND d.status <> 'canceled'" +
    " AND d.technician_id IS NOT DISTINCT FROM j.technician_id" +
    " AND d.scheduled_start >= $2::timestamptz AND d.scheduled_start < $3::timestamptz" +
    " AND j.scheduled_start < d.scheduled_start + (d.duration_hours * interval '1 hour')" +
    " AND d.scheduled_start < j.scheduled_start + (j.duration_hours * interval '1 hour'))";
  const [techs, boardRows, companionRows, spillInRows, unassignedRows] = await Promise.all([
    sql(
      "SELECT id, name, initials, trade, color_hue FROM public.service_technicians t WHERE " +
        serviceTenantSql("t", "$1") +
        " AND t.deleted_at IS NULL AND t.active ORDER BY t.sort_order, t.name",
      [tenantId]
    ),
    sql(
      boardJobSelect +
        boardDayRangeSql("$2", "$3") +
        " AND j.scheduled_start + (j.duration_hours * interval '1 hour') > $2::timestamptz",
      boardBounds
    ),
    // Spill-in/spill-out companions. Under the duration CHECK a companion j of an in-day d
    // satisfies d.start - j.dur < j.start < d.start + d.dur, so j.start lies in
    // [dayStart - 24h, dayEnd + 24h): a bounded index range instead of a full tenant scan.
    sql(
      boardJobSelect +
        boardLookbackRangeSql("$2", "$3") +
        " AND NOT (" +
        boardDayRangeSql("$2", "$3") +
        ") AND " +
        overlapCompanionSql,
      boardBounds
    ),
    sql(boardJobSelect + boardSpillInRangeSql("$2"), [tenantId, bounds.start.toISOString()]),
    sql(
      "SELECT j.id, j.number, j.summary, j.priority, j.duration_hours, j.scheduled_start, c.name AS customer_name, l.address, l.city " +
        "FROM public.service_jobs j INNER JOIN public.service_customers c ON c.id = j.customer_id AND " +
        serviceTenantSql("c", "$1") +
        " AND c.deleted_at IS NULL INNER JOIN public.service_locations l ON l.id = j.location_id AND " +
        serviceTenantSql("l", "$1") +
        " AND l.deleted_at IS NULL WHERE " +
        serviceTenantSql("j", "$1") +
        " AND j.deleted_at IS NULL AND j.technician_id IS NULL AND j.status = 'unassigned' ORDER BY j.number DESC",
      [tenantId]
    ),
  ]);
  function mapBoardJob(r: Record<string, unknown>) {
    const start = isoOrNull(r.scheduled_start) || "";
    return {
      id: String(r.id),
      number: num(r.number),
      customerName: String(r.customer_name || ""),
      customerLastName: customerLastWord(String(r.customer_name || "")),
      summary: String(r.summary || ""),
      jobType: asType(r.job_type),
      status: asStatus(r.status),
      priority: asPriority(r.priority),
      technicianId: String(r.technician_id),
      startHour: start ? instantToZonedHour(start, settings.timezone) : settings.dayStartHour,
      durationHours: num(r.duration_hours),
      scheduledStart: start,
    };
  }
  const mapped = boardRows.concat(companionRows).map(mapBoardJob);
  const startMs = bounds.start.getTime();
  const endMs = bounds.end.getTime();
  const jobs = mapped.filter(function (j) {
    if (!j.scheduledStart) return false;
    const t = new Date(j.scheduledStart).getTime();
    return t >= startMs && t < endMs;
  });
  const spillIns = spillInRows.map(mapBoardJob).filter(function (j) {
    if (!j.scheduledStart) return false;
    const t = new Date(j.scheduledStart).getTime();
    return spillInOverlapsDayStart(t, j.durationHours, startMs);
  });
  const overlapJobs = mapped.map(function (j) {
    return {
      id: j.id,
      technicianId: j.technicianId,
      scheduledStart: j.scheduledStart,
      durationHours: j.durationHours,
      status: j.status,
    };
  });
  const onBoard: Record<string, boolean> = {};
  for (let i = 0; i < jobs.length; i++) onBoard[jobs[i].id] = true;
  const overlapPairs = findOverlaps(overlapJobs).filter(function (pair) {
    return onBoard[pair.jobId] || onBoard[pair.withJobId];
  });
  return {
    date: date,
    timezone: settings.timezone,
    dayStartHour: settings.dayStartHour,
    dayEndHour: settings.dayEndHour,
    nowHour: nowHour,
    technicians: techs.map(function (t) {
      const id = String(t.id);
      return {
        id: id,
        name: String(t.name || ""),
        initials: strOrNull(t.initials),
        trade: strOrNull(t.trade),
        colorHue: numOrNull(t.color_hue),
        bookedHours: bookedHours(jobs, id),
      };
    }),
    jobs: jobs,
    spillIns: spillIns,
    unassigned: unassignedRows.map(function (r) {
      return {
        id: String(r.id),
        number: num(r.number),
        customerName: String(r.customer_name || ""),
        summary: String(r.summary || ""),
        priority: asPriority(r.priority),
        address: String(r.address || ""),
        city: strOrNull(r.city),
        durationHours: num(r.duration_hours),
        scheduledStart: isoOrNull(r.scheduled_start),
      };
    }),
    overlaps: overlapPairs,
  };
}

export async function loadMyDay(
  tenantId: string,
  opts: { date?: string | null; tech?: string | null; actor: JobActor },
  sqlImpl?: ServiceSql
): Promise<MyDayDto> {
  const sql = sqlOrDefault(sqlImpl);
  const settings = await loadSettings(tenantId, sql);
  const date = parseDateParam(opts.date || null, settings.timezone);
  const bounds = dayBoundsUtc(date, settings.timezone);
  const techOnly = isTechnicianActor(opts.actor);
  if (techOnly && !opts.actor.techId) throw serviceClientError(403, TECH_FORBIDDEN.manage);
  if (opts.tech && !isUuid(opts.tech)) throw serviceClientError(400, "Technician is invalid.");
  let technicianId = techOnly ? opts.actor.techId : opts.tech || opts.actor.techId;
  const techs = await sql(
    "SELECT id, name, initials, trade, color_hue FROM public.service_technicians t WHERE " +
      serviceTenantSql("t", "$1") +
      " AND t.deleted_at IS NULL AND t.active ORDER BY t.sort_order, t.name",
    [tenantId]
  );
  const techDtos = techs.map(function (t) {
    return {
      id: String(t.id),
      name: String(t.name || ""),
      initials: strOrNull(t.initials),
      trade: strOrNull(t.trade),
      colorHue: numOrNull(t.color_hue),
    };
  });
  if (techOnly && technicianId && opts.tech && opts.tech !== technicianId) {
    throw serviceClientError(403, TECH_FORBIDDEN.manage);
  }
  if (!technicianId && techDtos.length && !techOnly) technicianId = null;
  let technician = null;
  if (technicianId) {
    for (let i = 0; i < techDtos.length; i++) if (techDtos[i].id === technicianId) technician = techDtos[i];
    if (!technician) {
      const extra = await sql(
        "SELECT id, name, initials, trade, color_hue FROM public.service_technicians t WHERE " +
          serviceTenantSql("t", "$1") +
          " AND t.id = $2::uuid AND t.deleted_at IS NULL LIMIT 1",
        [tenantId, technicianId]
      );
      if (extra[0]) {
        technician = {
          id: String(extra[0].id),
          name: String(extra[0].name || ""),
          initials: strOrNull(extra[0].initials),
          trade: strOrNull(extra[0].trade),
          colorHue: numOrNull(extra[0].color_hue),
        };
      }
    }
  }
  const jobs = technicianId
    ? await sql(
        "SELECT j.id, j.number, j.job_type, j.status, j.priority, j.summary, j.scheduled_start, j.duration_hours, " +
          "j.arrival_window_minutes, j.completed_at, c.name AS customer_name, c.phone AS customer_phone, " +
          "l.address, l.city, l.state, l.zip, l.access_notes " +
          "FROM public.service_jobs j " +
          "INNER JOIN public.service_customers c ON c.id = j.customer_id AND " +
          serviceTenantSql("c", "$1") +
          " AND c.deleted_at IS NULL " +
          "INNER JOIN public.service_locations l ON l.id = j.location_id AND " +
          serviceTenantSql("l", "$1") +
          " AND l.deleted_at IS NULL WHERE " +
          serviceTenantSql("j", "$1") +
          " AND j.deleted_at IS NULL AND j.status <> 'canceled' AND j.technician_id = $2::uuid " +
          "AND j.scheduled_start >= $3::timestamptz AND j.scheduled_start < $4::timestamptz " +
          "ORDER BY j.scheduled_start",
        [tenantId, technicianId, bounds.start.toISOString(), bounds.end.toISOString()]
      )
    : [];
  return {
    date: date,
    timezone: settings.timezone,
    technician: technician,
    technicians: techOnly ? undefined : techDtos,
    jobs: jobs.map(function (r) {
      return {
        id: String(r.id),
        number: num(r.number),
        jobType: asType(r.job_type),
        status: asStatus(r.status),
        priority: asPriority(r.priority),
        summary: String(r.summary || ""),
        scheduledStart: isoOrNull(r.scheduled_start),
        durationHours: num(r.duration_hours),
        arrivalWindowMinutes: numOrNull(r.arrival_window_minutes),
        completedAt: isoOrNull(r.completed_at),
        customerName: String(r.customer_name || ""),
        customerPhone: strOrNull(r.customer_phone),
        address: String(r.address || ""),
        city: strOrNull(r.city),
        state: strOrNull(r.state),
        zip: strOrNull(r.zip),
        accessNotes: strOrNull(r.access_notes),
      };
    }),
  };
}

/** Fallback if requireServiceTenant's techId is missing. */
export async function resolveTechForUser(
  tenantId: string,
  userId: string,
  sqlImpl?: ServiceSql
): Promise<{ techId: string; serviceRole: string } | null> {
  if (!isUuid(userId)) return null;
  const sql = sqlOrDefault(sqlImpl);
  const rows = await sql(
    "SELECT id, service_role FROM public.service_technicians t WHERE " +
      serviceTenantSql("t", "$1") +
      " AND t.user_id = $2::uuid AND t.deleted_at IS NULL AND t.active LIMIT 1",
    [tenantId, userId]
  );
  if (!rows[0]) return null;
  return { techId: String(rows[0].id), serviceRole: String(rows[0].service_role || "technician") };
}

export function actorFromAuth(auth: {
  username: string;
  userId: string;
  techId: string | null;
  serviceRole: import("./types").ServiceRole;
  isMaster: boolean;
}): JobActor {
  return {
    username: auth.username,
    userId: auth.userId,
    techId: auth.techId,
    serviceRole: auth.serviceRole,
    isMaster: auth.isMaster,
  };
}
