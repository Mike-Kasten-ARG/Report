"use client";

import { addDays } from "../../../lib/service/dispatch";

export default function DispatchDateNav({
  date,
  onDate,
}: {
  date: string;
  onDate: (next: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-m-border text-m-text"
        aria-label="Previous day"
        onClick={function () {
          onDate(addDays(date, -1));
        }}
      >
        ‹
      </button>
      <button
        type="button"
        className="inline-flex min-h-11 items-center rounded-lg border border-m-border px-3 text-sm text-m-text"
        onClick={function () {
          onDate("");
        }}
      >
        Today
      </button>
      <input
        type="date"
        value={date}
        onChange={function (e) {
          if (e.target.value) onDate(e.target.value);
        }}
        className="min-h-11 rounded-lg border border-m-border bg-m-card px-2 text-sm text-m-text"
      />
      <button
        type="button"
        className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-m-border text-m-text"
        aria-label="Next day"
        onClick={function () {
          onDate(addDays(date, 1));
        }}
      >
        ›
      </button>
    </div>
  );
}
