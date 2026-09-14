"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

const COLORS = ["#c2185b", "#6d2b78", "#9e8fb8", "#22c55e", "#3b82f6"];

export default function DonutChart({
  rows,
  nameKey = "label",
  valueKey = "value",
}: {
  rows: any[];
  nameKey?: string;
  valueKey?: string;
}) {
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
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Tooltip
              formatter={(value: any, name: any) => [
                Number(value || 0).toLocaleString("en-US"),
                String(name || ""),
              ]}
            />
            <Pie data={data} dataKey="value" nameKey="label" innerRadius={48} outerRadius={72} paddingAngle={2}>
              {data.map((_, i) => (
                <Cell key={i} fill={COLORS[i % COLORS.length]} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="min-w-0 space-y-1">
        {data.map((row, i) => (
          <p key={row.label} className="text-xs text-m-text-muted truncate">
            <span className="inline-block w-2 h-2 rounded-sm mr-2" style={{ background: COLORS[i % COLORS.length] }} />
            {row.label} · {Number(row.value).toLocaleString("en-US")} ({total ? ((row.value / total) * 100).toFixed(1) : "0"}%)
          </p>
        ))}
      </div>
    </div>
  );
}
