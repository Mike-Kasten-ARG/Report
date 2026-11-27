"use client";

/**
 * SEAM STUB (owner: D / Coder 5). C's job page mounts <JobEstimatesTab jobId=… />.
 * D replaces the body in PR 4; keep the export name and the props shape.
 */
export type JobEstimatesTabProps = {
  jobId: string;
  /** Estimate to open (e.g. after Quote repair / replace). */
  estimateId?: string | null;
  onChanged?: () => void;
};

export default function JobEstimatesTab(props: JobEstimatesTabProps) {
  return (
    <div className="rounded-lg border border-dashed border-m-border p-4 text-sm text-m-text-muted" data-testid="service-job-estimates-stub" data-job-id={props.jobId}>
      Estimates for this job appear here.
    </div>
  );
}
