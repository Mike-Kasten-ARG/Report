"use client";

import { JOB_STATUS_LABELS, type JobCounts, type JobStatus } from "../../../lib/service/jobsModel";

const PILL_ORDER: Array<JobStatus | "all"> = [
  "all",
  "unassigned",
  "scheduled",
  "dispatched",
  "working",
  "done",
  "invoiced",
  "canceled",
];

export default function JobStatusPills({
  counts,
  selected,
  onSelect,
}: {
  counts: JobCounts;
  selected: JobStatus | "all";
  onSelect: (status: JobStatus | "all") => void;
}) {
  return (
    <div className="mt-4 flex flex-wrap gap-2">
      {PILL_ORDER.map(function (key) {
        if (key === "canceled" && !(counts.canceled > 0)) return null;
        const count = key === "all" ? counts.all : counts[key];
        const active = selected === key;
        const label = key === "all" ? "All" : JOB_STATUS_LABELS[key];
        return (
          <button
            key={key}
            type="button"
            onClick={function () {
              onSelect(key);
            }}
            className={
              "inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm " +
              (active
                ? "bg-m-text font-semibold text-m-dark"
                : "border border-m-border bg-m-card text-m-text hover:bg-m-card/80")
            }
          >
            <span>{label}</span>
            <span className={active ? "opacity-80" : "text-m-text-muted"}>{count}</span>
          </button>
        );
      })}
    </div>
  );
}
