"use client";

import type { DragEvent } from "react";
import { formatHour, formatShortMonthDay } from "../../../lib/service/dispatch";
import { formatJobNumber, type BoardJobDto } from "../../../lib/service/jobsModel";
import { jobBlockStyle, overlapChipStyle } from "../jobs/statusColors";

export default function JobBlock({
  job,
  left,
  width,
  displayStartHour,
  displayEndHour,
  continuesBefore,
  continuesAfter,
  overlapping,
  draggable,
  roomy,
  spillIn,
  continuesFromYmd,
  timezone,
  ariaLabel,
  onOpen,
  onDragStart,
}: {
  job: BoardJobDto;
  left: number;
  width: number;
  displayStartHour: number;
  displayEndHour?: number;
  continuesBefore?: boolean;
  continuesAfter?: boolean;
  overlapping?: boolean;
  draggable?: boolean;
  roomy?: boolean;
  spillIn?: boolean;
  continuesFromYmd?: string;
  timezone?: string;
  ariaLabel?: string;
  onOpen: (id: string) => void;
  onDragStart: (event: DragEvent<HTMLButtonElement>, job: BoardJobDto) => void;
}) {
  const style = jobBlockStyle(job.status);
  const wide = width > 150;
  const fromPrev = !!continuesBefore || !!spillIn;
  const pastMidnight = !!continuesAfter && !spillIn;
  const canDrag = !!draggable && !spillIn;
  let title = job.summary;
  if (overlapping) title = "Overlap. " + title;
  if (spillIn && continuesFromYmd && timezone) {
    title = "Continued from " + formatShortMonthDay(continuesFromYmd, timezone) + ". " + title;
  } else if (fromPrev) {
    title = "Continues from previous day. " + title;
  }
  if (pastMidnight) title = "Continues past midnight. " + title;
  const className =
    "svc-job-block absolute flex flex-col overflow-hidden rounded-md px-1.5 py-1 text-left" +
    (overlapping ? " svc-overlap" : "") +
    (fromPrev ? " svc-job-continues-before" : "") +
    (pastMidnight ? " svc-job-continues-after" : "") +
    (spillIn ? " svc-job-spillin" : "");
  return (
    <button
      type="button"
      data-job-id={job.id}
      data-svc-spillin={spillIn ? "true" : undefined}
      draggable={canDrag}
      aria-label={ariaLabel}
      onDragStart={function (event) {
        if (!canDrag) {
          event.preventDefault();
          return;
        }
        onDragStart(event, job);
      }}
      onClick={function () {
        onOpen(job.id);
      }}
      className={className}
      style={{
        left: left,
        width: Math.max(width, 8),
        top: 7,
        bottom: 7,
        borderLeft: style.borderLeft,
        background: style.background,
        color: style.color,
        cursor: canDrag ? "grab" : "pointer",
      }}
      title={title}
    >
      <span className="flex min-w-0 items-center gap-1">
        <span className="min-w-0 flex-1 truncate text-xs font-bold leading-tight">
          {formatJobNumber(job.number)} {job.customerLastName}
        </span>
        {overlapping && !spillIn ? (
          <span className="svc-chip shrink-0" style={overlapChipStyle()}>
            Overlap
          </span>
        ) : null}
      </span>
      <span className="block min-w-0 truncate text-[11px] leading-tight opacity-80">
        {spillIn && continuesFromYmd && timezone ? (
          <>
            ← {formatShortMonthDay(continuesFromYmd, timezone)}
            {displayEndHour != null ? ", until " + formatHour(displayEndHour) : ""}
          </>
        ) : (
          <>
            {fromPrev ? "← " : ""}
            {formatHour(displayStartHour)} · {job.jobType}
            {pastMidnight ? " →" : ""}
          </>
        )}
      </span>
      {wide && roomy ? (
        <span className="mt-0.5 block min-w-0 truncate text-[11px] leading-tight opacity-70">{job.summary}</span>
      ) : null}
    </button>
  );
}
