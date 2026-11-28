"use client";

import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { UiError, UiLoading } from "../../UiStates";
import {
  boardGridRange,
  boardJobsForGrid,
  COMPACT_PX_PER_HOUR,
  COMFORTABLE_PX_PER_HOUR,
  dropToStartHour,
  formatHour,
  formatLongDate,
  parseDateParam,
  TECH_COL_PX,
} from "../../../lib/service/dispatch";
import { fetchBoard, JobsRequestError, postJobAssign } from "../../../lib/service/jobsClient";
import { formatJobNumber, formatOverlapToast, TECH_FORBIDDEN, type BoardDto, type BoardJobDto } from "../../../lib/service/jobsModel";
import { SERVICE_MY_DAY_HREF, serviceDispatchHref, serviceJobHref } from "../../../lib/service/routes";
import DensityToggle from "./DensityToggle";
import DispatchDateNav from "./DispatchDateNav";
import BoardGrid from "./BoardGrid";
import StatusLegend from "./StatusLegend";
import UnassignedPanel from "./UnassignedPanel";
import { Toast } from "../jobs/Toast";
import "../jobs/serviceJobs.css";

type DragPayload = { jobId: string; durationHours: number; grabOffset: number };

export default function DispatchBoardClient({ date }: { date?: string }) {
  const router = useRouter();
  const [board, setBoard] = useState<BoardDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [density, setDensity] = useState<"compact" | "comfortable">("comfortable");
  const [toast, setToast] = useState<string | null>(null);
  const [highlightUnassigned, setHighlightUnassigned] = useState(false);
  const laneRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragPayload | null>(null);
  const pxPerHour = density === "compact" ? COMPACT_PX_PER_HOUR : COMFORTABLE_PX_PER_HOUR;
  const canDrag = typeof window !== "undefined" ? window.matchMedia("(pointer: fine)").matches : true;

  const load = useCallback(
    function (ymd?: string) {
      setLoading(true);
      setError(null);
      setForbidden(false);
      fetchBoard(ymd || date || null)
        .then(function (data) {
          setBoard(data);
        })
        .catch(function (err: unknown) {
          if (err instanceof JobsRequestError && err.status === 403) {
            setForbidden(true);
            return;
          }
          setError({
            message: err instanceof Error ? err.message : "Couldn't load the board.",
            status: err instanceof JobsRequestError ? err.status : undefined,
          });
        })
        .finally(function () {
          setLoading(false);
        });
    },
    [date]
  );

  useEffect(
    function () {
      load(date);
    },
    [load, date]
  );

  function goDate(next: string) {
    const ymd = next || (board ? parseDateParam(null, board.timezone) : "");
    router.replace(serviceDispatchHref(ymd || null), { scroll: false });
  }

  function overlapMap(data: BoardDto): Record<string, boolean> {
    const map: Record<string, boolean> = {};
    for (let i = 0; i < data.overlaps.length; i++) {
      map[data.overlaps[i].jobId] = true;
      map[data.overlaps[i].withJobId] = true;
    }
    return map;
  }

  function setDrag(event: DragEvent<HTMLElement>, jobId: string, durationHours: number) {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    dragRef.current = { jobId: jobId, durationHours: durationHours, grabOffset: event.clientX - rect.left };
    event.dataTransfer.setData("text/plain", jobId);
    event.dataTransfer.effectAllowed = "move";
  }

  async function assign(jobId: string, technicianId: string | null, startHour?: number) {
    if (!board) return;
    try {
      const data = await postJobAssign(jobId, {
        technicianId: technicianId,
        date: board.date,
        startHour: startHour,
      });
      const tech = board.technicians.filter(function (t) {
        return t.id === technicianId;
      })[0];
      if (!technicianId) {
        setToast("Job " + formatJobNumber(data.job.job.number) + " moved to unassigned");
      } else {
        const first = tech ? tech.name.split(" ")[0] : "tech";
        setToast("Job " + formatJobNumber(data.job.job.number) + " → " + first + ", " + formatHour(startHour || 13));
      }
      if (data.overlaps && data.overlaps.length) {
        const first = tech ? tech.name.split(" ")[0] : "";
        setToast(formatOverlapToast(data.overlaps, first));
      }
      load(board.date);
    } catch (err: unknown) {
      setToast(err instanceof Error ? err.message : "Couldn't save.");
      load(board.date);
    }
  }

  function onDropRow(event: DragEvent<HTMLDivElement>, technicianId: string) {
    event.preventDefault();
    const payload = dragRef.current;
    const jobId = payload ? payload.jobId : event.dataTransfer.getData("text/plain");
    if (!jobId || !board) return;
    const duration = payload ? payload.durationHours : 2;
    const grab = payload ? payload.grabOffset : 0;
    const lane = laneRef.current;
    const laneLeft = lane ? lane.getBoundingClientRect().left : TECH_COL_PX;
    const grid = boardGridRange(
      boardJobsForGrid(board),
      board.date,
      board.timezone,
      board.dayStartHour,
      board.dayEndHour
    );
    const start = dropToStartHour(
      event.clientX,
      laneLeft,
      grab,
      pxPerHour,
      board.dayStartHour,
      duration,
      board.dayEndHour,
      grid.gridStart
    );
    assign(jobId, technicianId, start);
    dragRef.current = null;
  }

  function onUnassign(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setHighlightUnassigned(false);
    const payload = dragRef.current;
    const jobId = payload ? payload.jobId : event.dataTransfer.getData("text/plain");
    if (jobId) assign(jobId, null);
    dragRef.current = null;
  }

  if (forbidden) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-m-text">Dispatch board</h1>
        <p className="mt-3 text-sm text-m-text">{TECH_FORBIDDEN.dispatch}</p>
        <Link href={SERVICE_MY_DAY_HREF} className="mt-4 inline-flex min-h-11 items-center font-semibold text-m-text underline">
          Open My Day
        </Link>
      </div>
    );
  }

  const shownDate = board ? board.date : date || "";

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-m-text">Dispatch board</h1>
          <p className="mt-1 text-sm text-m-text-muted">
            {board ? formatLongDate(board.date, board.timezone) : shownDate}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DispatchDateNav date={shownDate} onDate={goDate} />
          <DensityToggle density={density} onDensity={setDensity} />
        </div>
      </div>
      <StatusLegend />
      {loading && !board ? (
        <div className="mt-6">
          <UiLoading label="Loading board" />
        </div>
      ) : error ? (
        <div className="mt-6">
          <UiError error={error.message} status={error.status} onRetry={function () { load(date); }} />
        </div>
      ) : board ? (
        <div className="mt-4 grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_18.75rem]">
          <BoardGrid
            board={board}
            grid={boardGridRange(
              boardJobsForGrid(board),
              board.date,
              board.timezone,
              board.dayStartHour,
              board.dayEndHour
            )}
            pxPerHour={pxPerHour}
            overlapIds={overlapMap(board)}
            canDrag={canDrag}
            onOpen={function (id) {
              router.push(serviceJobHref(id));
            }}
            onDragStart={function (event, job: BoardJobDto) {
              setDrag(event, job.id, job.durationHours);
            }}
            onDrop={onDropRow}
            laneRef={laneRef}
          />
          <div
            onDragEnter={function () {
              setHighlightUnassigned(true);
            }}
            onDragLeave={function () {
              setHighlightUnassigned(false);
            }}
          >
            <UnassignedPanel
              board={board}
              canDrag={canDrag}
              highlight={highlightUnassigned}
              onOpen={function (id) {
                router.push(serviceJobHref(id));
              }}
              onAssign={function (jobId, technicianId, startHour) {
                assign(jobId, technicianId, startHour);
              }}
              onDragStart={function (event, jobId, durationHours) {
                setDrag(event, jobId, durationHours);
              }}
              onUnassign={onUnassign}
            />
          </div>
        </div>
      ) : null}
      {toast ? (
        <Toast
          message={toast}
          onDone={function () {
            setToast(null);
          }}
        />
      ) : null}
    </div>
  );
}
