"use client";

import { useEffect, useRef, useState } from "react";
import { dashRetryScope } from "./dashSliceLoad";
import { dashCacheKey, demoCacheFlag, readDashCache, writeDashCache } from "./format/dashCache";
import {
  mergeOpsOverview,
  OPS_OVERVIEW_ERROR,
  OPS_SLICES_ERROR,
  OPS_SLICES_START_DELAY_MS,
  opsOverviewSliceErrorMessage,
  progressiveOpsOverviewUrls,
} from "./opsOverviewMode";

export function useOpsOverviewLoad(suffix: string) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [filling, setFilling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [slicesFailed, setSlicesFailed] = useState(false);
  const [seenSuffix, setSeenSuffix] = useState(suffix);
  const [retryNonce, setRetryNonce] = useState(0);
  const skipCacheRef = useRef(false);
  const slicesOnlyRef = useRef(false);
  const dataRef = useRef(data);
  const slicesFailedRef = useRef(slicesFailed);
  dataRef.current = data;
  slicesFailedRef.current = slicesFailed;
  if (seenSuffix !== suffix) {
    skipCacheRef.current = true;
    slicesOnlyRef.current = false;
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
      const cacheKey = dashCacheKey("ops-overview", suffix, demoOn);
      const cached = readDashCache(cacheKey);
      const skipCache = skipCacheRef.current;
      const slicesOnly = slicesOnlyRef.current;
      skipCacheRef.current = false;
      slicesOnlyRef.current = false;
      setError(null);
      setSlicesFailed(false);

      let coreApplied = false;
      let coreFailed = false;
      let pendingSlices: any = null;
      let slicesDone = false;
      let sliceError: string | null = null;

      if (slicesOnly) {
        coreApplied = true;
        setFilling(true);
      } else if (cached && cached.data && !skipCache) {
        setData(cached.data);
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

      function apply(d: any) {
        if (d && d.error) setError(OPS_OVERVIEW_ERROR);
        else {
          if (!sliceError) setError(null);
          setFetchedAt(new Date().toISOString());
          setData(function (prev: any) {
            const next = mergeOpsOverview(prev, d);
            if (next && !next.error) {
              writeDashCache(cacheKey, "ops-overview", suffix, next, demoOn);
              setFromCache(false);
            }
            return next;
          });
        }
      }

      function fail(err: any) {
        if (err && err.name === "AbortError") return;
        setError(OPS_OVERVIEW_ERROR);
        setLoading(false);
        setFilling(false);
      }

      function failSlices(msg: string) {
        sliceError = msg;
        slicesDone = true;
        setSlicesFailed(true);
        setError(msg);
        setFilling(false);
      }

      function applySlices(d: any) {
        if (!d || ac.signal.aborted || coreFailed) return;
        const msg = opsOverviewSliceErrorMessage(d);
        if (msg) {
          failSlices(msg);
          return;
        }
        if (!coreApplied) {
          pendingSlices = d;
          return;
        }
        apply(d);
        slicesDone = true;
        setSlicesFailed(false);
        setFilling(false);
      }

      const urls = progressiveOpsOverviewUrls(suffix);
      if (!slicesOnly) {
        fetch(urls.core, { signal: ac.signal })
          .then(function (r) {
            return r.json();
          })
          .then(function (d) {
            if (ac.signal.aborted) return;
            if (d && d.error) {
              coreFailed = true;
              setError(OPS_OVERVIEW_ERROR);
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
      }

      const slicesTimer = setTimeout(function () {
        if (ac.signal.aborted) return;
        fetch(urls.slices, { signal: ac.signal })
          .then(function (r) {
            return r.json().then(
              function (d) {
                return { status: r.status, body: d };
              },
              function () {
                return { status: r.status, body: { error: OPS_SLICES_ERROR } };
              }
            );
          })
          .then(function (got) {
            if (ac.signal.aborted || coreFailed) return;
            const msg = opsOverviewSliceErrorMessage(got.body, null, got.status);
            if (msg) {
              failSlices(msg);
              return;
            }
            applySlices(got.body);
          })
          .catch(function (err) {
            const msg = opsOverviewSliceErrorMessage(null, err);
            if (!msg) return;
            failSlices(msg);
          });
      }, slicesOnly ? 0 : OPS_SLICES_START_DELAY_MS);

      return function () {
        clearTimeout(slicesTimer);
        ac.abort();
      };
    },
    [suffix, retryNonce]
  );

  function retry() {
    skipCacheRef.current = true;
    const scope = dashRetryScope({
      hasData: !!dataRef.current,
      slicesFailed: slicesFailedRef.current,
    });
    setError(null);
    setSlicesFailed(false);
    if (scope === "slices") {
      slicesOnlyRef.current = true;
      setFilling(true);
    } else {
      slicesOnlyRef.current = false;
      setData(null);
      setLoading(true);
      setFilling(true);
      setFromCache(false);
      setCachedAt(null);
    }
    setRetryNonce(function (n) {
      return n + 1;
    });
  }

  return {
    data: data,
    loading: loading,
    filling: filling,
    error: error,
    fromCache: fromCache,
    cachedAt: cachedAt,
    fetchedAt: fetchedAt,
    slicesFailed: slicesFailed,
    retry: retry,
  };
}
