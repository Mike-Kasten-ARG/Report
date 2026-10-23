"use client";
// @ts-nocheck

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import Drillable from "./Drillable";
import { useDrillMenu } from "./ContextMenu";
import type { DrilldownQuery } from "../lib/drilldown";
import { compactMoney, compactQty } from "./OpenOrderControls";
import { useTheme } from "./ThemeProvider";
import { useChartTheme } from "./charts/useChartTheme";

function formatDonutValue(value: number, format?: "money" | "qty") {
  if (format === "money") return compactMoney(value);
  if (format === "qty") return compactQty(value);
  return Number(value || 0).toLocaleString("en-US");
}

export default function DonutChart({
  rows,
  nameKey = "label",
  valueKey = "value",
  format,
  drilldownFor,
}: {
  rows: any[];
  nameKey?: string;
  valueKey?: string;
  format?: "money" | "qty";
  drilldownFor?: (row: any) => DrilldownQuery | null | undefined;
}) {
  const { go } = useDrillMenu();
  const { scheme, appearance, themeId } = useTheme();
  const chartTheme = useChartTheme();
  const COLORS =
    appearance === "light" && chartTheme.palette.length
      ? chartTheme.palette
      : [scheme.tokens.accent, scheme.tokens.accent2, scheme.tokens.muted, "#22c55e", "#3b82f6"];
  const data = (rows || []).map((row) => ({
    ...row,
    label: String(row[nameKey] || row.label || "Unknown"),
    value: Number(row[valueKey] != null ? row[valueKey] : row.value) || 0,
  }));
  const total = data.reduce((sum, row) => sum + row.value, 0);

  if (!data.length || total <= 0) {
    return <p className="text-sm text-m-text-muted">No rows for this filter.</p>;
  }

  return (
    <div className="flex items-center gap-4">
      <div className="h-44 w-44 shrink-0">
        <ResponsiveContainer key={appearance + "-" + themeId} width="100%" height="100%">
          <PieChart>
            <Tooltip
              formatter={(value: any, name: any) => [
                formatDonutValue(Number(value || 0), format),
                String(name || ""),
              ]}
            />
            <Pie data={data} dataKey="value" nameKey="label" innerRadius={48} outerRadius={72} paddingAngle={2}>
              {data.map((row, i) => (
                <Cell
                  key={i}
                  fill={COLORS[i % COLORS.length]}
                  style={{ cursor: drilldownFor ? "pointer" : undefined }}
                  onClick={() => {
                    const query = drilldownFor ? drilldownFor(row) : null;
                    if (query) go(query);
                  }}
                />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="min-w-0 space-y-1">
        {data.map((row, i) => {
          const query = drilldownFor ? drilldownFor(row) : null;
          const body = (
            <p className="text-xs text-m-text-muted truncate">
              <span className="inline-block w-2 h-2 rounded-sm mr-2" style={{ background: COLORS[i % COLORS.length] }} />
              {row.label} · {formatDonutValue(row.value, format)} ({total ? ((row.value / total) * 100).toFixed(1) : "0"}%)
            </p>
          );
          if (!query) return <div key={row.label}>{body}</div>;
          return (
            <Drillable key={row.label} drilldown={query} className="block hover:text-white">
              {body}
            </Drillable>
          );
        })}
      </div>
    </div>
  );
}
