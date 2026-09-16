"use client";

import { useEffect, useState } from "react";
import { UiError, UiLoading } from "../../components/UiStates";
import type { FreshnessDomainRow, FreshnessReport, FreshnessStamp } from "../../lib/dataFreshness";

type FreshnessPayload = FreshnessReport & {
  tenantLabel?: string;
  error?: string;
};

function StampBlock({ stamp, empty }: { stamp: FreshnessStamp | null; empty: string }) {
  if (!stamp || !stamp.iso) {
    return <p className="text-sm text-m-text-muted">{empty}</p>;
  }
  return (
    <>
      <p className="text-lg sm:text-xl font-semibold tracking-tight text-white break-words">{stamp.nyLabel}</p>
      {stamp.relative ? <p className="text-sm text-m-text-muted mt-1">{stamp.relative}</p> : null}
      <p className="text-[11px] text-m-text-muted/80 mt-2 break-all font-mono">{stamp.source}</p>
    </>
  );
}

export default function DataFreshnessClient() {
  const [data, setData] = useState<FreshnessPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(function () {
    const ac = new AbortController();
    setLoading(true);
    setError("");
    fetch("/api/settings/freshness", { signal: ac.signal })
      .then(function (res) {
        return res.json().then(function (body) {
          return { ok: res.ok, body: body as FreshnessPayload };
        });
      })
      .then(function (result) {
        if (ac.signal.aborted) return;
        if (!result.ok) throw new Error(result.body.error || "Failed to load data freshness");
        setData(result.body);
      })
      .catch(function (e: unknown) {
        if (e && (e as { name?: string }).name === "AbortError") return;
        setError(e && (e as { message?: string }).message ? String((e as { message: string }).message) : "Failed to load data freshness");
      })
      .finally(function () {
        if (!ac.signal.aborted) setLoading(false);
      });
    return function () {
      ac.abort();
    };
  }, []);

  if (loading) return <UiLoading label="Loading data freshness" />;
  if (error) return <UiError error={error} />;
  if (!data) return <UiError error="No freshness data returned" />;

  const overall = data.overall;
  const domains = Array.isArray(data.domains) ? data.domains : [];
  const visible: FreshnessDomainRow[] = [];
  for (let i = 0; i < domains.length; i++) {
    if (!domains[i].missing || domains[i].stamp) visible.push(domains[i]);
  }

  return (
    <div>
      {data.stale ? (
        <p className="mb-4 text-sm text-amber-200 bg-amber-950/40 border border-amber-800/60 rounded-lg px-4 py-3" role="status">
          Last extract load is older than a typical overnight sync. Confirm tonight&apos;s Inform NTE job
          finished before trusting live dashboards.
        </p>
      ) : null}

      <div className="bg-m-card rounded-xl p-4 sm:p-5 border border-m-border mb-6">
        <p className="text-[11px] font-medium uppercase tracking-wider text-m-text-muted mb-1.5">
          Inform NTE last updated
          {data.tenantLabel ? " · " + data.tenantLabel : ""}
        </p>
        <StampBlock stamp={overall} empty="No extract timestamp found on Neon." />
        <p className="text-xs text-m-text-muted mt-3 leading-relaxed">{data.sourceSummary}</p>
      </div>

      {visible.length ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {visible.map(function (domain) {
            return (
              <div key={domain.id} className="bg-m-card/60 rounded-lg p-4 border border-m-border">
                <p className="text-[11px] font-medium uppercase tracking-wider text-m-text-muted mb-1.5">
                  {domain.label}
                </p>
                <StampBlock stamp={domain.stamp} empty="No timestamp for this domain." />
                {domain.asOf ? (
                  <p className="text-xs text-m-text-muted mt-3">Latest books: {domain.asOf.nyLabel}</p>
                ) : null}
                {domain.note ? <p className="text-xs text-m-text-muted mt-2 leading-relaxed">{domain.note}</p> : null}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-sm text-m-text-muted">No Inform NTE domain tables were found on Neon for this tenant.</p>
      )}
    </div>
  );
}
