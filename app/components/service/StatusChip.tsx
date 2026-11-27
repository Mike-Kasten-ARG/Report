import { ESTIMATE_STATUS_LABELS, JOB_STATUS_LABELS, type EstimateStatus, type JobStatus } from "../../lib/service/types";

const JOB_TONE: Record<JobStatus, string> = {
  unassigned: "bg-m-card text-m-text-muted border-m-border",
  scheduled:
    "border-sky-800 bg-sky-50 text-sky-950 dark:border-sky-400/50 dark:bg-sky-500/20 dark:text-sky-100",
  dispatched:
    "border-indigo-800 bg-indigo-50 text-indigo-950 dark:border-indigo-400/50 dark:bg-indigo-500/20 dark:text-indigo-100",
  working:
    "border-amber-800 bg-amber-50 text-amber-950 dark:border-amber-400/50 dark:bg-amber-500/20 dark:text-amber-100",
  done:
    "border-emerald-800 bg-emerald-50 text-emerald-950 dark:border-emerald-400/50 dark:bg-emerald-500/20 dark:text-emerald-100",
  invoiced:
    "border-emerald-800 bg-emerald-50 text-emerald-950 dark:border-emerald-400/50 dark:bg-emerald-500/20 dark:text-emerald-100",
  canceled:
    "border-rose-800 bg-rose-50 text-rose-950 dark:border-rose-400/50 dark:bg-rose-500/20 dark:text-rose-100",
};

const EST_TONE: Record<EstimateStatus, string> = {
  draft: "bg-m-card text-m-text-muted border-m-border",
  presented:
    "border-sky-800 bg-sky-50 text-sky-950 dark:border-sky-400/50 dark:bg-sky-500/20 dark:text-sky-100",
  sold:
    "border-emerald-800 bg-emerald-50 text-emerald-950 dark:border-emerald-400/50 dark:bg-emerald-500/20 dark:text-emerald-100",
  declined:
    "border-rose-800 bg-rose-50 text-rose-950 dark:border-rose-400/50 dark:bg-rose-500/20 dark:text-rose-100",
};

export function JobStatusChip({ status }: { status: JobStatus }) {
  return (
    <span className={"inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium " + JOB_TONE[status]}>
      {JOB_STATUS_LABELS[status]}
    </span>
  );
}

export function EstimateStatusChip({ status }: { status: EstimateStatus }) {
  return (
    <span className={"inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium " + EST_TONE[status]}>
      {ESTIMATE_STATUS_LABELS[status]}
    </span>
  );
}

export function TechChip({
  name,
  initials,
  hue,
}: {
  name: string | null;
  initials: string | null;
  hue: number | null;
}) {
  if (!name) return <span className="text-sm text-m-text-muted">Unassigned</span>;
  const background = hue == null ? undefined : "hsl(" + hue + " 55% 42%)";
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-m-text">
      <span
        className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-semibold text-white"
        style={background ? { background: background } : undefined}
      >
        {initials || name.slice(0, 2).toUpperCase()}
      </span>
      {name}
    </span>
  );
}
