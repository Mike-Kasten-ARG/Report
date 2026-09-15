"use client";
// @ts-nocheck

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
    return <p className="text-xs text-m-text-muted mt-2">No last-month comparison</p>;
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

export function ScoreSparkline({ points }: { points: ScoreTrendPoint[] }) {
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
    <svg viewBox={"0 0 " + w + " " + h} className="w-full h-[88px]">
      <line
        x1={padL}
        x2={w - padR}
        y1={midY}
        y2={midY}
        stroke="#2d2240"
        strokeDasharray="3 3"
      />
      {d ? (
        <path d={d} fill="none" stroke="#c2185b" strokeWidth="2.25" strokeLinejoin="round" />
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
            fill={lastPt ? "#c2185b" : "#7c4dff"}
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
            fill="#9e8fb8"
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
          fill="#ffffff"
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
  subtitle,
}: {
  points: ScoreTrendPoint[];
  subtitle: string;
}) {
  return (
    <div>
      <p className="text-sm text-m-text-muted mb-1">Previous 6 months</p>
      <ScoreSparkline points={points} />
      <p className="text-xs text-m-text-muted mt-1">{subtitle}</p>
    </div>
  );
}
