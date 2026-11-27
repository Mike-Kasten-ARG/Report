"use client";

import Link from "next/link";
import { formatJobNumber, markStatusLabel, nextStatus, type JobDetailDto, type JobStatus } from "../../../lib/service/jobsModel";
import { SERVICE_JOBS_HREF, serviceCustomerHref } from "../../../lib/service/routes";
import StatusChip from "./StatusChip";

export default function JobHeader({
  detail,
  readOnly,
  onMark,
  onCancel,
}: {
  detail: JobDetailDto;
  readOnly?: boolean;
  onMark: (to: JobStatus) => void;
  onCancel: () => void;
}) {
  const job = detail.job;
  const next = nextStatus(job.status);
  const canCancel =
    !readOnly &&
    (job.status === "unassigned" || job.status === "scheduled" || job.status === "dispatched" || job.status === "working");
  const address = [detail.location.address, detail.location.city].filter(Boolean).join(", ");
  return (
    <div>
      <Link href={SERVICE_JOBS_HREF} className="text-xs font-semibold uppercase tracking-wide text-m-text-muted">
        ‹ Jobs
      </Link>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-m-text">
            Job {formatJobNumber(job.number)}{" "}
            <span className="font-medium text-m-text-muted">{job.jobType}</span>
          </h1>
          <p className="mt-1 text-sm text-m-text-muted">
            <Link href={serviceCustomerHref(detail.customer.id)} className="font-medium text-m-accent underline">
              {detail.customer.name}
            </Link>
            {detail.member ? (
              <span
                className="svc-chip ml-2"
                style={{
                  color: "var(--m-accent-hex, #1E90FF)",
                  background: "color-mix(in srgb, var(--m-accent-hex, #1E90FF) 12%, transparent)",
                }}
              >
                Member
              </span>
            ) : null}
            {address ? <span> · {address}</span> : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip status={job.status} />
          {next ? (
            <button
              type="button"
              className="inline-flex min-h-11 items-center rounded-lg bg-m-accent px-4 text-sm font-semibold text-m-on-accent"
              onClick={function () {
                onMark(next);
              }}
            >
              {markStatusLabel(next)}
            </button>
          ) : null}
          {job.status === "canceled" && !readOnly ? (
            <button
              type="button"
              className="inline-flex min-h-11 items-center rounded-lg border border-m-border px-4 text-sm text-m-text"
              onClick={function () {
                onMark("unassigned");
              }}
            >
              Reopen
            </button>
          ) : null}
          {canCancel ? (
            <button type="button" className="inline-flex min-h-11 items-center px-2 text-sm text-m-text-muted hover:text-m-text" onClick={onCancel}>
              Cancel job
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
