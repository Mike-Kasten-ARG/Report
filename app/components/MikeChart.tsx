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

export type MikeChartSpec = {
  type: "bar" | "line" | "pie";
  title: string;
  xKey: string;
  yKey: string;
  data: any[];
};

const FILL = "#c2185b";
const TICK = { fill: "#9e8fb8", fontSize: 11 };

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
  const data = chartData(chart);
  if (!chart.xKey || !chart.yKey || data.length === 0) {
    return <p className="text-sm text-m-text-muted">No chart data returned.</p>;
  }

  return (
    <div className="mt-3 rounded-lg border border-m-border bg-m-dark p-3">
      <p className="text-sm font-medium text-white mb-2">{chart.title}</p>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          {chart.type === "line" ? (
            <LineChart data={data}>
              <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
              <XAxis dataKey={chart.xKey} tick={TICK} />
              <YAxis tick={TICK} />
              <Tooltip />
              <Line type="monotone" dataKey={chart.yKey} stroke={FILL} strokeWidth={2} dot={false} />
            </LineChart>
          ) : chart.type === "pie" ? (
            <PieChart>
              <Tooltip />
              <Pie data={data} dataKey={chart.yKey} nameKey={chart.xKey} innerRadius={40} outerRadius={80}>
                {data.map((_, i) => (
                  <Cell key={i} fill={i % 2 === 0 ? FILL : "#6d2b78"} />
                ))}
              </Pie>
            </PieChart>
          ) : (
            <BarChart data={data}>
              <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
              <XAxis dataKey={chart.xKey} tick={TICK} />
              <YAxis tick={TICK} />
              <Tooltip />
              <Bar dataKey={chart.yKey} fill={FILL} radius={[4, 4, 0, 0]} />
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}
