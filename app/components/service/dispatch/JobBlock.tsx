"use client";

import type { DragEvent } from "react";
import { formatHour } from "../../../lib/service/dispatch";
import { formatJobNumber, type BoardJobDto } from "../../../lib/service/jobsModel";
import { jobBlockStyle, overlapChipStyle } from "../jobs/statusColors";

export default function JobBlock({
  job,
  left,
  width,
  overlapping,
  draggable,
  roomy,
  onOpen,
  onDragStart,
}: {
  job: BoardJobDto;
  left: number;
  width: number;
  overlapping?: boolean;
  draggable?: boolean;
  roomy?: boolean;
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
      className={"absolute flex flex-col overflow-hidden rounded-md px-1.5 py-1 text-left " + (overlapping ? "svc-overlap" : "")}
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
      <span className="flex min-w-0 items-center gap-1">
        <span className="min-w-0 flex-1 truncate text-xs font-bold leading-tight">
          {formatJobNumber(job.number)} {job.customerLastName}
        </span>
        {overlapping ? (
          <span className="svc-chip shrink-0" style={overlapChipStyle()}>
            Overlap
          </span>
        ) : null}
      </span>
      <span className="block min-w-0 truncate text-[11px] leading-tight opacity-80">
        {formatHour(job.startHour)} · {job.jobType}
      </span>
      {wide && roomy ? (
        <span className="mt-0.5 block min-w-0 truncate text-[11px] leading-tight opacity-70">{job.summary}</span>
      ) : null}
    </button>
  );
}
