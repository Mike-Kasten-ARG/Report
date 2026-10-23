"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useTheme } from "./ThemeProvider";
import { useChartDensity } from "./charts/useContainerWidth";
import { useChartTheme } from "./charts/useChartTheme";

export type MikeChartSpec = {
  type: "bar" | "line" | "pie";
  title: string;
  xKey: string;
  yKey: string;
  data: any[];
};

function chartData(spec: MikeChartSpec) {
  return (spec.data || []).map((row) => {
    const x = row[spec.xKey];
    const y = row[spec.yKey];
    return {
      ...row,
      [spec.xKey]: x == null ? "" : String(x),
      [spec.yKey]: typeof y === "number" ? y : Number(String(y).replace(/[, ]/g, "")) || 0,
    };
  });
}

export default function MikeChart({ chart }: { chart: MikeChartSpec }) {
  const { scheme, appearance, themeId } = useTheme();
  const chartTheme = useChartTheme();
  const { ref, tickInterval } = useChartDensity();
  const fill = chartTheme.palette[0] || scheme.tokens.accent;
  const fill2 = chartTheme.palette[1] || scheme.tokens.accent2;
  const tick = chartTheme.tick;
  const grid = chartTheme.grid;
  const data = chartData(chart);
  const xInterval = tickInterval(data.length);
  if (!chart.xKey || !chart.yKey || data.length === 0) {
    return <p className="text-sm text-m-text-muted">No chart data returned.</p>;
  }

  return (
    <div className="mt-3 rounded-lg border border-m-border bg-m-dark p-3">
      <p className="text-sm font-medium text-m-text mb-2">{chart.title}</p>
      <div ref={ref} className="h-56 min-w-0 overflow-hidden">
        <ResponsiveContainer key={appearance + "-" + themeId} width="100%" height="100%">
          {chart.type === "line" ? (
            <LineChart data={data}>
              <CartesianGrid stroke={grid} strokeDasharray="3 3" />
              <XAxis dataKey={chart.xKey} tick={tick} interval={xInterval} />
              <YAxis tick={tick} />
              <Tooltip />
              <Line type="monotone" dataKey={chart.yKey} stroke={fill} strokeWidth={2} dot={false} />
            </LineChart>
          ) : chart.type === "pie" ? (
            <PieChart>
              <Tooltip />
              <Pie data={data} dataKey={chart.yKey} nameKey={chart.xKey} innerRadius={40} outerRadius={80}>
                {data.map((_, i) => (
                  <Cell key={i} fill={i % 2 === 0 ? fill : fill2} />
                ))}
              </Pie>
            </PieChart>
          ) : (
            <BarChart data={data}>
              <CartesianGrid stroke={grid} strokeDasharray="3 3" />
              <XAxis dataKey={chart.xKey} tick={tick} interval={xInterval} />
              <YAxis tick={tick} />
              <Tooltip />
              <Bar dataKey={chart.yKey} fill={fill} radius={[4, 4, 0, 0]} />
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}
