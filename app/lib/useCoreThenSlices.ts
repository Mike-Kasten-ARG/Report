"use client";

import { useEffect, useRef, useState } from "react";
import {
  DASH_SLICES_ERROR,
  dashRetryScope,
  dashSliceErrorMessage,
  logDashSliceError,
} from "./dashSliceLoad";
import { dashCacheKey, demoCacheFlag, readDashCache, writeDashCache } from "./format/dashCache";

export const DASH_SLICES_START_DELAY_MS = 250;
export { DASH_SLICES_ERROR };

export function progressiveDashUrls(corePath: string, slicesPath: string, suffix: string) {
  return {
    core: corePath + (suffix || ""),
    slices: slicesPath + (suffix || ""),
  };
}

export function mergeCoreSlices(prev: any, next: any) {
  if (!next) return prev;
  if (!prev) return next;
  if (next.partial === "core" && prev.partial && prev.partial !== "core") {
    return Object.assign({}, next, prev, { partial: "full" });
  }
  if (prev.partial === "core" && next.partial !== "core") {
    return Object.assign({}, prev, next, { partial: "full" });
  }
  return Object.assign({}, prev, next);
}

export function useCoreThenSlices(
  coreUrl: string,
  slicesUrl: string,
  opts?: { errorMessage?: string }
) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [filling, setFilling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [slicesFailed, setSlicesFailed] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const customerError = opts && opts.errorMessage ? opts.errorMessage : "";
  const loadKey = coreUrl + "|" + slicesUrl;
  const [seenKey, setSeenKey] = useState(loadKey);
  const skipCacheRef = useRef(false);
  const slicesOnlyRef = useRef(false);
  const dataRef = useRef(data);
  const slicesFailedRef = useRef(slicesFailed);
  dataRef.current = data;
  slicesFailedRef.current = slicesFailed;
  if (seenKey !== loadKey) {
    skipCacheRef.current = true;
    slicesOnlyRef.current = false;
    setSeenKey(loadKey);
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
      const cacheKey = dashCacheKey("core-slices:" + coreUrl, slicesUrl, demoOn);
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

      function faceError(raw: unknown) {
        const msg = raw == null ? "" : String(raw);
        if (customerError) {
          if (msg && msg !== customerError) console.error(raw);
          return customerError;
        }
        return msg || "Failed to fetch data";
      }

      function apply(d: any) {
        if (d && d.error) setError(faceError(d.error));
        else {
          if (!sliceError) setError(null);
          setFetchedAt(new Date().toISOString());
          setData(function (prev: any) {
            const next = mergeCoreSlices(prev, d);
            if (next && !next.error) {
              writeDashCache(cacheKey, "core-slices", coreUrl + "|" + slicesUrl, next, demoOn);
              setFromCache(false);
            }
            return next;
          });
        }
      }

      function fail(err: any) {
        if (err && err.name === "AbortError") return;
        setError(faceError(err && err.message ? err.message : "Failed to fetch data"));
        setLoading(false);
        setFilling(false);
      }

      function failSlices(msg: string, raw?: unknown) {
        sliceError = msg;
        logDashSliceError(raw == null ? msg : raw, msg);
        setSlicesFailed(true);
        setError(msg);
        setFilling(false);
      }

      function applySlices(d: any, status?: number) {
        if (ac.signal.aborted || coreFailed) return;
        const msg = dashSliceErrorMessage(d, null, status, customerError || DASH_SLICES_ERROR);
        if (msg) {
          failSlices(msg, d && d.error);
          return;
        }
        if (!coreApplied) {
          pendingSlices = d;
          return;
        }
        apply(d);
        setSlicesFailed(false);
        setFilling(false);
      }

      if (!slicesOnly) {
        fetch(coreUrl, { signal: ac.signal })
          .then(function (r) {
            return r.json();
          })
          .then(function (d) {
            if (ac.signal.aborted) return;
            if (d && d.error) {
              coreFailed = true;
              setError(faceError(d.error));
              setLoading(false);
              setFilling(false);
              return;
            }
            apply(d);
            coreApplied = true;
            setLoading(false);
            if (pendingSlices) {
              applySlices(pendingSlices);
              pendingSlices = null;
              setFilling(false);
            }
          })
          .catch(fail);
      }

      const delay = slicesOnly ? 0 : DASH_SLICES_START_DELAY_MS;
      const timer = setTimeout(function () {
        fetch(slicesUrl, { signal: ac.signal })
          .then(function (r) {
            return r.json().then(
              function (d) {
                return { status: r.status, body: d };
              },
              function () {
                return { status: r.status, body: { error: customerError || DASH_SLICES_ERROR } };
              }
            );
          })
          .then(function (got) {
            applySlices(got.body, got.status);
          })
          .catch(function (err) {
            const msg = dashSliceErrorMessage(null, err, undefined, customerError || DASH_SLICES_ERROR);
            if (!msg) return;
            failSlices(msg, err);
          });
      }, delay);

      return function () {
        clearTimeout(timer);
        ac.abort();
      };
    },
    [coreUrl, slicesUrl, retryNonce, customerError]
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
