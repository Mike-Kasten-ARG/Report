"use client";

import { useEffect, useRef, useState } from "react";
import {
  isBriefCacheable,
  mergeBriefSections,
  pickCoreMoneyFields,
  sanitizePartialBrief,
} from "./briefReadiness";
import { applyMergedBriefSalesGrade, briefWeightsFromSuffix, scoredSalesGrade } from "./briefSalesGrade";
import { BRIEF_CACHE_KIND, briefCacheKey, demoCacheFlag, readDashCache, writeDashCache } from "./format/dashCache";

export const BRIEF_SLICES_START_DELAY_MS = 250;

export const BRIEF_CORE_KPI_KEYS = [
  "ytd",
  "mtd",
  "yesterday",
  "thisWeek",
  "lastWeek",
  "lastWeekToDate",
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

/** Overlaying these from an unscored core pins "— · 0.0/100" after slices arrive. */
export const BRIEF_NARRATIVE_KEYS = ["mikeBrief", "mikeSays", "mikeSource", "health", "question"];

function isNarrativeKey(key: string) {
  return BRIEF_NARRATIVE_KEYS.indexOf(key) >= 0;
}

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
  if (!prev) return sanitizePartialBrief(next);
  if (prev.partial === "full" && next.partial === "core") {
    const merged = Object.assign({}, prev, pickCoreMoneyFields(next), { partial: "full" });
    merged.sections = mergeBriefSections(prev, next);
    return applyMergedBriefSalesGrade(sanitizePartialBrief(merged), briefWeightsFromSuffix(suffix || ""));
  }
  if (prev.partial === "full" && next.partial === "slices") {
    const merged = Object.assign({}, prev, next, { partial: "full" });
    const coreScored = !!scoredSalesGrade(prev);
    for (let i = 0; i < BRIEF_CORE_KPI_KEYS.length; i++) {
      const key = BRIEF_CORE_KPI_KEYS[i];
      if (prev[key] === undefined) continue;
      if (!coreScored && isNarrativeKey(key)) continue;
      if (next[key] === undefined) merged[key] = prev[key];
    }
    merged.sections = mergeBriefSections(prev, next);
    if (Array.isArray(next.exceptions)) merged.exceptions = next.exceptions.slice();
    return applyMergedBriefSalesGrade(sanitizePartialBrief(merged), briefWeightsFromSuffix(suffix || ""));
  }
  const core = coreLayer(next, prev);
  const slices = slicesLayer(next, prev);
  if (core && slices) {
    const merged = Object.assign({}, core, slices, { partial: "full" });
    const coreScored = !!scoredSalesGrade(core);
    for (let i = 0; i < BRIEF_CORE_KPI_KEYS.length; i++) {
      const key = BRIEF_CORE_KPI_KEYS[i];
      if (core[key] === undefined) continue;
      // Null-grade chrome-first must not pin Strained / 0.0/100 over slices.
      if (!coreScored && isNarrativeKey(key)) continue;
      merged[key] = core[key];
    }
    if (core.arOverdueReady === true && (slices.arOverdueReady !== true || slices.arOverdue == null)) {
      merged.arOverdue = core.arOverdue;
      merged.arOverduePct = core.arOverduePct;
      merged.arOverdueReady = true;
    }
    // Replace, do not union. Core leftovers (sales-grade — · 0.0/100) stay
    // if slices correctly omitted them because the live grade is ~C+.
    merged.exceptions = Array.isArray(slices.exceptions) ? slices.exceptions.slice() : [];
    merged.sections = mergeBriefSections(core, slices);
    return applyMergedBriefSalesGrade(sanitizePartialBrief(merged), briefWeightsFromSuffix(suffix || ""));
  }
  return sanitizePartialBrief(next);
}

export function useBriefLoad(suffix: string) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [filling, setFilling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [slicesFailed, setSlicesFailed] = useState(false);
  const [seenSuffix, setSeenSuffix] = useState(suffix);
  const skipCacheRef = useRef(false);
  if (seenSuffix !== suffix) {
    skipCacheRef.current = true;
    setSeenSuffix(suffix);
    setData(null);
    setLoading(true);
    setFilling(false);
    setError(null);
    setFromCache(false);
    setCachedAt(null);
    setFetchedAt(null);
    setSlicesFailed(false);
  }

  useEffect(
    function () {
      const ac = new AbortController();
      const demoOn = demoCacheFlag();
      const cacheKey = briefCacheKey(suffix, demoOn);
      const cached = readDashCache(cacheKey);
      const skipCache = skipCacheRef.current;
      skipCacheRef.current = false;
      setError(null);
      setSlicesFailed(false);
      if (cached && cached.data && !skipCache) {
        setData(sanitizePartialBrief(cached.data));
        setFromCache(true);
        setCachedAt(cached.cachedAt);
        setLoading(false);
        setFilling(true);
      } else {
        setData(null);
        setFromCache(false);
        setCachedAt(null);
        setLoading(true);
        setFilling(true);
      }

      let coreApplied = false;
      let coreFailed = false;
      let pendingSlices: any = null;
      let slicesDone = false;

      function apply(d: any) {
        if (d && d.error) setError(d.error);
        else {
          setError(null);
          setFetchedAt(new Date().toISOString());
          setData(function (prev: any) {
            const next = mergeBrief(prev, d, suffix);
            if (next && !next.error && isBriefCacheable(next)) {
              writeDashCache(cacheKey, BRIEF_CACHE_KIND, suffix, next, demoOn);
              setFromCache(false);
            } else if (next && !next.error) {
              setFromCache(false);
            }
            return next;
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
          setSlicesFailed(true);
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
            setSlicesFailed(true);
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

  return {
    data: data,
    loading: loading,
    filling: filling,
    error: error,
    fromCache: fromCache,
    cachedAt: cachedAt,
    fetchedAt: fetchedAt,
    slicesFailed: slicesFailed,
  };
}
