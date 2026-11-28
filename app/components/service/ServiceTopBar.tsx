"use client";

import Link from "next/link";
import { SERVICE_JOBS_HREF } from "../../lib/service/routes";

/** C opens the New job modal on /service/jobs when ?new=1 is present. */
export const SERVICE_NEW_JOB_HREF = SERVICE_JOBS_HREF + "?new=1";

export function ServiceNewJobButton({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      href={SERVICE_NEW_JOB_HREF}
      data-testid="service-new-job"
      className={
        (compact
          ? "inline-flex h-11 shrink-0 items-center rounded-lg bg-m-btn-primary px-3 text-sm font-semibold text-m-btn-primary-fg hover:opacity-90"
          : "inline-flex h-10 items-center gap-1 rounded-lg bg-m-btn-primary px-4 text-sm font-semibold text-m-btn-primary-fg hover:opacity-90") +
        " no-print"
      }
    >
      <span aria-hidden="true">+</span>
      <span>New job</span>
    </Link>
  );
}

/**
 * Top bar above every ready /service page. Layout omits this on Pick-one-company
 * and Setup-needed so +New job cannot loop those states. Visible at every breakpoint.
 */
export default function ServiceTopBar({ tenantName }: { tenantName?: string }) {
  return (
    <div className="mb-5 flex items-center gap-3" data-testid="service-top-bar">
      <p className="min-w-0 flex-1 truncate text-sm text-m-text-muted">
        {tenantName ? <span className="font-medium text-m-text">{tenantName}</span> : null}
      </p>
      <ServiceNewJobButton />
    </div>
  );
}
