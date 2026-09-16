"use client";

import { compactMoney } from "./OpenOrderControls";
import CollectionsFollowUpDateField from "./CollectionsFollowUpDateField";
import Customer360Link from "./Customer360Link";
import { UiEmpty } from "./UiStates";
import {
  WEEKDAY_LABELS,
  addIsoDays,
  followUpCountsByDay,
  formatFollowUpDay,
  isoFromParts,
  monthGrid,
  monthLabel,
  parseIsoDate,
  tasksOnFollowUpDay,
  weekDays,
} from "../lib/collections/followUp";
import { priorityLabel, type CollectionTask } from "../lib/collections/tasks";

type CalendarView = "month" | "week";

export default function CollectionsTaskCalendar({
  tasks,
  selectedDay,
  calendarView,
  savingId,
  onSelectDay,
  onCalendarView,
  onSaveFollowUp,
  onOpenNotes,
}: {
  tasks: CollectionTask[];
  selectedDay: string;
  calendarView: CalendarView;
  savingId: string | null;
  onSelectDay: (day: string) => void;
  onCalendarView: (view: CalendarView) => void;
  onSaveFollowUp: (taskId: string, followUpAt: string | null) => void;
  onOpenNotes?: (task: CollectionTask) => void;
}) {
  const counts = followUpCountsByDay(tasks);
  const dayTasks = tasksOnFollowUpDay(tasks, selectedDay);
  const parts = parseIsoDate(selectedDay);
  const year = parts ? parts.year : new Date().getFullYear();
  const month = parts ? parts.month : new Date().getMonth() + 1;
  const cells = monthGrid(year, month);
  const week = weekDays(selectedDay);

  function shift(unit: CalendarView, delta: number) {
    if (unit === "week") {
      onSelectDay(addIsoDays(selectedDay, delta * 7));
      return;
    }
    const nextMonth = month + delta;
    const y = nextMonth < 1 ? year - 1 : nextMonth > 12 ? year + 1 : year;
    const m = nextMonth < 1 ? 12 : nextMonth > 12 ? 1 : nextMonth;
    const maxDay = new Date(y, m, 0).getDate();
    const day = Math.min(parts ? parts.day : 1, maxDay);
    onSelectDay(isoFromParts(y, m, day) || selectedDay);
  }

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(20rem,1fr)]">
      <div className="ui-card overflow-hidden p-4">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-m-border p-0.5">
            <button
              type="button"
              className={`min-h-11 rounded-md px-3 text-sm ${
                calendarView === "month" ? "bg-m-dark text-white" : "text-m-text-muted hover:text-white"
              }`}
              aria-pressed={calendarView === "month"}
              onClick={function () {
                onCalendarView("month");
              }}
            >
              Month
            </button>
            <button
              type="button"
              className={`min-h-11 rounded-md px-3 text-sm ${
                calendarView === "week" ? "bg-m-dark text-white" : "text-m-text-muted hover:text-white"
              }`}
              aria-pressed={calendarView === "week"}
              onClick={function () {
                onCalendarView("week");
              }}
            >
              Week
            </button>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <button
              type="button"
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-m-border text-white hover:bg-m-dark"
              aria-label={calendarView === "week" ? "Previous week" : "Previous month"}
              onClick={function () {
                shift(calendarView, -1);
              }}
            >
              ←
            </button>
            <p className="min-w-[10rem] text-center text-sm font-medium text-white">
              {calendarView === "week"
                ? formatFollowUpDay(week[0]) + " – " + formatFollowUpDay(week[6])
                : monthLabel(year, month)}
            </p>
            <button
              type="button"
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-m-border text-white hover:bg-m-dark"
              aria-label={calendarView === "week" ? "Next week" : "Next month"}
              onClick={function () {
                shift(calendarView, 1);
              }}
            >
              →
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1">
          {WEEKDAY_LABELS.map(function (label) {
            return (
              <div key={label} className="px-1 py-1 text-center text-[10px] uppercase tracking-wide text-m-text-muted">
                {label}
              </div>
            );
          })}
          {(calendarView === "week" ? week.map(function (iso) {
            return { followUpAt: iso, inMonth: true };
          }) : cells).map(function (cell) {
            const count = counts[cell.followUpAt] || 0;
            const isSelected = cell.followUpAt === selectedDay;
            const dayParts = parseIsoDate(cell.followUpAt);
            return (
              <button
                key={cell.followUpAt}
                type="button"
                aria-pressed={isSelected}
                aria-label={
                  formatFollowUpDay(cell.followUpAt) +
                  (count ? ", " + count + (count === 1 ? " follow-up" : " follow-ups") : ", no follow-ups")
                }
                onClick={function () {
                  onSelectDay(cell.followUpAt);
                }}
                className={`flex min-h-[4.25rem] flex-col items-start rounded-lg border px-2 py-1.5 text-left transition-colors ${
                  isSelected
                    ? "border-m-accent bg-m-accent/15 text-white"
                    : cell.inMonth
                      ? "border-m-border bg-m-dark/40 text-white hover:border-m-accent/50"
                      : "border-transparent bg-transparent text-m-text-muted"
                }`}
              >
                <span className="text-sm font-medium">{dayParts ? dayParts.day : ""}</span>
                {count ? (
                  <span className="mt-auto text-[11px] text-m-accent">
                    {count} {count === 1 ? "task" : "tasks"}
                  </span>
                ) : (
                  <span className="mt-auto text-[11px] text-m-text-muted/70">—</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="ui-card overflow-hidden p-4">
        <h2 className="text-sm font-semibold text-white">Follow-ups on {formatFollowUpDay(selectedDay)}</h2>
        <p className="mt-1 text-xs text-m-text-muted">
          Click a day to see tasks due that date. Change the follow-up date to move a task.
        </p>
        {!dayTasks.length ? (
          <div className="mt-4">
            <UiEmpty>No follow-ups on this day. Set a date from the list to schedule one.</UiEmpty>
          </div>
        ) : (
          <ul className="mt-4 space-y-3">
            {dayTasks.map(function (task) {
              return (
                <li key={task.id} className="rounded-lg border border-m-border bg-m-dark/40 p-3">
                  <Customer360Link customerKey={task.customerKey} id={task.id}>
                    {task.customerName}
                  </Customer360Link>
                  <p className="text-xs text-m-text-muted">
                    {task.customerKey}
                    {task.branch ? " · " + task.branch : ""}
                    {" · "}
                    {compactMoney(task.overdueBalance)} overdue
                    {" · "}
                    {priorityLabel(task.priority)}
                  </p>
                  <div className="mt-3 flex flex-wrap items-end gap-2">
                    <CollectionsFollowUpDateField
                      taskId={task.id}
                      followUpAt={task.followUpAt}
                      disabled={savingId === task.id}
                      onSave={onSaveFollowUp}
                    />
                    {onOpenNotes ? (
                      <button
                        type="button"
                        className="ui-btn px-3 text-xs"
                        onClick={function () {
                          onOpenNotes(task);
                        }}
                      >
                        Notes
                      </button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
