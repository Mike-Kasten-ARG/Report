"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useTheme } from "./ThemeProvider";
import { useChartTheme } from "./charts/useChartTheme";
import { compactMoney } from "./OpenOrderControls";
import { fmtGmPct, fmtTurns } from "../lib/inventoryRatios";
import {
  skuBarFill,
  gmroiDomain,
  rankGmroiDomain,
  toRankChartRows,
  type GmroiBarRow,
  type GmroiRankRow,
} from "../lib/gmroiChart";

export { toSkuBarRows } from "../lib/gmroiChart";

const HIGH_FILL = "#22c55e";
const VAR_FILL = "#f97316";

function GmroiTooltip({ active, payload, tone }: { active?: boolean; payload?: any[]; tone?: "high" | "low" | "rank" }) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload || {};
  if (tone === "rank") {
    const series = payload[0].dataKey === "variable" ? "Variable Demand" : "Uniform Demand";
    return (
      <div className="rounded-md border border-m-border bg-m-dark px-3 py-2 text-xs shadow-lg">
        <p className="font-semibold text-white">Rank {row.rank || "—"}</p>
        <p className="text-m-text-muted mt-0.5">{series}</p>
        <p className="text-green-400 mt-1.5">Uniform {row.uniformLabel || fmtTurns(row.uniform, false)}</p>
        <p className="text-orange-400">Variable {row.variableLabel || fmtTurns(row.variable, false)}</p>
      </div>
    );
  }
  const value = payload[0].value;
  return (
    <div className="rounded-md border border-m-border bg-m-dark px-3 py-2 text-xs shadow-lg max-w-[16rem]">
      <p className="font-semibold text-white truncate">
        #{row.skuRank || "—"} {row.label || "Unknown"}
      </p>
      {row.overallRank ? <p className="text-m-text-muted mt-0.5">Rank {row.overallRank}</p> : null}
      {row.vendor ? <p className="text-m-text-muted truncate">{row.vendor}</p> : null}
      <p className="text-white mt-1.5">GMROI {fmtTurns(value == null ? row.gmroi : Number(value), false)}</p>
      <p className="text-m-text-muted mt-0.5">
        GM {fmtGmPct(row.gmPct == null ? null : Number(row.gmPct))}
        {" · "}
        Turns {fmtTurns(row.turns, Boolean(row.turnsInfinite))}
      </p>
      <p className="text-m-text-muted mt-0.5">
        Stock {compactMoney(Number(row.value || 0))}
        {" · "}
        12w GP {compactMoney(Number(row.gp12w || 0))}
      </p>
      {tone === "high" ? <p className="text-green-400 mt-1">Highest GMROI</p> : null}
      {tone === "low" ? <p className="text-orange-400 mt-1">Lowest GMROI</p> : null}
    </div>
  );
}

function SkuValueLabel(props: any) {
  const x = Number(props.x) || 0;
  const y = Number(props.y) || 0;
  const width = Number(props.width) || 0;
  const height = Number(props.height) || 0;
  const value = props.value;
  if (value == null || value === "") return null;
  const barEnd = x + width;
  const isNeg = width < 0;
  return (
    <text
      x={isNeg ? barEnd - 6 : barEnd + 6}
      y={y + height / 2}
      dy={4}
      textAnchor={isNeg ? "end" : "start"}
      fill="#e5e7eb"
      fontSize={11}
    >
      {String(value)}
    </text>
  );
}

function RankValueLabel(props: any) {
  const x = Number(props.x) || 0;
  const y = Number(props.y) || 0;
  const width = Number(props.width) || 0;
  const height = Number(props.height) || 0;
  const value = props.value;
  if (value == null || value === "" || value === "—") return null;
  if (!(Number(width) > 0)) return null;
  return (
    <text x={x + width + 5} y={y + height / 2} dy={3} textAnchor="start" fill="#e5e7eb" fontSize={10}>
      {String(value)}
    </text>
  );
}

export function GmroiSkuBars({
  rows,
  tone,
  onBar,
}: {
  rows: GmroiBarRow[];
  tone: "high" | "low";
  onBar: (label: string) => void;
}) {
  const { tokens, appearance, themeId } = useTheme();
  const chart = useChartTheme();
  const cursorFill = appearance === "light" ? chart.cursor : "rgba(255,255,255,0.06)";
  const domain = gmroiDomain(rows);
  const hasNeg = rows.some((row) => row.chartGmroi < 0);
  const height = Math.max(280, rows.length * 36);

  if (!rows.length) {
    return <p className="text-sm text-m-text-muted">No SKUs with stock and a finite GMROI for this filter.</p>;
  }

  return (
    <div style={{ height: height }}>
      <ResponsiveContainer key={appearance + "-" + themeId} width="100%" height="100%">
        <BarChart
          data={rows}
          layout="vertical"
          margin={{ top: 8, right: 56, left: 4, bottom: 18 }}
          barCategoryGap={8}
          onClick={(e: any) => {
            const label =
              e && e.activePayload && e.activePayload[0] && e.activePayload[0].payload
                ? e.activePayload[0].payload.label
                : "";
            if (label) onBar(String(label));
          }}
        >
          <CartesianGrid stroke={chart.grid} strokeDasharray="3 3" horizontal={false} />
          <XAxis
            type="number"
            tick={chart.tick}
            domain={domain}
            tickFormatter={(v) => fmtTurns(Number(v), false)}
            tickCount={5}
            axisLine={{ stroke: chart.grid }}
            tickLine={false}
            label={{ value: "Annualized GMROI", position: "insideBottomRight", offset: -8, fill: chart.tick.fill, fontSize: 10 }}
          />
          <YAxis
            type="category"
            dataKey="axisLabel"
            tick={chart.tick}
            width={108}
            interval={0}
            axisLine={{ stroke: chart.grid }}
            tickLine={false}
          />
          <Tooltip content={<GmroiTooltip tone={tone} />} cursor={{ fill: cursorFill }} />
          {hasNeg ? <ReferenceLine x={0} stroke={tokens.muted} /> : null}
          <Bar dataKey="chartGmroi" name="GMROI" radius={[0, 5, 5, 0]} barSize={18} cursor="pointer">
            {rows.map((row, i) => {
              const paint = skuBarFill(tone, row.chartGmroi, i, rows.length);
              return <Cell key={row.label + i} fill={paint.fill} fillOpacity={paint.fillOpacity} />;
            })}
            <LabelList dataKey="gmroiLabel" content={SkuValueLabel} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function GmroiRankGroupChart({
  rows,
  onRank,
}: {
  rows: GmroiRankRow[];
  onRank: (rank: string, demand?: string) => void;
}) {
  const { tokens, appearance, themeId } = useTheme();
  const chart = useChartTheme();
  const cursorFill = appearance === "light" ? chart.cursor : "rgba(255,255,255,0.06)";
  const data = toRankChartRows(rows);
  const domain = rankGmroiDomain(data);
  const height = Math.max(240, data.length * 52 + 36);

  if (!data.length) {
    return <p className="text-sm text-m-text-muted">No rank rows for this filter.</p>;
  }

  return (
    <div style={{ height: height }} className="min-h-[15rem]">
      <ResponsiveContainer key={appearance + "-" + themeId} width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 28, right: 52, left: 4, bottom: 18 }}
          barCategoryGap={14}
          barGap={4}
          onClick={(e: any) => {
            const payload =
              e && e.activePayload && e.activePayload[0] && e.activePayload[0].payload
                ? e.activePayload[0].payload
                : null;
            if (!payload || !payload.rank) return;
            const series = e.activePayload[0].dataKey;
            const demand = series === "variable" ? "Variable Demand" : series === "uniform" ? "Uniform Demand" : undefined;
            onRank(String(payload.rank), demand);
          }}
        >
          <CartesianGrid stroke={chart.grid} strokeDasharray="3 3" horizontal={false} />
          <XAxis
            type="number"
            tick={chart.tick}
            domain={domain}
            tickFormatter={(v) => fmtTurns(Number(v), false)}
            tickCount={5}
            axisLine={{ stroke: chart.grid }}
            tickLine={false}
            label={{ value: "Annualized GMROI", position: "insideBottomRight", offset: -8, fill: chart.tick.fill, fontSize: 10 }}
          />
          <YAxis
            type="category"
            dataKey="rank"
            tick={chart.tick}
            width={78}
            interval={0}
            axisLine={{ stroke: chart.grid }}
            tickLine={false}
          />
          <Tooltip content={<GmroiTooltip tone="rank" />} cursor={{ fill: cursorFill }} />
          <Legend
            verticalAlign="top"
            align="left"
            iconType="circle"
            wrapperStyle={{ fontSize: 12, color: tokens.muted, paddingBottom: 4 }}
          />
          <Bar dataKey="uniform" name="Uniform Demand" fill={HIGH_FILL} radius={[0, 4, 4, 0]} cursor="pointer" maxBarSize={16}>
            <LabelList dataKey="uniformLabel" content={RankValueLabel} />
          </Bar>
          <Bar dataKey="variable" name="Variable Demand" fill={VAR_FILL} radius={[0, 4, 4, 0]} cursor="pointer" maxBarSize={16}>
            <LabelList dataKey="variableLabel" content={RankValueLabel} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
