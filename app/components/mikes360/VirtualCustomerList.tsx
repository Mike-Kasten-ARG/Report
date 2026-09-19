"use client";

import { useMemo, useRef, useState } from "react";
import {
  CUSTOMER_360_ROW_HEIGHT,
  customer360RowLabel,
  virtualListWindow,
  type CustomerPickerRow,
} from "../../lib/mikes360/customerSearch";

export default function VirtualCustomerList({
  rows,
  value,
  favorites,
  onPick,
  onToggleFavorite,
  emptyLabel,
  height = 220,
}: {
  rows: CustomerPickerRow[];
  value: string;
  favorites: Record<string, boolean>;
  onPick: (row: CustomerPickerRow) => void;
  onToggleFavorite: (row: CustomerPickerRow) => void;
  emptyLabel: string;
  height?: number;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const win = useMemo(
    function () {
      return virtualListWindow({
        count: rows.length,
        rowHeight: CUSTOMER_360_ROW_HEIGHT,
        scrollTop: scrollTop,
        viewportHeight: height,
        overscan: 4,
      });
    },
    [rows.length, scrollTop, height]
  );
  const visible = rows.slice(win.start, win.end);

  if (!rows.length) {
    return <p className="px-3 py-2 text-xs text-m-text-muted">{emptyLabel}</p>;
  }

  return (
    <div
      ref={scrollerRef}
      data-testid="customer-360-virtual-list"
      className="overflow-auto rounded-xl border border-m-border bg-m-card"
      style={{ height: height }}
      onScroll={function (event) {
        setScrollTop(event.currentTarget.scrollTop);
      }}
    >
      <div style={{ height: win.height, position: "relative" }}>
        <ul className="absolute left-0 right-0" style={{ top: win.offsetY }}>
          {visible.map(function (row) {
            const isSel = row.cust === value;
            const fav = !!favorites[row.cust];
            return (
              <li key={row.cust} style={{ height: CUSTOMER_360_ROW_HEIGHT }}>
                <div
                  className={
                    "flex h-full min-h-11 items-center gap-1 px-2 " +
                    (isSel ? "bg-m-dark text-white" : "text-m-text hover:bg-m-dark")
                  }
                >
                  <button
                    type="button"
                    onClick={function () {
                      onPick(row);
                    }}
                    className="min-w-0 flex-1 truncate px-1 text-left text-sm"
                  >
                    <span className={isSel ? "font-medium text-m-accent" : ""}>
                      {customer360RowLabel(row.cust, row.name)}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={fav ? "Remove from favorites" : "Add to favorites"}
                    aria-pressed={fav}
                    onClick={function () {
                      onToggleFavorite(row);
                    }}
                    className={`h-9 w-9 shrink-0 rounded-lg text-sm ${fav ? "text-m-accent" : "text-m-text-muted hover:text-white"}`}
                  >
                    {fav ? "★" : "☆"}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
