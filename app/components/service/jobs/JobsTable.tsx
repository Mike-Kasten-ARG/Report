"use client";

import Link from "next/link";
import { formatJobListTime } from "../../../lib/service/dispatch";
import { formatJobNumber, type JobListRow } from "../../../lib/service/jobsModel";
import { serviceJobHref } from "../../../lib/service/routes";
import StatusChip from "./StatusChip";

export default function JobsTable({ jobs, timezone }: { jobs: JobListRow[]; timezone: string }) {
  return (
    <div className="mt-4 overflow-x-auto rounded-xl border border-m-border bg-m-card">
      <table className="w-full min-w-[36rem] text-left text-sm">
        <thead>
          <tr className="border-b border-m-border text-[11px] font-semibold uppercase tracking-wide text-m-text-muted">
            <th className="px-4 py-3">Job</th>
            <th className="px-4 py-3">Customer</th>
            <th className="hidden px-4 py-3 sm:table-cell">Type</th>
            <th className="hidden px-4 py-3 sm:table-cell">Tech</th>
            <th className="hidden px-4 py-3 sm:table-cell">Time</th>
            <th className="px-4 py-3">Status</th>
          </tr>
        </thead>
        <tbody>
          {jobs.map(function (job) {
            return (
              <tr key={job.id} className="border-b border-m-border last:border-0 odd:bg-m-dark/40 hover:bg-m-dark/40">
                <td className="px-4 py-2.5 font-semibold">
                  <Link href={serviceJobHref(job.id)} className="text-m-text hover:underline">
                    {formatJobNumber(job.number)}
                  </Link>
                </td>
                <td className="px-4 py-2.5">
                  <Link href={serviceJobHref(job.id)} className="block">
                    <span className="font-semibold text-m-text">{job.customerName}</span>
                    <span className="mt-0.5 block text-xs text-m-text-muted">{job.summary}</span>
                  </Link>
                </td>
                <td className="hidden px-4 py-2.5 text-m-text sm:table-cell">{job.jobType}</td>
                <td className="hidden px-4 py-2.5 text-m-text sm:table-cell">{job.technicianName || "—"}</td>
                <td className="hidden px-4 py-2.5 text-m-text sm:table-cell">
                  {formatJobListTime(job.scheduledStart, timezone)}
                </td>
                <td className="px-4 py-2.5">
                  <StatusChip status={job.status} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
