"use client";
// @ts-nocheck

import { useTheme } from "./ThemeProvider";

export type ScoreTrendPoint = {
  year: number;
  month: number;
  label: string;
  score: number | null;
};

export function MomDelta({
  delta,
  label,
}: {
  delta: number | null | undefined;
  label?: string;
}) {
  if (delta == null || !Number.isFinite(Number(delta))) {
    return (
      <p className="text-xs text-m-text-muted mt-2">
        No {label ? label.replace(/^vs\s+/, "") : "last-month"} comparison
      </p>
    );
  }
  const n = Math.round(Number(delta) * 10) / 10;
  const up = n >= 0;
  const sign = n > 0 ? "+" : "";
  return (
    <p className={`text-sm mt-2 font-medium ${up ? "text-green-400" : "text-red-400"}`}>
      {up ? "↑" : "↓"} {sign}
      {n.toFixed(1)} pts {label || "vs last month"}
    </p>
  );
}

const LOOKBACK_KEY = "mcubed.scorecards.trendMonths.v1";

export function loadScoreLookback(): 1 | 6 {
  try {
    if (typeof window !== "undefined" && window.localStorage.getItem(LOOKBACK_KEY) === "1") return 1;
  } catch (e) {}
  return 6;
}

export function saveScoreLookback(value: 1 | 6) {
  try {
    if (typeof window !== "undefined") window.localStorage.setItem(LOOKBACK_KEY, String(value));
  } catch (e) {}
}

export function lookbackCopy(data: any, lookback: 1 | 6) {
  if (lookback === 1) {
    return {
      delta: data && data.mom ? data.mom.delta : null,
      label: "vs last month",
      hint: data && data.mom ? data.mom.hint : "",
      subtitle: data && data.trendSubtitle ? data.trendSubtitle : "Calendar months vs the same month last year.",
    };
  }
  return {
    delta: data && data.six ? data.six.delta : null,
    label: "vs 6 months ago",
    hint: data && data.six ? data.six.hint : "",
    subtitle: data && data.trendSubtitle ? data.trendSubtitle : "Calendar months vs the same month last year.",
  };
}

export function ScoreLookbackToggle({
  value,
  onChange,
}: {
  value: 1 | 6;
  onChange: (value: 1 | 6) => void;
}) {
  const btn = "min-h-11 px-3 py-2 text-xs font-medium transition-colors";
  const on = "bg-m-accent text-m-on-accent";
  const off = "bg-transparent text-m-text-muted hover:text-white";
  return (
    <div className="inline-flex rounded-lg border border-m-border overflow-hidden">
      <button type="button" className={btn + " " + (value === 1 ? on : off)} onClick={() => onChange(1)}>
        Last month
      </button>
      <button type="button" className={btn + " " + (value === 6 ? on : off)} onClick={() => onChange(6)}>
        Last 6 months
      </button>
    </div>
  );
}

export function ScoreSparkline({ points }: { points: ScoreTrendPoint[] }) {
  const { appearance, tokens } = useTheme();
  const light = appearance === "light";
  const grid = light ? tokens.border : "#2d2240";
  const accent = light ? tokens.accent : "#c2185b";
  const tick = light ? tokens.muted : "#9e8fb8";
  const ink = light ? tokens.text : "#ffffff";
  const other = light ? tokens.accent2 : "#7c4dff";
  const rows = points || [];
  if (!rows.length) {
    return <p className="text-xs text-m-text-muted">No previous 6 months of scores yet.</p>;
  }

  const w = 320;
  const h = 88;
  const padL = 6;
  const padR = 6;
  const padT = 8;
  const padB = 22;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;
  const n = rows.length;

  function xAt(i: number) {
    if (n <= 1) return padL + innerW / 2;
    return padL + (i / (n - 1)) * innerW;
  }
  function yAt(score: number) {
    return padT + innerH - (Math.max(0, Math.min(100, score)) / 100) * innerH;
  }

  let d = "";
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].score == null) continue;
    d += (d ? " L " : "M ") + xAt(i) + " " + yAt(Number(rows[i].score));
  }

  const last = rows[rows.length - 1];
  const midY = yAt(50);

  return (
    <svg key={appearance} viewBox={"0 0 " + w + " " + h} className="w-full h-[88px]">
      <line
        x1={padL}
        x2={w - padR}
        y1={midY}
        y2={midY}
        stroke={grid}
        strokeDasharray="3 3"
      />
      {d ? (
        <path d={d} fill="none" stroke={accent} strokeWidth="2.25" strokeLinejoin="round" />
      ) : null}
      {rows.map(function (row, i) {
        if (row.score == null) return null;
        const lastPt = i === rows.length - 1;
        return (
          <circle
            key={row.label + "-" + i}
            cx={xAt(i)}
            cy={yAt(Number(row.score))}
            r={lastPt ? 4 : 3}
            fill={lastPt ? accent : other}
          />
        );
      })}
      {rows.map(function (row, i) {
        return (
          <text
            key={"l-" + row.label + "-" + i}
            x={xAt(i)}
            y={h - 6}
            textAnchor="middle"
            fill={tick}
            fontSize="9"
          >
            {row.label}
          </text>
        );
      })}
      {last && last.score != null ? (
        <text
          x={xAt(rows.length - 1)}
          y={Math.max(12, yAt(Number(last.score)) - 8)}
          textAnchor={rows.length > 1 ? "end" : "middle"}
          fill={ink}
          fontSize="10"
          fontWeight="600"
        >
          {Number(last.score).toFixed(1)}
        </text>
      ) : null}
    </svg>
  );
}

export function ScoreTrendBlock({
  points,
  lookback,
  subtitle,
}: {
  points: ScoreTrendPoint[];
  lookback: 1 | 6;
  subtitle: string;
}) {
  const all = points || [];
  const shown = lookback === 1 ? all.slice(Math.max(0, all.length - 2)) : all;
  const title = lookback === 1 ? "Last month" : "Last 6 months";
  return (
    <div>
      <p className="text-sm text-m-text-muted mb-1">{title}</p>
      <ScoreSparkline points={shown} />
      {lookback === 6 && shown.length ? (
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1 mt-2">
          {shown.map(function (row) {
            return (
              <div key={row.label} className="text-center">
                <p className="text-[10px] text-m-text-muted truncate">{row.label}</p>
                <p className="text-xs text-white font-medium">
                  {row.score == null ? "—" : Number(row.score).toFixed(0)}
                </p>
              </div>
            );
          })}
        </div>
      ) : null}
      <p className="text-xs text-m-text-muted mt-2">{subtitle}</p>
    </div>
  );
}
