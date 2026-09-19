"use client";

import { useEffect, useState } from "react";
import { freshnessBadgeText, type FreshnessBadge } from "../lib/freshnessBadge";

let cached: FreshnessBadge | null = null;
let inflight: Promise<FreshnessBadge | null> | null = null;

function loadBadge(): Promise<FreshnessBadge | null> {
  if (cached) return Promise.resolve(cached);
  if (inflight) return inflight;
  inflight = fetch("/api/freshness")
    .then(function (res) {
      return res.json().then(function (body) {
        return { ok: res.ok, body: body as FreshnessBadge & { error?: string } };
      });
    })
    .then(function (result) {
      if (!result.ok || !result.body || result.body.stale !== true) {
        cached = { stale: false, relative: "", nyLabel: "" };
        return cached;
      }
      cached = {
        stale: true,
        relative: String(result.body.relative || ""),
        nyLabel: String(result.body.nyLabel || ""),
      };
      return cached;
    })
    .catch(function () {
      return null;
    })
    .finally(function () {
      inflight = null;
    });
  return inflight;
}

export default function DataStaleBadge({ className }: { className?: string }) {
  const [badge, setBadge] = useState<FreshnessBadge | null>(cached);
  useEffect(
    function () {
      let alive = true;
      loadBadge().then(function (next) {
        if (alive) setBadge(next);
      });
      return function () {
        alive = false;
      };
    },
    []
  );
  const text = badge ? freshnessBadgeText(badge) : "";
  if (!text) return null;
  return (
    <span
      className={
        "inline-flex items-center rounded-full border border-amber-700/70 bg-amber-950/50 px-2 py-0.5 text-[10px] uppercase tracking-wide text-amber-200 " +
        (className || "")
      }
      title="Last extract load is older than 24 hours (America/New_York). Calendar book-through is not Fresh."
      role="status"
    >
      {text}
    </span>
  );
}
