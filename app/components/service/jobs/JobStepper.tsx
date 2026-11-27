"use client";

import { JOB_STATUS_LABELS, STEPPER_STATUSES, type JobStatus } from "../../../lib/service/jobsModel";

export default function JobStepper({ status }: { status: JobStatus }) {
  const currentIndex = STEPPER_STATUSES.indexOf(status);
  if (status === "canceled") {
    return (
      <div className="mt-4 rounded-xl border border-m-border bg-m-card px-4 py-3 text-sm" style={{ color: "var(--svc-st-canceled, #f06b5f)" }}>
        This job is canceled.
      </div>
    );
  }
  return (
    <div className="mt-4 grid grid-cols-5 gap-2">
      {STEPPER_STATUSES.map(function (step, i) {
        const current = i === currentIndex || (status === "unassigned" && i === -1);
        const past = currentIndex >= 0 && i < currentIndex;
        const color = current
          ? "var(--m-accent-hex, #1E90FF)"
          : past
            ? "color-mix(in srgb, var(--m-accent-hex, #1E90FF) 45%, transparent)"
            : "var(--m-border-hex, #1e3348)";
        const labelColor = current ? "var(--m-accent-hex, #1E90FF)" : past ? "var(--m-text-hex, #ffffff)" : "var(--m-text-muted-hex, #8aa8c4)";
        return (
          <div key={step} className="min-w-0">
            <div className="h-[3px] w-full rounded-full" style={{ background: color }} />
            <p className="mt-2 truncate text-[11px] font-semibold" style={{ color: labelColor }}>
              {JOB_STATUS_LABELS[step]}
            </p>
          </div>
        );
      })}
    </div>
  );
}
