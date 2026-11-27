"use client";

import { JOB_STATUS_LABELS, type JobStatus } from "../../../lib/service/jobsModel";
import { statusChipStyle } from "./statusColors";

export default function StatusChip({ status }: { status: JobStatus }) {
  const style = statusChipStyle(status);
  return (
    <span className="svc-chip" style={{ color: style.color, background: style.background }}>
      {JOB_STATUS_LABELS[status]}
    </span>
  );
}
