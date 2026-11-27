"use client";

import type { DragEvent } from "react";
import { formatHour } from "../../../lib/service/dispatch";
import { formatJobNumber, type BoardJobDto } from "../../../lib/service/jobsModel";
import { jobBlockStyle } from "../jobs/statusColors";

export default function JobBlock({
  job,
  left,
  width,
  overlapping,
  draggable,
  onOpen,
  onDragStart,
}: {
  job: BoardJobDto;
  left: number;
  width: number;
  overlapping?: boolean;
  draggable?: boolean;
  onOpen: (id: string) => void;
  onDragStart: (event: DragEvent<HTMLButtonElement>, job: BoardJobDto) => void;
}) {
  const style = jobBlockStyle(job.status);
  const wide = width > 150;
  return (
    <button
      type="button"
      draggable={!!draggable}
      onDragStart={function (event) {
        if (!draggable) return;
        onDragStart(event, job);
      }}
      onClick={function () {
        onOpen(job.id);
      }}
      className={"absolute overflow-hidden rounded-md px-1.5 py-1 text-left " + (overlapping ? "svc-overlap" : "")}
      style={{
        left: left,
        width: Math.max(width, 8),
        top: 7,
        bottom: 7,
        borderLeft: style.borderLeft,
        background: style.background,
        color: style.color,
        cursor: draggable ? "grab" : "pointer",
      }}
      title={overlapping ? "Overlap" : job.summary}
    >
      {overlapping ? (
        <span
          className="svc-chip absolute right-1 top-1"
          style={{ color: "var(--svc-bad, #f06b5f)", background: "color-mix(in srgb, var(--svc-bad, #f06b5f) 12%, transparent)" }}
        >
          Overlap
        </span>
      ) : null}
      <span className="block truncate text-xs font-bold">
        {formatJobNumber(job.number)} {job.customerLastName}
      </span>
      <span className="block truncate text-[11px] opacity-80">
        {formatHour(job.startHour)} · {job.jobType}
      </span>
      {wide ? <span className="mt-0.5 block truncate text-[11px] opacity-70">{job.summary}</span> : null}
    </button>
  );
}
