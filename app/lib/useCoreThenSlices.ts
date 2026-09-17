"use client";

import { useEffect, useState } from "react";

export const DASH_SLICES_START_DELAY_MS = 250;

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

export function useCoreThenSlices(coreUrl: string, slicesUrl: string) {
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
      setData(null);

      let coreApplied = false;
      let coreFailed = false;
      let pendingSlices: any = null;

      function apply(d: any) {
        if (d && d.error) setError(d.error);
        else {
          setError(null);
          setData(function (prev: any) {
            return mergeCoreSlices(prev, d);
          });
        }
      }

      function fail(err: any) {
        if (err && err.name === "AbortError") return;
        setError(err && err.message ? err.message : "Failed to fetch data");
        setLoading(false);
        setFilling(false);
      }

      fetch(coreUrl, { signal: ac.signal })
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
          if (pendingSlices) {
            apply(pendingSlices);
            pendingSlices = null;
            setFilling(false);
          }
        })
        .catch(fail);

      const timer = setTimeout(function () {
        fetch(slicesUrl, { signal: ac.signal })
          .then(function (r) {
            return r.json();
          })
          .then(function (d) {
            if (ac.signal.aborted || coreFailed) return;
            if (d && d.error) {
              setFilling(false);
              return;
            }
            if (!coreApplied) {
              pendingSlices = d;
              return;
            }
            apply(d);
            setFilling(false);
          })
          .catch(function (err) {
            if (err && err.name === "AbortError") return;
            setFilling(false);
          });
      }, DASH_SLICES_START_DELAY_MS);

      return function () {
        clearTimeout(timer);
        ac.abort();
      };
    },
    [coreUrl, slicesUrl]
  );

  return { data: data, loading: loading, filling: filling, error: error };
}
