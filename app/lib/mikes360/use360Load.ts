"use client";

import { useEffect, useState } from "react";

export function use360Load(url: string) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(
    function () {
      const ac = new AbortController();
      setLoading(true);
      setError(null);
      fetch(url, { signal: ac.signal })
        .then(function (r) {
          return r.json();
        })
        .then(function (d) {
          if (d && d.error) setError(d.error);
          else setData(d);
          setLoading(false);
        })
        .catch(function (err) {
          if (err && err.name === "AbortError") return;
          setError(err && err.message ? err.message : "Failed to fetch data");
          setLoading(false);
        });
      return function () {
        ac.abort();
      };
    },
    [url]
  );

  return { data: data, loading: loading, error: error };
}

export function withSkipNarrative(suffix: string) {
  if (!suffix) return "?skipNarrative=1";
  return suffix + (suffix.indexOf("skipNarrative=") >= 0 ? "" : "&skipNarrative=1");
}
