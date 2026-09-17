"use client";

import { useEffect, useState } from "react";
import { mergeWarehouse, progressiveWarehouseUrls } from "./opsWarehouseMode";

export const WAREHOUSE_SLICES_START_DELAY_MS = 250;

export function useWarehouseLoad(suffix: string) {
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
      let slicesDone = false;

      function apply(d: any) {
        if (d && d.error) setError(d.error);
        else {
          setError(null);
          setData(function (prev: any) {
            return mergeWarehouse(prev, d);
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

      const urls = progressiveWarehouseUrls(suffix);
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
      }, WAREHOUSE_SLICES_START_DELAY_MS);

      return function () {
        clearTimeout(slicesTimer);
        ac.abort();
      };
    },
    [suffix]
  );

  return { data: data, loading: loading, filling: filling, error: error };
}
