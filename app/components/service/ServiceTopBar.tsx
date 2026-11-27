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
        compact
          ? "inline-flex h-11 shrink-0 items-center rounded-lg bg-m-accent px-3 text-sm font-semibold text-m-on-accent hover:opacity-90"
          : "inline-flex h-10 items-center gap-1 rounded-lg bg-m-accent px-4 text-sm font-semibold text-m-on-accent hover:opacity-90"
      }
    >
      <span aria-hidden="true">+</span>
      <span>New job</span>
    </Link>
  );
}

/**
 * Top bar above every /service page (desktop). Global search lands with B/C (ServiceSearch);
 * the mobile header carries its own compact New job button.
 */
export default function ServiceTopBar({ tenantName }: { tenantName?: string }) {
  return (
    <div className="mb-5 hidden items-center gap-3 lg:flex" data-testid="service-top-bar">
      <p className="min-w-0 flex-1 truncate text-sm text-m-text-muted">
        {tenantName ? <span className="font-medium text-m-text">{tenantName}</span> : null}
      </p>
      <ServiceNewJobButton />
    </div>
  );
}
