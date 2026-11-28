/**
 * Browser fetch helpers for AskMike Service jobs APIs (Part C).
 * Maps 400 Pick one tenant and 503 setup to curated copy; never surfaces raw bodies.
 */

import { PUBLIC_UI_ERROR_MESSAGE, apiUiErrorText } from "../http/publicErrorMessage";
import { isPickOneTenantError, PICK_ONE_TENANT } from "../tenantScopeConstants";
import {
  SERVICE_DISPATCH_API,
  SERVICE_ESTIMATE_QUICK_ADD_API,
  SERVICE_JOBS_API,
} from "./routes";
import type {
  BoardDto,
  FormOptionsDto,
  JobDetailDto,
  JobEventDto,
  JobListRow,
  JobCounts,
  JobOverlapHit,
  MyDayDto,
} from "./jobsModel";

export class JobsRequestError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "JobsRequestError";
    this.status = status;
    this.code = code;
  }
}

export function isSetupNeededError(err: unknown): boolean {
  return err instanceof JobsRequestError && (err.code === "service_setup_needed" || err.status === 503);
}

/** Server copy when present; otherwise a create-form fallback. */
export function createJobErrorMessage(err: unknown): string {
  if (err instanceof JobsRequestError && err.message) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return "Couldn't create the job.";
}

async function readBody(res: Response): Promise<Record<string, unknown>> {
  try {
    const data = await res.json();
    return data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-store", ...init });
  } catch {
    throw new JobsRequestError(PUBLIC_UI_ERROR_MESSAGE, 0);
  }
  const body = await readBody(res);
  if (!res.ok) {
    if (isPickOneTenantError(body) || isPickOneTenantError(body.error)) {
      throw new JobsRequestError(PICK_ONE_TENANT, res.status, typeof body.code === "string" ? body.code : undefined);
    }
    const message = apiUiErrorText(body.error || PUBLIC_UI_ERROR_MESSAGE, res.status);
    throw new JobsRequestError(message, res.status, typeof body.code === "string" ? body.code : undefined);
  }
  return body as T;
}

export function jobsListUrl(status?: string | null, limit?: number): string {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (limit) params.set("limit", String(limit));
  const q = params.toString();
  return q ? SERVICE_JOBS_API + "?" + q : SERVICE_JOBS_API;
}

export function fetchJobs(status?: string | null) {
  return fetchJson<{ jobs: JobListRow[]; counts: JobCounts; total: number }>(jobsListUrl(status));
}

export function fetchJob(id: string) {
  return fetchJson<JobDetailDto>(SERVICE_JOBS_API + "/" + encodeURIComponent(id));
}

export function fetchJobEvents(id: string) {
  return fetchJson<{ events: JobEventDto[] }>(SERVICE_JOBS_API + "/" + encodeURIComponent(id) + "/events");
}

export function fetchFormOptions() {
  return fetchJson<FormOptionsDto>(SERVICE_JOBS_API + "/form-options");
}

export function fetchBoard(date?: string | null) {
  const q = date ? "?date=" + encodeURIComponent(date) : "";
  return fetchJson<BoardDto>(SERVICE_DISPATCH_API + q);
}

export function fetchMyDay(date?: string | null, tech?: string | null) {
  const params = new URLSearchParams();
  if (date) params.set("date", date);
  if (tech) params.set("tech", tech);
  const q = params.toString();
  return fetchJson<MyDayDto>(SERVICE_JOBS_API + "/my-day" + (q ? "?" + q : ""));
}

export function createJob(body: Record<string, unknown>) {
  return fetchJson<{ job: JobDetailDto; overlaps: JobOverlapHit[] }>(SERVICE_JOBS_API, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function patchJob(id: string, body: Record<string, unknown>) {
  return fetchJson<{ job: JobDetailDto }>(SERVICE_JOBS_API + "/" + encodeURIComponent(id), {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function postJobStatus(id: string, to: string, extra?: { reason?: string; note?: string }) {
  return fetchJson<{ job: JobDetailDto }>(SERVICE_JOBS_API + "/" + encodeURIComponent(id) + "/status", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ to: to, reason: extra && extra.reason, note: extra && extra.note }),
  });
}

export function postJobAssign(
  id: string,
  body: { technicianId: string | null; date?: string; startHour?: number }
) {
  return fetchJson<{ job: JobDetailDto; overlaps: JobOverlapHit[] }>(
    SERVICE_JOBS_API + "/" + encodeURIComponent(id) + "/assign",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }
  );
}

export async function postQuickAdd(jobId: string, installedEquipmentId: string, mode: "full" | "repair") {
  return fetchJson<{ estimateId?: string }>(SERVICE_ESTIMATE_QUICK_ADD_API, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId: jobId, installedEquipmentId: installedEquipmentId, mode: mode }),
  });
}
