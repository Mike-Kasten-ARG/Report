import { ESTIMATE_STATUS_LABELS, JOB_STATUS_LABELS, type EstimateStatus, type JobStatus } from "../../lib/service/types";

const JOB_TONE: Record<JobStatus, string> = {
  unassigned: "bg-m-card text-m-text-muted border-m-border",
  scheduled: "bg-sky-500/15 text-sky-200 border-sky-500/30",
  dispatched: "bg-indigo-500/15 text-indigo-200 border-indigo-500/30",
  working: "bg-amber-500/15 text-amber-200 border-amber-500/30",
  done: "bg-emerald-500/15 text-emerald-200 border-emerald-500/30",
  invoiced: "bg-emerald-500/20 text-emerald-100 border-emerald-500/40",
  canceled: "bg-rose-500/15 text-rose-200 border-rose-500/30",
};

const EST_TONE: Record<EstimateStatus, string> = {
  draft: "bg-m-card text-m-text-muted border-m-border",
  presented: "bg-sky-500/15 text-sky-200 border-sky-500/30",
  sold: "bg-emerald-500/15 text-emerald-200 border-emerald-500/30",
  declined: "bg-rose-500/15 text-rose-200 border-rose-500/30",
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
