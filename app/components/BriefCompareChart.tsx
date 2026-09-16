"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ChartContainer from "./ChartContainer";
import { compactMoney } from "./OpenOrderControls";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

export default function BriefCompareChart({
  compare,
}: {
  compare: { name: string; thisSpan: number; priorSpan: number }[];
}) {
  return (
    <ChartContainer title="This span vs prior span">
      <p className="text-[10px] text-m-text-muted mb-2">MTD vs last-month-to-date · YTD vs last-year-to-date</p>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={compare} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
            <XAxis dataKey="name" tick={TICK} />
            <YAxis tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
            <Tooltip formatter={(v: any) => compactMoney(Number(v || 0))} />
            <Legend />
            <Bar dataKey="thisSpan" name="This span" fill="#c2185b" radius={[4, 4, 0, 0]} />
            <Bar dataKey="priorSpan" name="Prior span" fill="#6d2b78" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartContainer>
  );
}
