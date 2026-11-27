"use client";

/**
 * SEAM STUB (owner: D / Coder 5). C's job page mounts <JobInvoiceTab jobId=… />.
 * D replaces the body in PR 4; keep the export name and the props shape.
 */
export type JobInvoiceTabProps = {
  jobId: string;
  onChanged?: () => void;
};

export default function JobInvoiceTab(props: JobInvoiceTabProps) {
  return (
    <div className="rounded-lg border border-dashed border-m-border p-4 text-sm text-m-text-muted" data-testid="service-job-invoice-stub" data-job-id={props.jobId}>
      The invoice for this job appears here.
    </div>
  );
}
