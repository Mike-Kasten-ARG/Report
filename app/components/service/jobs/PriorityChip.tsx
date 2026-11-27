"use client";

import type { JobPriority } from "../../../lib/service/jobsModel";
import { colorWithFallback, priorityTone } from "./statusColors";

export default function PriorityChip({ priority }: { priority: JobPriority }) {
  const tone = priorityTone(priority);
  if (!tone) {
    return (
      <span className="svc-chip" style={{ color: "var(--m-text-muted-hex, #8aa8c4)", background: "transparent" }}>
        {priority}
      </span>
    );
  }
  const color = colorWithFallback(tone);
  return (
    <span
      className="svc-chip"
      style={{ color: color, background: "color-mix(in srgb, " + color + " 10%, transparent)" }}
    >
      {priority}
    </span>
  );
}
