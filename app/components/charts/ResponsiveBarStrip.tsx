"use client";

import Drillable from "../Drillable";
import type { DrilldownQuery } from "../../lib/drilldown";
import { barStripShowLabel } from "../../lib/charts/density";
import { useContainerWidth } from "./useContainerWidth";

export type BarStripItem = {
  key: string;
  label: string;
  value: number;
  title?: string;
  valueLabel?: string;
  color?: string;
  drilldown?: DrilldownQuery;
};

export default function ResponsiveBarStrip({
  items,
  colorClass = "bg-green-500/70",
  empty = "No data for this filter.",
  barMaxPx = 200,
}: {
  items: BarStripItem[];
  colorClass?: string;
  empty?: string;
  barMaxPx?: number;
}) {
  const { ref, width } = useContainerWidth();
  if (!items.length) {
    return <p className="text-sm text-m-text-muted px-4">{empty}</p>;
  }
  const maxVal = Math.max.apply(
    null,
    items
      .map(function (item) {
        return Number(item.value) || 0;
      })
      .concat([1])
  );

  return (
    <div ref={ref} className="h-64 w-full min-w-0 overflow-hidden">
      <div className="h-full flex items-end gap-1 px-2 sm:px-4">
        {items.map(function (item, i) {
          const amount = Number(item.value) || 0;
          const height = maxVal > 0 ? (amount / maxVal) * barMaxPx : 0;
          const showLabel = barStripShowLabel(i, items.length, width);
          const bar = (
            <>
              <div
                className={"w-full rounded-t " + (item.color ? "" : colorClass)}
                style={item.color ? { height: height + "px", background: item.color } : { height: height + "px" }}
                title={item.title || item.label}
              />
              <span
                className={
                  "text-[10px] mt-1 max-w-full truncate text-center " +
                  (showLabel ? "text-m-text-muted" : "text-transparent select-none")
                }
                title={item.label}
              >
                {showLabel ? item.label : "·"}
              </span>
              {item.valueLabel ? (
                <span className="text-[10px] text-white whitespace-nowrap tabular-nums" title={item.title}>
                  {item.valueLabel}
                </span>
              ) : null}
            </>
          );
          const className = "min-w-0 flex-1 flex flex-col items-center";
          if (item.drilldown) {
            return (
              <Drillable key={item.key} className={className} drilldown={item.drilldown}>
                {bar}
              </Drillable>
            );
          }
          return (
            <div key={item.key} className={className} title={item.title || item.label}>
              {bar}
            </div>
          );
        })}
      </div>
    </div>
  );
}
