"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { clipChartLabel } from "../../lib/charts/density";
import { useTheme } from "../ThemeProvider";
import { useChartDensity } from "./useContainerWidth";
import { useChartTheme } from "./useChartTheme";

export type CategoryBarSpec = {
  dataKey: string;
  name?: string;
  fill: string;
  stackId?: string;
  radius?: [number, number, number, number];
};

export default function CategoryBarChart({
  rows,
  bars,
  labelKey = "label",
  fullLabelKey,
  tickFormatter,
  tooltip,
  onSelect,
  fillForRow,
  minHeight = 280,
  rowHeight = 36,
  axisMax = 168,
  fitLabels = false,
  showLegend = false,
  empty = "No rows for this filter.",
  loading = false,
}: {
  rows: any[];
  bars: CategoryBarSpec[];
  labelKey?: string;
  fullLabelKey?: string;
  tickFormatter?: (value: number) => string;
  tooltip?: any;
  onSelect?: (row: any) => void;
  fillForRow?: (row: any, index: number) => string;
  minHeight?: number;
  rowHeight?: number;
  axisMax?: number;
  fitLabels?: boolean;
  showLegend?: boolean;
  empty?: string;
  loading?: boolean;
}) {
  let longest = 8;
  if (fitLabels) {
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] || {};
      const full = fullLabelKey && row[fullLabelKey] != null ? row[fullLabelKey] : row[labelKey];
      const len = String(full == null ? "" : full).length;
      if (len > longest) longest = len;
    }
  }
  const fittedMin = fitLabels ? Math.min(axisMax, Math.max(140, Math.round(longest * 6.8 + 16))) : undefined;
  const { ref, yAxisWidth, maxChars } = useChartDensity({ max: axisMax, min: fittedMin });
  const chart = useChartTheme();
  const { appearance, themeId } = useTheme();
  const light = appearance === "light";
  if (!rows.length) return <p className="text-sm text-m-text-muted px-1">{empty}</p>;

  const data = rows.map(function (row) {
    const full = fullLabelKey && row[fullLabelKey] != null ? row[fullLabelKey] : row[labelKey];
    return Object.assign({}, row, { [labelKey]: clipChartLabel(full, maxChars) });
  });

  return (
    <div
      ref={ref}
      className={"w-full min-w-0 overflow-hidden " + (loading ? "opacity-60" : "")}
      style={{ height: Math.max(minHeight, rows.length * rowHeight) }}
    >
      <ResponsiveContainer key={appearance + "-" + themeId} width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
          onClick={function (e: any) {
            if (!onSelect) return;
            const row = e && e.activePayload && e.activePayload[0] ? e.activePayload[0].payload : null;
            if (row) onSelect(row);
          }}
        >
          <CartesianGrid stroke={chart.grid} strokeDasharray="3 3" />
          <XAxis
            type="number"
            tick={chart.tick}
            tickFormatter={tickFormatter ? function (v) { return tickFormatter(Number(v)); } : undefined}
          />
          <YAxis type="category" dataKey={labelKey} tick={chart.tick} width={yAxisWidth} interval={0} />
          {tooltip ? (
            <Tooltip content={tooltip} cursor={{ fill: light ? chart.cursor : "rgba(194,24,91,0.12)" }} />
          ) : (
            <Tooltip cursor={{ fill: light ? chart.cursor : "rgba(194,24,91,0.12)" }} />
          )}
          {showLegend ? (
            <Legend wrapperStyle={light ? chart.legend : { color: "#9e8fb8", fontSize: 11 }} />
          ) : null}
          {bars.map(function (bar, barIndex) {
            const isLast = barIndex === bars.length - 1;
            return (
              <Bar
                key={bar.dataKey}
                dataKey={bar.dataKey}
                name={bar.name}
                fill={bar.fill}
                stackId={bar.stackId}
                radius={bar.radius || (isLast ? [0, 4, 4, 0] : undefined)}
                cursor={onSelect ? "pointer" : undefined}
              >
                {fillForRow
                  ? data.map(function (row, i) {
                      return <Cell key={i} fill={fillForRow(row, i)} />;
                    })
                  : null}
              </Bar>
            );
          })}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
