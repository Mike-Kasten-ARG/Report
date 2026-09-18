"use client";

import { useEffect, useState } from "react";
import { applyMergedBriefSalesGrade, briefWeightsFromSuffix } from "./briefSalesGrade";

export const BRIEF_SLICES_START_DELAY_MS = 250;

export const BRIEF_CORE_KPI_KEYS = [
  "ytd",
  "mtd",
  "yesterday",
  "thisWeek",
  "lastWeek",
  "thisWeekVsLastWeekPct",
  "ytdGp",
  "ar",
  "ap",
  "inventoryValue",
  "workingCapital",
  "windows",
  "hrefs",
  "mikeBrief",
  "mikeSays",
  "mikeSource",
  "health",
  "question",
  "syncGapYesterday",
  "syncGapMonth",
];

export function withSkipNarrative(suffix: string) {
  if (!suffix) return "?skipNarrative=1";
  return suffix + (suffix.indexOf("skipNarrative=") >= 0 ? "" : "&skipNarrative=1");
}

export function progressiveBriefUrls(suffix: string) {
  const withSkip = withSkipNarrative(suffix);
  const join = withSkip.indexOf("?") >= 0 ? "&" : "?";
  return {
    core: "/api/executive-overview/core" + withSkip,
    slices: "/api/executive-overview" + withSkip + join + "slices=1",
  };
}

function unionExceptions(left: any, right: any) {
  const map: Record<string, boolean> = {};
  const out: any[] = [];
  const lists = [left, right];
  for (let L = 0; L < lists.length; L++) {
    const rows = Array.isArray(lists[L]) ? lists[L] : [];
    for (let i = 0; i < rows.length; i++) {
      const id = rows[i] && rows[i].id;
      if (!id || map[id]) continue;
      map[id] = true;
      out.push(rows[i]);
    }
  }
  return out;
}

function coreLayer(a: any, b: any) {
  if (a && a.partial === "core") return a;
  if (b && b.partial === "core") return b;
  return null;
}

function slicesLayer(a: any, b: any) {
  if (a && a.partial === "slices") return a;
  if (b && b.partial === "slices") return b;
  return null;
}

export function mergeBrief(prev: any, next: any, suffix?: string) {
  if (!next) return prev;
  if (!prev) return next;
  if (prev.partial === "full" && next.partial === "slices") return prev;
  const core = coreLayer(next, prev);
  const slices = slicesLayer(next, prev);
  if (core && slices) {
    const merged = Object.assign({}, core, slices, { partial: "full" });
    for (let i = 0; i < BRIEF_CORE_KPI_KEYS.length; i++) {
      const key = BRIEF_CORE_KPI_KEYS[i];
      if (core[key] !== undefined) merged[key] = core[key];
    }
    // Prefer slices for the same id — it has LYTD / ops. Core must not keep a
    // placeholder sales-grade ("— · 0.0/100") ahead of the real YoY score.
    merged.exceptions = unionExceptions(slices.exceptions, core.exceptions);
    return applyMergedBriefSalesGrade(merged, briefWeightsFromSuffix(suffix || ""));
  }
  return next;
}

export function useBriefLoad(suffix: string) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [filling, setFilling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(
    function () {
      const ac = new AbortController();
      setError(null);
      setLoading(true);
      setFilling(true);

      let coreApplied = false;
      let coreFailed = false;
      let pendingSlices: any = null;
      let slicesDone = false;

      function apply(d: any) {
        if (d && d.error) setError(d.error);
        else {
          setError(null);
          setData(function (prev: any) {
            return mergeBrief(prev, d, suffix);
          });
        }
      }

      function fail(err: any) {
        if (err && err.name === "AbortError") return;
        setError(err && err.message ? err.message : "Failed to fetch data");
        setLoading(false);
        setFilling(false);
      }

      function applySlices(d: any) {
        if (!d || ac.signal.aborted || coreFailed) return;
        if (d.error) {
          slicesDone = true;
          setFilling(false);
          return;
        }
        if (!coreApplied) {
          pendingSlices = d;
          return;
        }
        apply(d);
        slicesDone = true;
        setFilling(false);
      }

      const urls = progressiveBriefUrls(suffix);
      fetch(urls.core, { signal: ac.signal })
        .then(function (r) {
          return r.json();
        })
        .then(function (d) {
          if (ac.signal.aborted) return;
          if (d && d.error) {
            coreFailed = true;
            setError(d.error);
            setLoading(false);
            setFilling(false);
            return;
          }
          apply(d);
          coreApplied = true;
          setLoading(false);
          if (pendingSlices) applySlices(pendingSlices);
          else if (slicesDone) setFilling(false);
        })
        .catch(function (err) {
          coreFailed = true;
          fail(err);
        });

      const slicesTimer = setTimeout(function () {
        if (ac.signal.aborted) return;
        fetch(urls.slices, { signal: ac.signal })
          .then(function (r) {
            return r.json();
          })
          .then(applySlices)
          .catch(function (err) {
            if (err && err.name === "AbortError") return;
            slicesDone = true;
            setFilling(false);
          });
      }, BRIEF_SLICES_START_DELAY_MS);

      return function () {
        clearTimeout(slicesTimer);
        ac.abort();
      };
    },
    [suffix]
  );

  return { data: data, loading: loading, filling: filling, error: error };
}
