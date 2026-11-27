"use client";

import Link from "next/link";
import { formatArrivalWindow, formatClock } from "../../../lib/service/dispatch";
import {
  mapsUrl,
  nextStatus,
  telHref,
  type JobStatus,
  type MyDayJobDto,
} from "../../../lib/service/jobsModel";
import { serviceJobHref } from "../../../lib/service/routes";
import PriorityChip from "./PriorityChip";
import StatusChip from "./StatusChip";

function actionLabel(status: JobStatus): string | null {
  if (status === "scheduled") return "On my way";
  if (status === "dispatched") return "Start job";
  if (status === "working") return "Done";
  return null;
}

export default function MyDayJobCard({
  job,
  timezone,
  onAction,
}: {
  job: MyDayJobDto;
  timezone: string;
  onAction: (id: string, to: JobStatus, note?: string) => void;
}) {
  const range = formatArrivalWindow(job.scheduledStart, job.durationHours, job.arrivalWindowMinutes, timezone);
  const maps = mapsUrl({ address: job.address, city: job.city, state: job.state, zip: job.zip });
  const call = telHref(job.customerPhone);
  const action = actionLabel(job.status);
  const next = nextStatus(job.status);
  const done = job.status === "done" || job.status === "invoiced";
  return (
    <article
      className="rounded-xl border border-m-border bg-m-card p-4"
      style={done ? { opacity: 0.72 } : undefined}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-bold text-m-text">{range === "Not scheduled" ? "Unscheduled" : range.split(" · ").pop()}</p>
        <StatusChip status={job.status} />
      </div>
      <p className="mt-1 text-sm text-m-text">
        #{job.number} · {job.jobType}{" "}
        {job.priority !== "Normal" ? <PriorityChip priority={job.priority} /> : null}
      </p>
      <p className="mt-1 font-semibold text-m-text">{job.customerName}</p>
      <p className="mt-1 text-sm text-m-text-muted">{job.summary}</p>
      <a href={maps} target="_blank" rel="noopener" className="mt-2 inline-flex min-h-11 items-center text-sm text-m-accent underline">
        {job.address}
        {job.city ? ", " + job.city : ""}
      </a>
      {job.accessNotes ? <p className="mt-1 text-xs text-m-text-muted">{job.accessNotes}</p> : null}
      {done && job.completedAt ? (
        <p className="mt-2 text-sm text-m-text-muted">Done {formatClock(job.completedAt, timezone)}</p>
      ) : null}
      {action && next ? (
        <button
          type="button"
          className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-m-accent text-sm font-semibold text-m-on-accent"
          onClick={function () {
            onAction(job.id, next, job.status === "scheduled" ? "on my way" : undefined);
          }}
        >
          {action}
        </button>
      ) : null}
      <div className="mt-2 grid grid-cols-3 gap-2">
        {call ? (
          <a href={call} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-m-border text-sm text-m-text">
            Call
          </a>
        ) : (
          <span className="inline-flex min-h-11 items-center justify-center rounded-lg border border-m-border text-sm text-m-text-muted">
            Call
          </span>
        )}
        <Link href={serviceJobHref(job.id)} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-m-border text-sm text-m-text">
          Open job
        </Link>
        <Link
          href={serviceJobHref(job.id, "estimates")}
          className="inline-flex min-h-11 items-center justify-center rounded-lg border border-m-border text-sm text-m-text"
        >
          Estimate
        </Link>
      </div>
    </article>
  );
}
