"use client";

import type { DragEvent } from "react";
import type { BoardJobDto, BoardTechnicianDto } from "../../../lib/service/jobsModel";
import { TECH_COL_PX } from "../../../lib/service/dispatch";
import { techAvatarStyle } from "../jobs/statusColors";
import JobBlock from "./JobBlock";

function initialsOf(tech: BoardTechnicianDto): string {
  if (tech.initials) return tech.initials;
  const parts = tech.name.split(/\s+/);
  return ((parts[0] || "T")[0] + (parts[1] ? parts[1][0] : "")).toUpperCase();
}

export default function TechRow({
  tech,
  jobs,
  hours,
  pxPerHour,
  dayStart,
  dayHours,
  overlapIds,
  loadCap,
  canDrag,
  rowHeight,
  roomy,
  onOpen,
  onDragStart,
  onDrop,
}: {
  tech: BoardTechnicianDto;
  jobs: BoardJobDto[];
  hours: number[];
  pxPerHour: number;
  dayStart: number;
  dayHours: number;
  overlapIds: Record<string, boolean>;
  loadCap: number;
  canDrag: boolean;
  rowHeight: number;
  roomy?: boolean;
  onOpen: (id: string) => void;
  onDragStart: (event: DragEvent<HTMLButtonElement>, job: BoardJobDto) => void;
  onDrop: (event: DragEvent<HTMLDivElement>, technicianId: string) => void;
}) {
  const hue = tech.colorHue == null ? 200 : tech.colorHue;
  const avatar = techAvatarStyle(hue);
  const loadPct = loadCap > 0 ? Math.min(100, (tech.bookedHours / loadCap) * 100) : 0;
  return (
    <div
      className="relative flex border-t border-m-border"
      style={{ minHeight: rowHeight }}
      onDragOver={function (event) {
        event.preventDefault();
      }}
      onDrop={function (event) {
        onDrop(event, tech.id);
      }}
    >
      <div className="svc-tech-sticky flex shrink-0 items-center gap-2 px-3 py-2" style={{ width: TECH_COL_PX }}>
        <span
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold"
          style={{ background: avatar.background, color: avatar.color }}
        >
          {initialsOf(tech)}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-m-text">{tech.name}</p>
          <p className="truncate text-[11px] text-m-text-muted">
            {tech.trade || "Tech"} · {tech.bookedHours} of {loadCap} h
          </p>
          <div className="mt-1 h-[3px] w-[120px] overflow-hidden rounded-full" style={{ background: "var(--m-border-hex, #1e3348)" }}>
            <div className="h-full" style={{ width: loadPct + "%", background: "var(--m-accent-hex, #1E90FF)" }} />
          </div>
        </div>
      </div>
      <div className="relative" style={{ width: dayHours * pxPerHour, minHeight: rowHeight }}>
        {hours.map(function (h, i) {
          return (
            <div
              key={h}
              className="absolute top-0 bottom-0 border-l border-m-border/60"
              style={{ left: i * pxPerHour }}
            />
          );
        })}
        {jobs.map(function (job) {
          const start = Math.max(job.startHour, dayStart);
          const left = (start - dayStart) * pxPerHour + 2;
          const width = job.durationHours * pxPerHour - 4;
          return (
            <JobBlock
              key={job.id}
              job={job}
              left={left}
              width={width}
              overlapping={!!overlapIds[job.id]}
              draggable={canDrag}
              roomy={roomy}
              onOpen={onOpen}
              onDragStart={onDragStart}
            />
          );
        })}
      </div>
    </div>
  );
}
