"use client";

import type { DragEvent, Ref } from "react";
import {
  BOARD_ROW_COMFORTABLE,
  BOARD_ROW_COMPACT,
  COMFORTABLE_PX_PER_HOUR,
  formatHour,
  hourColumns,
  TECH_COL_PX,
  workingHoursBand,
  type BoardGridRange,
} from "../../../lib/service/dispatch";
import type { BoardDto, BoardJobDto } from "../../../lib/service/jobsModel";
import NowLine from "./NowLine";
import TechRow from "./TechRow";

export default function BoardGrid({
  board,
  grid,
  pxPerHour,
  overlapIds,
  canDrag,
  onOpen,
  onDragStart,
  onDrop,
  laneRef,
}: {
  board: BoardDto;
  grid: BoardGridRange;
  pxPerHour: number;
  overlapIds: Record<string, boolean>;
  canDrag: boolean;
  onOpen: (id: string) => void;
  onDragStart: (event: DragEvent<HTMLButtonElement>, job: BoardJobDto) => void;
  onDrop: (event: DragEvent<HTMLDivElement>, technicianId: string) => void;
  laneRef: Ref<HTMLDivElement>;
}) {
  const hours = hourColumns(grid.gridStart, grid.gridEnd);
  const gridHours = grid.gridEnd - grid.gridStart;
  const loadCap = board.dayEndHour - board.dayStartHour;
  const nowLeft =
    board.nowHour != null ? TECH_COL_PX + (board.nowHour - grid.gridStart) * pxPerHour : null;
  const roomy = pxPerHour >= COMFORTABLE_PX_PER_HOUR;
  const rowH = roomy ? BOARD_ROW_COMFORTABLE : BOARD_ROW_COMPACT;
  const bodyH = Math.max(board.technicians.length, 1) * rowH;
  const band = workingHoursBand(board.dayStartHour, board.dayEndHour, grid.gridStart, pxPerHour);
  return (
    <div className="svc-board-scroll min-w-0 max-w-full rounded-xl border border-m-border bg-m-card">
      <div style={{ minWidth: TECH_COL_PX + gridHours * pxPerHour }}>
        <div className="flex border-b border-m-border text-[11px] font-semibold uppercase tracking-wide text-m-text-muted">
          <div className="svc-tech-sticky px-3 py-2" style={{ width: TECH_COL_PX }}>
            Technician
          </div>
          <div className="relative flex" ref={laneRef} style={{ width: gridHours * pxPerHour }}>
            <div
              className="svc-hours-band pointer-events-none absolute top-0 bottom-0"
              style={{ left: band.left, width: band.width }}
            />
            {hours.map(function (h) {
              const off = h < board.dayStartHour || h >= board.dayEndHour;
              return (
                <div
                  key={h}
                  className={"relative shrink-0 py-2 text-center" + (off ? " svc-offhours" : "")}
                  style={{ width: pxPerHour }}
                >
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
                dateYmd={board.date}
                timezone={board.timezone}
                gridStart={grid.gridStart}
                dayStart={board.dayStartHour}
                dayEnd={board.dayEndHour}
                gridHours={gridHours}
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
