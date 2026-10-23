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
import { useChartTheme } from "./charts/useChartTheme";
import { compactMoney } from "./OpenOrderControls";
import { useTheme } from "./ThemeProvider";

const DARK_THIS_SPAN = "#c2185b";
const DARK_PRIOR_SPAN = "#6d2b78";

export default function BriefCompareChart({
  compare,
}: {
  compare: { name: string; thisSpan: number; priorSpan: number }[];
}) {
  const chart = useChartTheme();
  const { appearance } = useTheme();
  const light = appearance === "light";
  const thisColor = light ? chart.palette[0] : DARK_THIS_SPAN;
  const priorColor = light ? chart.palette[1] : DARK_PRIOR_SPAN;
  return (
    <ChartContainer title="This span vs prior span">
      <p className="text-[10px] text-m-text-muted mb-2">MTD vs last-month-to-date · YTD vs last-year-to-date</p>
      <div className="brief-compare-chart h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={compare} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
            <XAxis dataKey="name" tick={{ fill: "#9e8fb8", fontSize: 11 }} />
            <YAxis tick={{ fill: "#9e8fb8", fontSize: 11 }} tickFormatter={(v) => compactMoney(Number(v))} />
            <Tooltip formatter={(v: any) => compactMoney(Number(v || 0))} />
            <Legend
              payload={[
                { value: "This span", type: "square", color: thisColor, id: "thisSpan" },
                { value: "Prior span", type: "square", color: priorColor, id: "priorSpan" },
              ]}
            />
            <Bar dataKey="thisSpan" name="This span" fill={thisColor} radius={[4, 4, 0, 0]} />
            <Bar dataKey="priorSpan" name="Prior span" fill={priorColor} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartContainer>
  );
}
