"use client";

import { useEffect, useState } from "react";
import { demoCacheFlag } from "../format/dashCache";
import { PUBLIC_UI_ERROR_MESSAGE } from "../http/publicErrorMessage";
import { MIKES_360_CACHE_KIND, readListCache, writeListCache } from "../format/listCache";

export function entitySelectedOn360Url(url: string) {
  if (url.indexOf("/mikes-360/customer") >= 0) return /[?&]customer=/.test(url);
  if (url.indexOf("/mikes-360/vendor") >= 0) return /[?&]vendor=/.test(url);
  if (url.indexOf("/mikes-360/salesman") >= 0) return /[?&]salesman=/.test(url);
  if (url.indexOf("/mikes-360/product-line") >= 0) {
    const match = url.match(/[?&]productLine=([^&]*)/);
    if (!match) return false;
    let value = match[1] || "";
    try {
      value = decodeURIComponent(value);
    } catch {
      /* keep raw */
    }
    value = value.trim();
    return value.length > 0 && value !== "all" && value.indexOf(",") < 0;
  }
  // Do not treat leftover productLine= as a SKU pick. Match /product not /product-line.
  if (/\/mikes-360\/product(\?|$)/.test(url)) return /[?&](?:product|prod)=/.test(url);
  return false;
}

export function progressive360Urls(url: string) {
  if (!entitySelectedOn360Url(url)) return { core: "", slices: "" };
  const join = url.indexOf("?") >= 0 ? "&" : "?";
  return { core: url + join + "core=1", slices: url + join + "slices=1" };
}

function keepLists(prev: any, next: any) {
  const out = Object.assign({}, next);
  if (!prev) return out;
  if (Array.isArray(prev.customers) && (!next.customers || next.customers.length < prev.customers.length)) {
    out.customers = prev.customers;
  }
  if (Array.isArray(prev.vendors) && (!next.vendors || next.vendors.length < prev.vendors.length)) {
    out.vendors = prev.vendors;
  }
  if (Array.isArray(prev.salesmen) && (!next.salesmen || next.salesmen.length < prev.salesmen.length)) {
    out.salesmen = prev.salesmen;
  }
  if (Array.isArray(prev.products) && (!next.products || next.products.length < prev.products.length)) {
    out.products = prev.products;
  }
  if (Array.isArray(prev.productLines) && (!next.productLines || next.productLines.length < prev.productLines.length)) {
    out.productLines = prev.productLines;
  }
  return out;
}

function panelRecentCount(panel: any): number {
  if (!panel) return 0;
  const data = panel.data && typeof panel.data === "object" ? panel.data : panel;
  const recent = data && data.recent;
  return Array.isArray(recent) ? recent.length : 0;
}

/** Core payloads ship empty quote/order/invoice lists; keep the previous table until slices arrive. */
function keepCachedSlicePanels(prev: any, next: any) {
  if (!prev || !next) return next;
  const keys = ["quotes", "orders", "invoices", "ar", "returns"];
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (panelRecentCount(next[key]) === 0 && panelRecentCount(prev[key]) > 0) {
      next[key] = prev[key];
    }
  }
  if ((!Array.isArray(next.sources) || !next.sources.length) && Array.isArray(prev.sources) && prev.sources.length) {
    next.sources = prev.sources;
  }
  return next;
}

/** Core marks purchasing and AP pending. Keep a settled panel until slices replace it. */
function keepSettledPanels(prev: any, next: any) {
  if (!prev || !next) return next;
  const keys = ["purchasing", "ap"];
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const incoming = next[key];
    const prior = prev[key];
    const incomingPending = !incoming || incoming.pending || !incoming.data;
    const priorReady = prior && prior.data && !prior.pending;
    if (incomingPending && priorReady) next[key] = prior;
  }
  return next;
}

const SALES_BUNDLE = ["sales", "scorecard", "digIn", "mikeBrief", "mikeSource", "identity", "hrefs", "sources"];

export function merge360(prev: any, next: any) {
  if (!next) return prev;
  if (next.partial === "slices" && prev) {
    const patch = Object.assign({}, next);
    for (let i = 0; i < SALES_BUNDLE.length; i++) delete patch[SALES_BUNDLE[i]];
    return keepLists(prev, Object.assign({}, prev, patch, { partial: prev.partial === "core" ? "full" : prev.partial || "full" }));
  }
  if (next.partial === "core" && prev) {
    return keepSettledPanels(prev, keepCachedSlicePanels(prev, keepLists(prev, next)));
  }
  return keepLists(prev, next);
}

/** Top-level `error`, or chooser `errors[]` when the 360 never got an identity/list. */
export function errorFrom360Payload(d: any): string | null {
  if (!d || typeof d !== "object") return null;
  if (d.error) return String(d.error);
  if (!Array.isArray(d.errors) || !d.errors.length) return null;
  if (d.identity || d.partial) return null;
  const hasChooserRows =
    (Array.isArray(d.customers) && d.customers.length > 0) ||
    (Array.isArray(d.vendors) && d.vendors.length > 0) ||
    (Array.isArray(d.salesmen) && d.salesmen.length > 0) ||
    (Array.isArray(d.products) && d.products.length > 0) ||
    (Array.isArray(d.productLines) && d.productLines.length > 0);
  if (hasChooserRows) return null;
  return String(d.errors[0] || "");
}

export function is360Body(d: any) {
  if (!d || typeof d !== "object") return false;
  return !!(
    d.identity ||
    d.partial ||
    Object.prototype.hasOwnProperty.call(d, "customers") ||
    Object.prototype.hasOwnProperty.call(d, "vendors") ||
    Object.prototype.hasOwnProperty.call(d, "salesmen") ||
    Object.prototype.hasOwnProperty.call(d, "products") ||
    Object.prototype.hasOwnProperty.call(d, "productLines") ||
    d.selectedCustomer ||
    d.selectedVendor ||
    d.selectedProduct ||
    d.selectedProductLine ||
    d.selectedSalesman
  );
}

export type Live360Trust = {
  fromCache: boolean;
  cachedAt: string | null;
  fetchedAt: string | null;
  error: string | null;
};

export type Live360Apply = Live360Trust & {
  data: any;
  writeCache: boolean;
};

function next360Error(payload: any, prevError: string | null): string | null {
  const payloadError = errorFrom360Payload(payload);
  if (payload && payload.partial === "slices") {
    return payloadError || prevError;
  }
  if (payloadError) return payloadError;
  return null;
}

function canCommit360Cache(payload: any, merged: any): boolean {
  if (!merged || typeof merged !== "object") return false;
  if (!payload || payload.partial === "core") return false;
  if (merged.partial === "core" || merged.partial === "slices") return false;
  if (errorFrom360Payload(payload) || errorFrom360Payload(merged)) return false;
  if (merged.scorecardLoad === "error" || merged.salesLoad === "error") return false;
  return true;
}

/** Core never clears the cached badge or rewrites sessionStorage. Slices success does both. */
export function apply360Fetch(prev: any, payload: any, trust: Live360Trust, now: string): Live360Apply {
  const error = next360Error(payload, trust.error);
  if (!is360Body(payload)) {
    return {
      data: prev,
      fromCache: trust.fromCache,
      cachedAt: trust.cachedAt,
      fetchedAt: trust.fetchedAt,
      error: error,
      writeCache: false,
    };
  }
  const data = merge360(prev, payload);
  if (!canCommit360Cache(payload, data)) {
    return {
      data: data,
      fromCache: trust.fromCache,
      cachedAt: trust.cachedAt,
      fetchedAt: trust.fetchedAt,
      error: error,
      writeCache: false,
    };
  }
  return {
    data: data,
    fromCache: false,
    cachedAt: trust.cachedAt,
    fetchedAt: now,
    error: error,
    writeCache: true,
  };
}

export function fail360Fetch(trust: Live360Trust, err: any): Live360Trust {
  if (err && err.name === "AbortError") return trust;
  return {
    fromCache: trust.fromCache,
    cachedAt: trust.cachedAt,
    fetchedAt: trust.fetchedAt,
    error: PUBLIC_UI_ERROR_MESSAGE,
  };
}

export function use360Load(url: string) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [filling, setFilling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(
    function () {
      if (!url) {
        setLoading(false);
        setFilling(false);
        setError(null);
        setData(null);
        setFromCache(false);
        setCachedAt(null);
        setFetchedAt(null);
        return;
      }
      const ac = new AbortController();
      const demoOn = demoCacheFlag();
      const cached = readListCache<any>(MIKES_360_CACHE_KIND, url, demoOn);
      setError(null);
      let latest: any = null;
      let trust: Live360Trust = { fromCache: false, cachedAt: null, fetchedAt: null, error: null };
      if (cached && cached.data && is360Body(cached.data)) {
        latest = cached.data;
        trust = { fromCache: true, cachedAt: cached.cachedAt, fetchedAt: null, error: null };
        setData(cached.data);
        setFromCache(true);
        setCachedAt(cached.cachedAt);
        setFetchedAt(null);
        setLoading(false);
        setFilling(true);
      } else {
        setFromCache(false);
        setCachedAt(null);
        setFetchedAt(null);
        setData(function (prev: any) {
          if (!prev) return null;
          return {
            customers: prev.customers || [],
            vendors: prev.vendors || [],
            salesmen: prev.salesmen || [],
            products: prev.products || [],
            productLines: prev.productLines || [],
          };
        });
        setLoading(true);
        setFilling(true);
      }

      function apply(d: any) {
        const result = apply360Fetch(latest, d, trust, new Date().toISOString());
        trust = {
          fromCache: result.fromCache,
          cachedAt: result.cachedAt,
          fetchedAt: result.fetchedAt,
          error: result.error,
        };
        if (is360Body(d)) {
          latest = result.data;
          setData(latest);
        }
        setFromCache(trust.fromCache);
        setCachedAt(trust.cachedAt);
        setFetchedAt(trust.fetchedAt);
        setError(trust.error);
        if (result.writeCache && latest) {
          writeListCache(MIKES_360_CACHE_KIND, url, latest, demoOn);
        }
      }

      function fail(err: any) {
        if (err && err.name === "AbortError") return;
        trust = fail360Fetch(trust, err);
        setFromCache(trust.fromCache);
        setCachedAt(trust.cachedAt);
        setFetchedAt(trust.fetchedAt);
        setError(trust.error);
        setLoading(false);
        setFilling(false);
      }

      const progressive = progressive360Urls(url);
      if (progressive.core) {
        fetch(progressive.core, { signal: ac.signal })
          .then(function (r) {
            return r.json();
          })
          .then(function (d) {
            if (ac.signal.aborted) return;
            apply(d);
            setLoading(false);
            return fetch(progressive.slices, { signal: ac.signal }).then(function (r) {
              return r.json();
            });
          })
          .then(function (d) {
            if (ac.signal.aborted) return;
            if (d) apply(d);
            setFilling(false);
          })
          .catch(fail);
      } else {
        fetch(url, { signal: ac.signal })
          .then(function (r) {
            return r.json();
          })
          .then(function (d) {
            if (ac.signal.aborted) return;
            apply(d);
            setLoading(false);
            setFilling(false);
          })
          .catch(fail);
      }

      return function () {
        ac.abort();
      };
    },
    [url, retryNonce]
  );

  return {
    data: data,
    loading: loading,
    filling: filling,
    error: error,
    fromCache: fromCache,
    cachedAt: cachedAt,
    fetchedAt: fetchedAt,
    retry: function () {
      setRetryNonce(function (n) {
        return n + 1;
      });
    },
  };
}

export function withSkipNarrative(suffix: string) {
  if (!suffix) return "?skipNarrative=1";
  return suffix + (suffix.indexOf("skipNarrative=") >= 0 ? "" : "&skipNarrative=1");
}
