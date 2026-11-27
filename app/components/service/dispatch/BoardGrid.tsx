"use client";

import type { DragEvent, Ref } from "react";
import { BOARD_ROW_COMFORTABLE, BOARD_ROW_COMPACT, COMFORTABLE_PX_PER_HOUR, formatHour, TECH_COL_PX } from "../../../lib/service/dispatch";
import type { BoardDto, BoardJobDto } from "../../../lib/service/jobsModel";
import NowLine from "./NowLine";
import TechRow from "./TechRow";

export default function BoardGrid({
  board,
  pxPerHour,
  overlapIds,
  canDrag,
  onOpen,
  onDragStart,
  onDrop,
  laneRef,
}: {
  board: BoardDto;
  pxPerHour: number;
  overlapIds: Record<string, boolean>;
  canDrag: boolean;
  onOpen: (id: string) => void;
  onDragStart: (event: DragEvent<HTMLButtonElement>, job: BoardJobDto) => void;
  onDrop: (event: DragEvent<HTMLDivElement>, technicianId: string) => void;
  laneRef: Ref<HTMLDivElement>;
}) {
  const dayHours = board.dayEndHour - board.dayStartHour;
  const hours: number[] = [];
  for (let h = board.dayStartHour; h < board.dayEndHour; h += 1) hours.push(h);
  const loadCap = dayHours;
  const nowLeft =
    board.nowHour != null ? TECH_COL_PX + (board.nowHour - board.dayStartHour) * pxPerHour : null;
  const roomy = pxPerHour >= COMFORTABLE_PX_PER_HOUR;
  const rowH = roomy ? BOARD_ROW_COMFORTABLE : BOARD_ROW_COMPACT;
  const bodyH = Math.max(board.technicians.length, 1) * rowH;
  return (
    <div className="svc-board-scroll rounded-xl border border-m-border bg-m-card">
      <div style={{ minWidth: TECH_COL_PX + dayHours * pxPerHour }}>
        <div className="flex border-b border-m-border text-[11px] font-semibold uppercase tracking-wide text-m-text-muted">
          <div className="svc-tech-sticky px-3 py-2" style={{ width: TECH_COL_PX }}>
            Technician
          </div>
          <div className="relative flex" ref={laneRef} style={{ width: dayHours * pxPerHour }}>
            {hours.map(function (h) {
              return (
                <div key={h} className="shrink-0 py-2 text-center" style={{ width: pxPerHour }}>
                  {formatHour(h).replace(":00 ", " ")}
                </div>
              );
            })}
          </div>
        </div>
        <div className="relative">
          {board.technicians.map(function (tech) {
            const jobs = board.jobs.filter(function (j) {
              return j.technicianId === tech.id;
            });
            return (
              <TechRow
                key={tech.id}
                tech={tech}
                jobs={jobs}
                hours={hours}
                pxPerHour={pxPerHour}
                dayStart={board.dayStartHour}
                dayHours={dayHours}
                overlapIds={overlapIds}
                loadCap={loadCap}
                canDrag={canDrag}
                rowHeight={rowH}
                roomy={roomy}
                onOpen={onOpen}
                onDragStart={onDragStart}
                onDrop={onDrop}
              />
            );
          })}
          {nowLeft != null ? <NowLine left={nowLeft} height={bodyH} /> : null}
        </div>
      </div>
    </div>
  );
}
