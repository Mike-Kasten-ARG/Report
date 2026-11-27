"use client";

import { formatArrivalWindow } from "../../../lib/service/dispatch";
import {
  ARRIVAL_WINDOWS,
  JOB_DURATIONS,
  JOB_PRIORITIES,
  JOB_TYPES,
  telHref,
  type FormTechnicianDto,
  type JobDetailDto,
} from "../../../lib/service/jobsModel";
import PriorityChip from "./PriorityChip";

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
  onPatch: (body: Record<string, unknown>) => void;
}) {
  const job = detail.job;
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
            <select
              className="min-h-11 rounded-lg border border-m-border bg-m-dark px-2 text-sm text-m-text"
              value={job.durationHours}
              disabled={readOnly}
              onChange={function (e) {
                onPatch({ durationHours: Number(e.target.value) });
              }}
            >
              {JOB_DURATIONS.map(function (d) {
                return (
                  <option key={d} value={d}>
                    {d} h
                  </option>
                );
              })}
            </select>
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
