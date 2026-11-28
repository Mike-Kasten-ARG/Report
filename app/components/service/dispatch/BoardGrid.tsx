"use client";

import { useEffect, useMemo, useRef, useState, type DragEvent, type Ref } from "react";
import {
  afterHoursCue,
  beforeHoursCue,
  boardInitialScrollLeft,
  boardScrollViewKey,
  BOARD_ROW_COMFORTABLE,
  BOARD_ROW_COMPACT,
  COMFORTABLE_PX_PER_HOUR,
  cueScrollBehavior,
  formatHourHeader,
  hourColumns,
  jobsOnDrawnTechs,
  offHoursCueAriaLabel,
  offHoursCuePlainText,
  offHoursCueRevealed,
  offHoursCueStripMounted,
  resolveCueFocusTarget,
  scrollLeftToHour,
  scrollLeftToShowEnd,
  shouldApplyInitialScroll,
  TECH_COL_PX,
  workingHoursBand,
  type BoardGridRange,
} from "../../../lib/service/dispatch";
import type { BoardDto, BoardJobDto } from "../../../lib/service/jobsModel";
import NowLine from "./NowLine";
import TechRow from "./TechRow";

function CueFace({
  side,
  count,
  bandHour,
  compact,
}: {
  side: "before" | "after";
  count: number;
  bandHour: number;
  compact: boolean;
}) {
  const text = offHoursCuePlainText(side, count, bandHour, compact);
  if (side === "before") {
    return (
      <>
        <span aria-hidden="true">← </span>
        {text}
      </>
    );
  }
  return (
    <>
      {text}
      <span aria-hidden="true"> →</span>
    </>
  );
}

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
  const drawnJobs = useMemo(
    function () {
      return jobsOnDrawnTechs(board.jobs, board.technicians);
    },
    [board.jobs, board.technicians]
  );
  const drawnSpillIns = useMemo(
    function () {
      return jobsOnDrawnTechs(board.spillIns || [], board.technicians);
    },
    [board.spillIns, board.technicians]
  );
  const before = useMemo(
    function () {
      return beforeHoursCue(drawnJobs, board.date, board.timezone, board.dayStartHour, drawnSpillIns);
    },
    [drawnJobs, drawnSpillIns, board.date, board.timezone, board.dayStartHour]
  );
  const after = useMemo(
    function () {
      return afterHoursCue(drawnJobs, board.date, board.timezone, board.dayEndHour, drawnSpillIns);
    },
    [drawnJobs, drawnSpillIns, board.date, board.timezone, board.dayEndHour]
  );
  const viewKey = boardScrollViewKey(board.date, grid.gridStart, pxPerHour);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const appliedViewKeyRef = useRef<string | null>(null);
  const [showBeforeCue, setShowBeforeCue] = useState(false);
  const [showAfterCue, setShowAfterCue] = useState(false);

  useEffect(
    function () {
      const el = scrollRef.current;
      if (!el) return;
      if (shouldApplyInitialScroll(appliedViewKeyRef.current, viewKey)) {
        el.scrollLeft = boardInitialScrollLeft(
          drawnJobs.concat(drawnSpillIns),
          board.date,
          board.timezone,
          grid.gridStart,
          board.dayStartHour,
          board.dayEndHour,
          pxPerHour
        );
        appliedViewKeyRef.current = viewKey;
      }
      let raf = 0;
      function syncCues() {
        const node = scrollRef.current;
        if (!node) return;
        const sl = node.scrollLeft;
        const cw = node.clientWidth;
        const leftTarget = before ? scrollLeftToHour(before.targetStartHour, grid.gridStart, pxPerHour) : 0;
        const rightTarget = after
          ? scrollLeftToShowEnd(after.targetEndHour, grid.gridStart, pxPerHour, cw, TECH_COL_PX)
          : 0;
        setShowBeforeCue(!!before && offHoursCueRevealed("before", sl, leftTarget));
        setShowAfterCue(!!after && offHoursCueRevealed("after", sl, rightTarget));
      }
      function onScrollOrResize() {
        if (raf) return;
        raf = requestAnimationFrame(function () {
          raf = 0;
          syncCues();
        });
      }
      syncCues();
      el.addEventListener("scroll", onScrollOrResize);
      const ro = new ResizeObserver(onScrollOrResize);
      ro.observe(el);
      return function () {
        el.removeEventListener("scroll", onScrollOrResize);
        ro.disconnect();
        if (raf) cancelAnimationFrame(raf);
      };
    },
    [
      viewKey,
      drawnJobs,
      drawnSpillIns,
      board.date,
      board.timezone,
      grid.gridStart,
      board.dayStartHour,
      board.dayEndHour,
      pxPerHour,
      before,
      after,
    ]
  );

  function scrollBehavior(): ScrollBehavior {
    const reduced =
      typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    return cueScrollBehavior(!!reduced);
  }

  function onBeforeCueClick() {
    const el = scrollRef.current;
    if (!el || !before) return;
    el.scrollTo({
      left: scrollLeftToHour(before.targetStartHour, grid.gridStart, pxPerHour),
      behavior: scrollBehavior(),
    });
    resolveCueFocusTarget(el, before.targetJobId).focus({ preventScroll: true });
  }

  function onAfterCueClick() {
    const el = scrollRef.current;
    if (!el || !after) return;
    el.scrollTo({
      left: scrollLeftToShowEnd(after.targetEndHour, grid.gridStart, pxPerHour, el.clientWidth, TECH_COL_PX),
      behavior: scrollBehavior(),
    });
    resolveCueFocusTarget(el, after.targetJobId).focus({ preventScroll: true });
  }

  return (
    <div className="svc-board-frame relative min-w-0 max-w-full">
      {offHoursCueStripMounted(!!(showBeforeCue && before), !!(showAfterCue && after)) ? (
        <div className="svc-offhours-cue-strip" data-svc-offhours-cue-strip="true">
          {showBeforeCue && before ? (
            <button
              type="button"
              className="svc-offhours-cue svc-offhours-cue-before"
              data-svc-offhours-cue="before"
              aria-label={offHoursCueAriaLabel("before", before.count, before.bandHour)}
              onClick={onBeforeCueClick}
            >
              <span className="svc-offhours-cue-wide">
                <CueFace side="before" count={before.count} bandHour={before.bandHour} compact={false} />
              </span>
              <span className="svc-offhours-cue-narrow">
                <CueFace side="before" count={before.count} bandHour={before.bandHour} compact={true} />
              </span>
            </button>
          ) : (
            <span className="svc-offhours-cue-slot" aria-hidden="true" />
          )}
          {showAfterCue && after ? (
            <button
              type="button"
              className="svc-offhours-cue svc-offhours-cue-after"
              data-svc-offhours-cue="after"
              aria-label={offHoursCueAriaLabel("after", after.count, after.bandHour)}
              onClick={onAfterCueClick}
            >
              <span className="svc-offhours-cue-wide">
                <CueFace side="after" count={after.count} bandHour={after.bandHour} compact={false} />
              </span>
              <span className="svc-offhours-cue-narrow">
                <CueFace side="after" count={after.count} bandHour={after.bandHour} compact={true} />
              </span>
            </button>
          ) : (
            <span className="svc-offhours-cue-slot" aria-hidden="true" />
          )}
        </div>
      ) : null}
      <div
        ref={scrollRef}
        tabIndex={-1}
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
              const spillIns = (board.spillIns || []).filter(function (j) {
                return j.technicianId === tech.id;
              });
              return (
                <TechRow
                  key={tech.id}
                  tech={tech}
                  jobs={jobs}
                  spillIns={spillIns}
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
    </div>
  );
}
