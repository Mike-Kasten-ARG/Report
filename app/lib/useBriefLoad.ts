"use client";

import { useEffect, useState } from "react";

export function withSkipNarrative(suffix: string) {
  if (!suffix) return "?skipNarrative=1";
  return suffix + (suffix.indexOf("skipNarrative=") >= 0 ? "" : "&skipNarrative=1");
}

export function progressiveBriefUrls(suffix: string) {
  const withSkip = withSkipNarrative(suffix);
  const join = withSkip.indexOf("?") >= 0 ? "&" : "?";
  const base = "/api/executive-overview" + withSkip;
  return {
    core: base + join + "core=1",
    slices: base + join + "slices=1",
  };
}

export function mergeBrief(prev: any, next: any) {
  if (!next) return prev;
  if (next.partial === "slices" && prev) {
    return Object.assign({}, prev, next, { partial: "full" });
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
      setFilling(false);

      function apply(d: any) {
        if (d && d.error) setError(d.error);
        else {
          setError(null);
          setData(function (prev: any) {
            return mergeBrief(prev, d);
          });
        }
      }

      function fail(err: any) {
        if (err && err.name === "AbortError") return;
        setError(err && err.message ? err.message : "Failed to fetch data");
        setLoading(false);
        setFilling(false);
      }

      const urls = progressiveBriefUrls(suffix);
      fetch(urls.core, { signal: ac.signal })
        .then(function (r) {
          return r.json();
        })
        .then(function (d) {
          if (ac.signal.aborted) return;
          apply(d);
          setLoading(false);
          setFilling(true);
          return fetch(urls.slices, { signal: ac.signal }).then(function (r) {
            return r.json();
          });
        })
        .then(function (d) {
          if (!d || ac.signal.aborted) return;
          apply(d);
          setFilling(false);
        })
        .catch(fail);

      return function () {
        ac.abort();
      };
    },
    [suffix]
  );

  return { data: data, loading: loading, filling: filling, error: error };
}
