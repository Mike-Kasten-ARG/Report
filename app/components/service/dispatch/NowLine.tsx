"use client";

import { SVC_DARK } from "../jobs/statusColors";

export default function NowLine({ left, height }: { left: number; height: number }) {
  return (
    <div className="pointer-events-none absolute top-0" style={{ left: left, height: height, width: 8 }}>
      <div
        className="svc-now-line"
        style={{
          background: "var(--svc-bad, " + SVC_DARK.bad + ")",
          height: height,
        }}
      />
      <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true" className="absolute -left-[3px] top-0">
        <circle cx="4" cy="4" r="4" fill={SVC_DARK.bad} style={{ fill: "var(--svc-bad, " + SVC_DARK.bad + ")" }} />
      </svg>
    </div>
  );
}
