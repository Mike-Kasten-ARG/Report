/**
 * Pure job workflow helpers (Part C). Status transitions, assign rules, booking
 * validation, and display formatters. No SQL, no I/O.
 */

import { isValidYmd, snapHalfHour } from "./dispatch";
import {
  JOB_PRIORITIES,
  JOB_STATUS_FLOW,
  JOB_STATUS_LABELS,
  JOB_STATUSES,
  JOB_TYPES,
  formatJobNumber,
  type JobPriority,
  type JobStatus,
  type JobType,
  type ServiceRole,
} from "./types";

export { JOB_PRIORITIES, JOB_STATUS_FLOW, JOB_STATUS_LABELS, JOB_STATUSES, JOB_TYPES, formatJobNumber };
export type { JobPriority, JobStatus, JobType };

export const STEPPER_STATUSES: JobStatus[] = JOB_STATUS_FLOW.slice();

export const JOB_DURATIONS = [1, 1.5, 2, 3, 4, 6, 8] as const;
export type JobDurationHours = (typeof JOB_DURATIONS)[number];
export const MAX_DURATION_HOURS = 8;

/** Labels match the Duration select: "1 h", "1.5 h", "24 h". */
export function formatDurationHoursLabel(hours: number): string {
  return String(hours) + " h";
}

/**
 * JOB_DURATIONS plus the current value when it isn't in that list (imports / 24h rows).
 * Does not change which durations new jobs can pick.
 */
export function durationSelectHours(current: number): number[] {
  const out: number[] = [];
  let found = false;
  for (let i = 0; i < JOB_DURATIONS.length; i++) {
    out.push(JOB_DURATIONS[i]);
    if (JOB_DURATIONS[i] === current) found = true;
  }
  if (Number.isFinite(current) && !found) {
    out.push(current);
    out.sort(function (a, b) {
      return a - b;
    });
  }
  return out;
}

export const ARRIVAL_WINDOWS = [60, 120, 240] as const;
export type ArrivalWindowMinutes = (typeof ARRIVAL_WINDOWS)[number];

export const DEFAULT_SUMMARY_SUFFIX = " visit";
export const DEFAULT_ASSIGN_HOUR = 13;
export const MAX_SUMMARY_LENGTH = 2000;
export const MAX_REASON_LENGTH = 500;
export const JOBS_LIST_LIMIT = 500;

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const DATE_YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

export type JobActor = {
  username: string;
  userId: string;
  techId: string | null;
  serviceRole: ServiceRole;
  isMaster: boolean;
};

/** Linked technician (not a Master previewing). */
export function isTechnicianActor(actor: Pick<JobActor, "isMaster" | "serviceRole">): boolean {
  return !actor.isMaster && actor.serviceRole === "technician";
}

/**
 * Technician list/detail/events scope. `forbidden` when a technician login has no techId
 * (fail closed). `null` techId means office (no filter).
 */
export function scopedTechId(
  actor: Pick<JobActor, "isMaster" | "serviceRole" | "techId">
): { ok: true; techId: string | null } | { ok: false } {
  if (!isTechnicianActor(actor)) return { ok: true, techId: null };
  if (!actor.techId) return { ok: false };
  return { ok: true, techId: actor.techId };
}

export const TECH_FORBIDDEN = {
  dispatch: "The dispatch board is for the office. Open My Day.",
  create: "Technicians can't create jobs.",
  assign: "Technicians can't assign jobs.",
  edit: "Technicians can't edit jobs.",
  manage: "This action is for the office.",
} as const;

const NEXT_STATUS: Partial<Record<JobStatus, JobStatus>> = {
  scheduled: "dispatched",
  dispatched: "working",
  working: "done",
};

/** Legal moves for POST /status. Assign/unassign is a separate API. */
const ALLOWED_TRANSITIONS: Record<JobStatus, readonly JobStatus[]> = {
  unassigned: ["canceled"],
  scheduled: ["dispatched", "canceled"],
  dispatched: ["working", "canceled"],
  working: ["done", "canceled"],
  done: [],
  invoiced: [],
  canceled: ["unassigned"],
};

export function isJobStatus(value: unknown): value is JobStatus {
  return typeof value === "string" && (JOB_STATUSES as readonly string[]).indexOf(value) >= 0;
}

export function isJobType(value: unknown): value is JobType {
  return typeof value === "string" && (JOB_TYPES as readonly string[]).indexOf(value) >= 0;
}

export function isJobPriority(value: unknown): value is JobPriority {
  return typeof value === "string" && (JOB_PRIORITIES as readonly string[]).indexOf(value) >= 0;
}

export function isJobDuration(value: unknown): value is JobDurationHours {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return false;
  for (let i = 0; i < JOB_DURATIONS.length; i++) if (JOB_DURATIONS[i] === n) return true;
  return false;
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

/** 0 ≤ h < 24, snapped to 30 minutes. Invalid → null. */
export function parseStartHour(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0 || n >= 24) return null;
  const snapped = snapHalfHour(n);
  if (snapped < 0 || snapped >= 24) return null;
  return snapped;
}

export function nextStatus(status: JobStatus): JobStatus | null {
  return NEXT_STATUS[status] || null;
}

export function canTransition(from: JobStatus, to: JobStatus): boolean {
  if (to === "invoiced") return false;
  const allowed = ALLOWED_TRANSITIONS[from] || [];
  return allowed.indexOf(to) >= 0;
}

export function illegalTransitionMessage(from: JobStatus, to: JobStatus): string {
  return "Can't move a " + from + " job to " + to + ".";
}

export function markStatusLabel(status: JobStatus): string {
  return "Mark " + (JOB_STATUS_LABELS[status] || status).toLowerCase();
}

export type AssignableJob = {
  status: JobStatus;
  technicianId: string | null;
  scheduledStart: string | null;
};

export type ApplyAssignOk = {
  ok: true;
  status: JobStatus;
  technicianId: string | null;
  scheduledStart: string | null;
};
export type ApplyAssignFail = { ok: false; error: string };
export type ApplyAssignResult = ApplyAssignOk | ApplyAssignFail;

export function canReassign(status: JobStatus): boolean {
  return status === "unassigned" || status === "scheduled" || status === "dispatched" || status === "working";
}

export function reassignLockedMessage(status: JobStatus): string {
  const first = (status[0] || "").toLowerCase();
  const article = first === "a" || first === "e" || first === "i" || first === "o" || first === "u" ? "an" : "a";
  return "Can't reassign " + article + " " + status + " job.";
}

/**
 * Prototype assignment rules:
 * - tech + start on unassigned → scheduled
 * - clear tech → unassigned and start null (scheduled / dispatched / working only)
 * - dispatched/working keep their status when reassigned
 * - done / invoiced / canceled cannot be assigned or unassigned
 */
export function applyAssign(
  job: AssignableJob,
  technicianId: string | null,
  scheduledStart: string | null
): ApplyAssignResult {
  if (!canReassign(job.status)) {
    return { ok: false, error: reassignLockedMessage(job.status) };
  }
  if (!technicianId) {
    return { ok: true, status: "unassigned", technicianId: null, scheduledStart: null };
  }
  const start = scheduledStart;
  if (job.status === "unassigned") {
    return { ok: true, status: "scheduled", technicianId: technicianId, scheduledStart: start };
  }
  return { ok: true, status: job.status, technicianId: technicianId, scheduledStart: start || job.scheduledStart };
}

export type NewJobInput = {
  customerId?: unknown;
  locationId?: unknown;
  jobType?: unknown;
  priority?: unknown;
  durationHours?: unknown;
  summary?: unknown;
  technicianId?: unknown;
  date?: unknown;
  startHour?: unknown;
  arrivalWindowMinutes?: unknown;
};

export type ValidNewJob = {
  customerId: string;
  locationId: string;
  jobType: JobType;
  priority: JobPriority;
  durationHours: JobDurationHours;
  summary: string;
  technicianId: string | null;
  date: string | null;
  startHour: number | null;
  arrivalWindowMinutes: number | null;
};

export type NewJobValidation =
  | { ok: true; value: ValidNewJob }
  | { ok: false; error: string; field?: string };

export function defaultSummaryForType(jobType: JobType): string {
  return jobType + DEFAULT_SUMMARY_SUFFIX;
}

export function validateNewJob(body: NewJobInput): NewJobValidation {
  if (!isUuid(body.customerId)) return { ok: false, error: "Customer is required.", field: "customerId" };
  if (!isUuid(body.locationId)) return { ok: false, error: "Location is required.", field: "locationId" };
  const jobType: JobType = body.jobType == null || body.jobType === "" ? "Repair" : (body.jobType as JobType);
  if (!isJobType(jobType)) return { ok: false, error: "Job type is invalid.", field: "jobType" };
  const priority: JobPriority =
    body.priority == null || body.priority === "" ? "Normal" : (body.priority as JobPriority);
  if (!isJobPriority(priority)) return { ok: false, error: "Priority is invalid.", field: "priority" };
  const durationHours = body.durationHours == null || body.durationHours === "" ? 2 : Number(body.durationHours);
  if (!isJobDuration(durationHours)) return { ok: false, error: "Duration is invalid.", field: "durationHours" };
  let summary = typeof body.summary === "string" ? body.summary.trim() : "";
  if (!summary) summary = defaultSummaryForType(jobType);
  if (summary.length > MAX_SUMMARY_LENGTH) return { ok: false, error: "Summary is too long.", field: "summary" };
  let technicianId: string | null = null;
  if (body.technicianId != null && body.technicianId !== "") {
    if (!isUuid(body.technicianId)) return { ok: false, error: "Technician is invalid.", field: "technicianId" };
    technicianId = body.technicianId;
  }
  let date: string | null = null;
  if (body.date != null && body.date !== "") {
    if (typeof body.date !== "string" || !isValidYmd(body.date)) {
      return { ok: false, error: "Date is invalid.", field: "date" };
    }
    date = body.date;
  }
  let startHour: number | null = null;
  if (body.startHour != null && body.startHour !== "") {
    const h = parseStartHour(body.startHour);
    if (h == null) return { ok: false, error: "Start time is invalid.", field: "startHour" };
    startHour = h;
  }
  let arrivalWindowMinutes: number | null = null;
  if (body.arrivalWindowMinutes != null && body.arrivalWindowMinutes !== "") {
    const m = Number(body.arrivalWindowMinutes);
    let okWin = false;
    for (let i = 0; i < ARRIVAL_WINDOWS.length; i++) if (ARRIVAL_WINDOWS[i] === m) okWin = true;
    if (!okWin) return { ok: false, error: "Arrival window is invalid.", field: "arrivalWindowMinutes" };
    arrivalWindowMinutes = m;
  }
  return {
    ok: true,
    value: {
      customerId: body.customerId,
      locationId: body.locationId,
      jobType: jobType,
      priority: priority,
      durationHours: durationHours,
      summary: summary,
      technicianId: technicianId,
      date: date,
      startHour: startHour,
      arrivalWindowMinutes: arrivalWindowMinutes,
    },
  };
}

export type ArrivalJob = {
  scheduledStart: string | null;
  durationHours: number;
  arrivalWindowMinutes: number | null;
};

export function arrivalRange(job: ArrivalJob): { start: Date; end: Date } | null {
  if (!job.scheduledStart) return null;
  const start = new Date(job.scheduledStart);
  if (Number.isNaN(start.getTime())) return null;
  const minutes =
    job.arrivalWindowMinutes != null && Number.isFinite(job.arrivalWindowMinutes)
      ? job.arrivalWindowMinutes
      : Number(job.durationHours) * 60;
  return { start: start, end: new Date(start.getTime() + minutes * 60 * 1000) };
}

export type MapsLocation = {
  address?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
};

export function mapsUrl(location: MapsLocation): string {
  const stateZip = [location.state, location.zip].filter(Boolean).join(" ").trim();
  const q = [location.address, location.city, stateZip].filter(function (p) {
    return p && String(p).trim();
  }).join(", ");
  return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q);
}

export function telHref(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = String(phone).replace(/[^\d+]/g, "");
  return digits ? "tel:" + digits : null;
}

export function customerLastWord(name: string): string {
  const parts = String(name || "").trim().split(/\s+/);
  return parts[parts.length - 1] || name;
}

export function formatMoney(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value);
}

export function formatOverlapList(overlaps: { number: number }[]): string {
  const nums: string[] = [];
  for (let i = 0; i < overlaps.length; i++) nums.push("#" + overlaps[i].number);
  if (!nums.length) return "";
  if (nums.length === 1) return nums[0];
  if (nums.length === 2) return nums[0] + " and " + nums[1];
  return nums.slice(0, nums.length - 1).join(", ") + ", and " + nums[nums.length - 1];
}

export function formatOverlapToast(overlaps: { number: number }[], techFirst?: string | null): string {
  const list = formatOverlapList(overlaps);
  if (!list) return "Saved";
  return "Saved. Overlaps " + list + (techFirst ? " for " + techFirst : "") + ".";
}

export type PatchJobInput = {
  summary?: unknown;
  priority?: unknown;
  jobType?: unknown;
  durationHours?: unknown;
  arrivalWindowMinutes?: unknown;
};

export type ValidPatchJob = {
  summary?: string;
  priority?: JobPriority;
  jobType?: JobType;
  durationHours?: JobDurationHours;
  arrivalWindowMinutes?: number | null;
};

export function validatePatchJob(body: PatchJobInput): { ok: true; value: ValidPatchJob } | { ok: false; error: string } {
  const value: ValidPatchJob = {};
  let any = false;
  if (Object.prototype.hasOwnProperty.call(body, "summary")) {
    if (typeof body.summary !== "string") return { ok: false, error: "Summary is invalid." };
    const summary = body.summary.trim();
    if (!summary) return { ok: false, error: "Summary is required." };
    if (summary.length > MAX_SUMMARY_LENGTH) return { ok: false, error: "Summary is too long." };
    value.summary = summary;
    any = true;
  }
  if (Object.prototype.hasOwnProperty.call(body, "priority")) {
    if (!isJobPriority(body.priority)) return { ok: false, error: "Priority is invalid." };
    value.priority = body.priority;
    any = true;
  }
  if (Object.prototype.hasOwnProperty.call(body, "jobType")) {
    if (!isJobType(body.jobType)) return { ok: false, error: "Job type is invalid." };
    value.jobType = body.jobType;
    any = true;
  }
  if (Object.prototype.hasOwnProperty.call(body, "durationHours")) {
    if (!isJobDuration(body.durationHours)) return { ok: false, error: "Duration is invalid." };
    value.durationHours = Number(body.durationHours) as JobDurationHours;
    any = true;
  }
  if (Object.prototype.hasOwnProperty.call(body, "arrivalWindowMinutes")) {
    if (body.arrivalWindowMinutes == null || body.arrivalWindowMinutes === "") {
      value.arrivalWindowMinutes = null;
    } else {
      const m = Number(body.arrivalWindowMinutes);
      let okWin = false;
      for (let i = 0; i < ARRIVAL_WINDOWS.length; i++) if (ARRIVAL_WINDOWS[i] === m) okWin = true;
      if (!okWin) return { ok: false, error: "Arrival window is invalid." };
      value.arrivalWindowMinutes = m;
    }
    any = true;
  }
  if (!any) return { ok: false, error: "Nothing to update." };
  return { ok: true, value: value };
}

// ---------------------------------------------------------------------------
// API DTOs (JSON contracts for C routes; client-safe, no SQL)
// ---------------------------------------------------------------------------
export type JobListRow = {
  id: string;
  number: number;
  customerId: string;
  customerName: string;
  summary: string;
  jobType: JobType;
  technicianId: string | null;
  technicianName: string | null;
  scheduledStart: string | null;
  durationHours: number;
  status: JobStatus;
  priority: JobPriority;
};

export type JobCounts = Record<JobStatus, number> & { all: number };

export type JobOverlapHit = { jobId: string; number: number };

export type JobCustomerDto = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
};

export type JobLocationDto = {
  id: string;
  label: string;
  address: string;
  city: string | null;
  state: string | null;
  zip: string | null;
  accessNotes: string | null;
};

export type JobTechnicianDto = {
  id: string;
  name: string;
  initials: string | null;
  trade: string | null;
  colorHue: number | null;
};

export type JobMoneyDto = {
  estimates: { id: string; number: number; status: string }[];
  soldTotal: number | null;
  invoice: { id: string; number: number } | null;
};

export type JobDetailDto = {
  job: {
    id: string;
    number: number;
    customerId: string;
    locationId: string;
    jobType: JobType;
    priority: JobPriority;
    summary: string;
    status: JobStatus;
    technicianId: string | null;
    scheduledStart: string | null;
    durationHours: number;
    arrivalWindowMinutes: number | null;
    completedAt: string | null;
    canceledReason: string | null;
    createdAt: string;
    updatedAt: string;
  };
  customer: JobCustomerDto;
  location: JobLocationDto;
  technician: JobTechnicianDto | null;
  member: boolean;
  money: JobMoneyDto;
};

export type JobEventDto = {
  event: string;
  fromValue: string | null;
  toValue: string | null;
  note: string | null;
  actor: string | null;
  createdAt: string;
};

export type FormLocationDto = { id: string; label: string; address: string; city: string | null; isPrimary: boolean };
export type FormCustomerDto = { id: string; name: string; phone: string | null; locations: FormLocationDto[] };
export type FormTechnicianDto = { id: string; name: string; initials: string | null; trade: string | null; colorHue: number | null };
export type FormSelfDto = { serviceRole: ServiceRole; techId: string | null; isMaster: boolean };
export type FormOptionsDto = {
  customers: FormCustomerDto[];
  technicians: FormTechnicianDto[];
  settings: { timezone: string; dayStartHour: number; dayEndHour: number };
  self: FormSelfDto;
};

export type BoardJobDto = {
  id: string;
  number: number;
  customerName: string;
  customerLastName: string;
  summary: string;
  jobType: JobType;
  status: JobStatus;
  priority: JobPriority;
  technicianId: string;
  startHour: number;
  durationHours: number;
  scheduledStart: string;
};

export type UnassignedJobDto = {
  id: string;
  number: number;
  customerName: string;
  summary: string;
  priority: JobPriority;
  address: string;
  city: string | null;
  durationHours: number;
  scheduledStart: string | null;
};

export type BoardTechnicianDto = {
  id: string;
  name: string;
  initials: string | null;
  trade: string | null;
  colorHue: number | null;
  bookedHours: number;
};

export type BoardDto = {
  date: string;
  timezone: string;
  dayStartHour: number;
  dayEndHour: number;
  nowHour: number | null;
  technicians: BoardTechnicianDto[];
  jobs: BoardJobDto[];
  /** Display-only tails of jobs that started before `date` and still run after 00:00. Not in `jobs`. */
  spillIns: BoardJobDto[];
  unassigned: UnassignedJobDto[];
  overlaps: { jobId: string; withJobId: string }[];
};

export type MyDayJobDto = {
  id: string;
  number: number;
  jobType: JobType;
  status: JobStatus;
  priority: JobPriority;
  summary: string;
  scheduledStart: string | null;
  durationHours: number;
  arrivalWindowMinutes: number | null;
  completedAt: string | null;
  customerName: string;
  customerPhone: string | null;
  address: string;
  city: string | null;
  state: string | null;
  zip: string | null;
  accessNotes: string | null;
};

export type MyDayDto = {
  date: string;
  timezone: string;
  technician: JobTechnicianDto | null;
  technicians?: FormTechnicianDto[];
  jobs: MyDayJobDto[];
};
