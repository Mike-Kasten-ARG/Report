"use client";

import { useEffect, useRef, useState, type DragEvent, type Ref } from "react";
import {
  afterHoursCue,
  beforeHoursCue,
  BOARD_ROW_COMFORTABLE,
  BOARD_ROW_COMPACT,
  COMFORTABLE_PX_PER_HOUR,
  formatHourHeader,
  hourColumns,
  initialScrollLeft,
  offHoursCueLabel,
  offHoursCueRevealed,
  scrollLeftToHour,
  scrollLeftToShowEnd,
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
  const before = beforeHoursCue(board.jobs, board.date, board.timezone, board.dayStartHour);
  const after = afterHoursCue(board.jobs, board.date, board.timezone, board.dayEndHour);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [showBeforeCue, setShowBeforeCue] = useState(false);
  const [showAfterCue, setShowAfterCue] = useState(false);

  useEffect(
    function () {
      const el = scrollRef.current;
      if (!el) return;
      el.scrollLeft = initialScrollLeft(grid.gridStart, board.dayStartHour, pxPerHour);
      function syncCues() {
        const node = scrollRef.current;
        if (!node) return;
        const sl = node.scrollLeft;
        const cw = node.clientWidth;
        const early = beforeHoursCue(board.jobs, board.date, board.timezone, board.dayStartHour);
        const late = afterHoursCue(board.jobs, board.date, board.timezone, board.dayEndHour);
        const leftTarget = early ? scrollLeftToHour(early.targetStartHour, grid.gridStart, pxPerHour) : 0;
        const rightTarget = late
          ? scrollLeftToShowEnd(late.targetEndHour, grid.gridStart, pxPerHour, cw, TECH_COL_PX)
          : 0;
        setShowBeforeCue(!!early && offHoursCueRevealed("before", sl, leftTarget));
        setShowAfterCue(!!late && offHoursCueRevealed("after", sl, rightTarget));
      }
      syncCues();
      el.addEventListener("scroll", syncCues);
      window.addEventListener("resize", syncCues);
      return function () {
        el.removeEventListener("scroll", syncCues);
        window.removeEventListener("resize", syncCues);
      };
    },
    [
      board.date,
      board.jobs,
      board.timezone,
      grid.gridStart,
      board.dayStartHour,
      board.dayEndHour,
      pxPerHour,
    ]
  );

  const beforeLabel = before ? offHoursCueLabel("before", before.count, before.bandHour) : "";
  const afterLabel = after ? offHoursCueLabel("after", after.count, after.bandHour) : "";
  const beforeShort = before ? offHoursCueLabel("before", before.count, before.bandHour, true) : "";
  const afterShort = after ? offHoursCueLabel("after", after.count, after.bandHour, true) : "";

  return (
    <div className="svc-board-frame relative min-w-0 max-w-full">
      <div
        ref={scrollRef}
        className="svc-board-scroll min-w-0 max-w-full rounded-xl border border-m-border bg-m-card"
        data-svc-board-scroll="true"
      >
        <div style={{ minWidth: TECH_COL_PX + gridHours * pxPerHour }}>
          <div className="flex min-h-10 border-b border-m-border text-[11px] font-semibold uppercase tracking-wide text-m-text-muted">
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
                    {formatHourHeader(h)}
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
      {showBeforeCue && before ? (
        <button
          type="button"
          className="svc-offhours-cue svc-offhours-cue-before"
          data-svc-offhours-cue="before"
          aria-label={beforeLabel}
          onClick={function () {
            const el = scrollRef.current;
            if (!el) return;
            el.scrollTo({
              left: scrollLeftToHour(before.targetStartHour, grid.gridStart, pxPerHour),
              behavior: "smooth",
            });
          }}
        >
          <span className="svc-offhours-cue-wide">{beforeLabel}</span>
          <span className="svc-offhours-cue-narrow">{beforeShort}</span>
        </button>
      ) : null}
      {showAfterCue && after ? (
        <button
          type="button"
          className="svc-offhours-cue svc-offhours-cue-after"
          data-svc-offhours-cue="after"
          aria-label={afterLabel}
          onClick={function () {
            const el = scrollRef.current;
            if (!el) return;
            el.scrollTo({
              left: scrollLeftToShowEnd(after.targetEndHour, grid.gridStart, pxPerHour, el.clientWidth, TECH_COL_PX),
              behavior: "smooth",
            });
          }}
        >
          <span className="svc-offhours-cue-wide">{afterLabel}</span>
          <span className="svc-offhours-cue-narrow">{afterShort}</span>
        </button>
      ) : null}
    </div>
  );
}
