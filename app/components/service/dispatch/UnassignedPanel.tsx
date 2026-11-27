"use client";

import type { DragEvent } from "react";
import { startTimeOptions } from "../../../lib/service/dispatch";
import type { BoardDto, FormTechnicianDto } from "../../../lib/service/jobsModel";
import UnassignedCard from "./UnassignedCard";

export default function UnassignedPanel({
  board,
  canDrag,
  highlight,
  onOpen,
  onAssign,
  onDragStart,
  onUnassign,
}: {
  board: BoardDto;
  canDrag: boolean;
  highlight?: boolean;
  onOpen: (id: string) => void;
  onAssign: (jobId: string, technicianId: string, startHour: number) => void;
  onDragStart: (event: DragEvent<HTMLDivElement>, jobId: string, durationHours: number) => void;
  onUnassign: (event: DragEvent<HTMLElement>) => void;
}) {
  const times = startTimeOptions(board.dayStartHour, board.dayEndHour, 1);
  const techs: FormTechnicianDto[] = board.technicians.map(function (t) {
    return { id: t.id, name: t.name, initials: t.initials, trade: t.trade, colorHue: t.colorHue };
  });
  return (
    <aside
      className={
        "rounded-xl border bg-m-card p-4 " +
        (highlight ? "border-m-accent" : "border-m-border")
      }
      onDragOver={function (event) {
        event.preventDefault();
      }}
      onDrop={onUnassign}
    >
      <div className="flex items-center justify-between">
        <h2 className="text-[15px] font-semibold text-m-text">Unassigned</h2>
        <span
          className="svc-chip"
          style={{
            color: "var(--m-accent-hex, #1E90FF)",
            background: "color-mix(in srgb, var(--m-accent-hex, #1E90FF) 12%, transparent)",
          }}
        >
          {board.unassigned.length}
        </span>
      </div>
      <div className="mt-3 space-y-3">
        {board.unassigned.length === 0 ? (
          <p className="text-sm text-m-text-muted">All caught up. Drop a job here to unassign it.</p>
        ) : (
          board.unassigned.map(function (job) {
            return (
              <UnassignedCard
                key={job.id}
                job={job}
                technicians={techs}
                times={times}
                timezone={board.timezone}
                canDrag={canDrag}
                onOpen={onOpen}
                onAssign={onAssign}
                onDragStart={onDragStart}
              />
            );
          })
        )}
      </div>
    </aside>
  );
}
