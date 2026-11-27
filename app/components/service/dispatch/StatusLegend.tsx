"use client";

import { colorWithFallback } from "../jobs/statusColors";

const ITEMS = [
  { label: "Scheduled", tone: "scheduled" as const },
  { label: "Dispatched", tone: "dispatched" as const },
  { label: "Working", tone: "working" as const },
  { label: "Done", tone: "done" as const },
  { label: "Invoiced", tone: "invoiced" as const },
];

export default function StatusLegend() {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-m-text-muted">
      {ITEMS.map(function (item) {
        const color = colorWithFallback(item.tone);
        return (
          <span key={item.label} className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: color }} />
            {item.label}
          </span>
        );
      })}
      <span>Drag a job onto a tech&apos;s row to schedule it. Snaps to 30 minutes.</span>
    </div>
  );
}
