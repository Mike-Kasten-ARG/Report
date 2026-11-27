"use client";

import type { DragEvent } from "react";
import { formatHour, formatWantedTime } from "../../../lib/service/dispatch";
import { formatJobNumber, type FormTechnicianDto, type UnassignedJobDto } from "../../../lib/service/jobsModel";
import PriorityChip from "../jobs/PriorityChip";

export default function UnassignedCard({
  job,
  technicians,
  times,
  timezone,
  canDrag,
  onOpen,
  onAssign,
  onDragStart,
}: {
  job: UnassignedJobDto;
  technicians: FormTechnicianDto[];
  times: number[];
  timezone: string;
  canDrag: boolean;
  onOpen: (id: string) => void;
  onAssign: (jobId: string, technicianId: string, startHour: number) => void;
  onDragStart: (event: DragEvent<HTMLDivElement>, jobId: string, durationHours: number) => void;
}) {
  const firstTech = technicians[0] ? technicians[0].id : "";
  const defaultHour = times.indexOf(13) >= 0 ? 13 : times[0] || 13;
  return (
    <div
      className="rounded-xl border border-dashed border-m-border bg-m-dark/40 p-3"
      draggable={canDrag}
      onDragStart={function (event) {
        if (!canDrag) return;
        onDragStart(event, job.id, job.durationHours);
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <button type="button" className="text-left text-sm font-bold text-m-text" onClick={function () { onOpen(job.id); }}>
          {formatJobNumber(job.number)} {job.customerName}
        </button>
        <PriorityChip priority={job.priority} />
      </div>
      <p className="mt-1 text-xs text-m-text-muted">{job.summary}</p>
      <p className="mt-1 text-xs text-m-text-muted">
        {job.address}
        {job.city ? ", " + job.city : ""} · {job.durationHours} h
      </p>
      {job.scheduledStart ? (
        <p className="mt-1 text-xs" style={{ color: "var(--svc-warn, #e0a640)" }}>
          {formatWantedTime(job.scheduledStart, timezone)}
        </p>
      ) : null}
      <form
        className="mt-3 flex flex-wrap gap-2"
        onSubmit={function (event) {
          event.preventDefault();
          const form = event.currentTarget;
          const tech = (form.elements.namedItem("tech") as HTMLSelectElement).value;
          const hour = Number((form.elements.namedItem("start") as HTMLSelectElement).value);
          if (tech) onAssign(job.id, tech, hour);
        }}
      >
        <select name="tech" defaultValue={firstTech} className="min-h-11 flex-1 rounded-lg border border-m-border bg-m-card px-2 text-sm">
          {technicians.map(function (t) {
            return (
              <option key={t.id} value={t.id}>
                {t.name.split(" ")[0]}
              </option>
            );
          })}
        </select>
        <select name="start" defaultValue={String(defaultHour)} className="min-h-11 rounded-lg border border-m-border bg-m-card px-2 text-sm">
          {times.map(function (h) {
            return (
              <option key={h} value={h}>
                {formatHour(h)}
              </option>
            );
          })}
        </select>
        <button type="submit" className="inline-flex min-h-11 items-center rounded-lg bg-m-accent px-3 text-sm font-semibold text-m-on-accent">
          Assign
        </button>
      </form>
    </div>
  );
}
