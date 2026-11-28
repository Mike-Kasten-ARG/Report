"use client";

import { useId, useState } from "react";
import { formatArrivalWindow } from "../../../lib/service/dispatch";
import {
  ARRIVAL_WINDOWS,
  durationSelectHours,
  formatDurationHoursLabel,
  JOB_PRIORITIES,
  JOB_TYPES,
  telHref,
  type FormTechnicianDto,
  type JobDetailDto,
} from "../../../lib/service/jobsModel";
import PriorityChip from "./PriorityChip";

export async function resolvePatchError(result: unknown): Promise<string | null> {
  try {
    const value = await result;
    if (typeof value === "string" && value) return value;
    return null;
  } catch (err: unknown) {
    return err instanceof Error ? err.message : "Couldn't save.";
  }
}

export function JobDurationSelect({
  value,
  disabled,
  error,
  onChange,
}: {
  value: number;
  disabled?: boolean;
  error: string | null;
  onChange: (hours: number) => void;
}) {
  const errorId = useId();
  const options = durationSelectHours(value);
  return (
    <>
      <select
        className="min-h-11 rounded-lg border border-m-border bg-m-dark px-2 text-sm text-m-text"
        value={value}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={function (e) {
          onChange(Number(e.target.value));
        }}
      >
        {options.map(function (d) {
          return (
            <option key={d} value={d}>
              {formatDurationHoursLabel(d)}
            </option>
          );
        })}
      </select>
      {error ? (
        <p id={errorId} className="mt-1 text-xs" style={{ color: "var(--svc-bad, #f06b5f)" }} role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}

export default function JobScheduleCard({
  detail,
  technicians,
  timezone,
  readOnly,
  onAssign,
  onPatch,
}: {
  detail: JobDetailDto;
  technicians: FormTechnicianDto[];
  timezone: string;
  readOnly?: boolean;
  onAssign: (technicianId: string | null) => void;
  onPatch: (body: Record<string, unknown>) => void | Promise<unknown>;
}) {
  const job = detail.job;
  const [durationError, setDurationError] = useState<string | null>(null);
  const arrival = formatArrivalWindow(job.scheduledStart, job.durationHours, job.arrivalWindowMinutes, timezone);
  const phone = telHref(detail.customer.phone);
  return (
    <section className="rounded-xl border border-m-border bg-m-card p-4">
      <h2 className="text-[15px] font-semibold text-m-text">Schedule</h2>
      <dl className="mt-3 space-y-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="text-m-text-muted">Technician</dt>
          <dd className="min-w-[12rem] flex-1">
            <select
              className="w-full min-h-11 rounded-lg border border-m-border bg-m-dark px-2 text-sm text-m-text"
              value={job.technicianId || ""}
              disabled={readOnly}
              onChange={function (e) {
                onAssign(e.target.value || null);
              }}
            >
              <option value="">Unassigned</option>
              {technicians.map(function (t) {
                return (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                );
              })}
            </select>
          </dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="text-m-text-muted">Arrival</dt>
          <dd className="text-m-text">{arrival}</dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="text-m-text-muted">Priority</dt>
          <dd>
            {readOnly ? (
              <PriorityChip priority={job.priority} />
            ) : (
              <select
                className="min-h-11 rounded-lg border border-m-border bg-m-dark px-2 text-sm text-m-text"
                value={job.priority}
                onChange={function (e) {
                  onPatch({ priority: e.target.value });
                }}
              >
                {JOB_PRIORITIES.map(function (p) {
                  return (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  );
                })}
              </select>
            )}
          </dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="text-m-text-muted">Type</dt>
          <dd>
            <select
              className="min-h-11 rounded-lg border border-m-border bg-m-dark px-2 text-sm text-m-text"
              value={job.jobType}
              disabled={readOnly}
              onChange={function (e) {
                onPatch({ jobType: e.target.value });
              }}
            >
              {JOB_TYPES.map(function (t) {
                return (
                  <option key={t} value={t}>
                    {t}
                  </option>
                );
              })}
            </select>
          </dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="text-m-text-muted">Duration</dt>
          <dd>
            <JobDurationSelect
              value={job.durationHours}
              disabled={readOnly}
              error={durationError}
              onChange={function (hours) {
                const pending = onPatch({ durationHours: hours });
                resolvePatchError(pending).then(function (message) {
                  setDurationError(message);
                });
              }}
            />
          </dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="text-m-text-muted">Window</dt>
          <dd>
            <select
              className="min-h-11 rounded-lg border border-m-border bg-m-dark px-2 text-sm text-m-text"
              value={job.arrivalWindowMinutes || ""}
              disabled={readOnly}
              onChange={function (e) {
                onPatch({ arrivalWindowMinutes: e.target.value ? Number(e.target.value) : null });
              }}
            >
              <option value="">Duration</option>
              {ARRIVAL_WINDOWS.map(function (m) {
                return (
                  <option key={m} value={m}>
                    {m / 60} h
                  </option>
                );
              })}
            </select>
          </dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="text-m-text-muted">Customer</dt>
          <dd className="text-m-text">
            {phone ? (
              <a href={phone} className="text-m-accent underline">
                {detail.customer.phone}
              </a>
            ) : (
              detail.customer.phone || "—"
            )}
          </dd>
        </div>
      </dl>
    </section>
  );
}
