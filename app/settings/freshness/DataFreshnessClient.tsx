"use client";

import { Fragment, useEffect, useState } from "react";
import { UiEmpty, UiError, UiLoading } from "../../components/UiStates";
import type { FreshnessStamp } from "../../lib/dataFreshness";
import {
  formatRowCount,
  formatRowDelta,
  healthBanner,
  isCrmInformDomainId,
  summarizeHealth,
  summarizeProduct,
  type ImportHealthStatus,
} from "../../lib/importHealth";
import {
  GL_RECON_POLICY_DISCLAIMER,
  IMPORT_HEALTH_API_PATH,
  IMPORT_HEALTH_UI_MOCK,
  isImportHealthUiPayload,
  type ImportHealthUiDomain,
  type ImportHealthUiPayload,
  type ImportHealthUiProduct,
  type ImportHealthUiProductState,
  type ImportHealthUiDollarRow,
  type ImportHealthUiDollarStatus,
  type ImportHealthUiReconCheck,
  type ImportHealthUiStatus,
} from "../../lib/importHealth/uiContract";

type StatusFilter = "all" | ImportHealthUiStatus;
type ReconFilter = "all" | ImportHealthUiReconCheck["status"];

function countByStatus(domains: ImportHealthUiDomain[]) {
  const counts: Record<string, number> = { all: 0 };
  for (let i = 0; i < domains.length; i++) {
    const listed = !domains[i].missing || domains[i].lastSuccess || (domains[i].tables && domains[i].tables.length);
    if (!listed) continue;
    counts.all += 1;
    counts[domains[i].status] = (counts[domains[i].status] || 0) + 1;
  }
  return counts;
}

function countReconByStatus(checks: ImportHealthUiReconCheck[]) {
  const counts: Record<string, number> = { all: checks.length };
  for (let i = 0; i < checks.length; i++) {
    counts[checks[i].status] = (counts[checks[i].status] || 0) + 1;
  }
  return counts;
}

function statusClass(
  status: ImportHealthUiStatus | ImportHealthUiProductState | ImportHealthUiReconCheck["status"] | ImportHealthUiDollarStatus | "ok"
) {
  if (status === "fresh" || status === "ok" || status === "reconciled") {
    return "bg-emerald-950/50 text-emerald-200 border-emerald-800/60";
  }
  if (status === "running") {
    return "bg-sky-950/50 text-sky-200 border-sky-800/60";
  }
  if (status === "queued" || status === "not_licensed" || status === "not_configured" || status === "incomplete") {
    return "bg-slate-800/70 text-slate-200 border-slate-600/60";
  }
  if (status === "stale" || status === "watch" || status === "review_required") {
    return "bg-amber-950/50 text-amber-200 border-amber-800/60";
  }
  if (status === "partial") {
    return "bg-orange-950/40 text-orange-200 border-orange-800/60";
  }
  return "bg-red-950/40 text-red-200 border-red-800/60";
}

function StatusPill({
  status,
  label,
}: {
  status: ImportHealthUiStatus | ImportHealthUiProductState | ImportHealthUiReconCheck["status"] | ImportHealthUiDollarStatus | "ok";
  label: string;
}) {
  return (
    <span
      className={"inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide " + statusClass(status)}
      data-testid={"import-health-pill-" + status}
    >
      {label}
    </span>
  );
}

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

function bannerClass(tone: string) {
  if (tone === "failed") return "text-red-200 bg-red-950/40 border-red-800/60";
  if (tone === "partial") return "text-orange-200 bg-orange-950/40 border-orange-800/60";
  if (tone === "running") return "text-sky-200 bg-sky-950/40 border-sky-800/60";
  if (tone === "queued") return "text-slate-200 bg-slate-900/60 border-slate-600/60";
  if (tone === "ok") return "text-emerald-200 bg-emerald-950/30 border-emerald-800/50";
  return "text-amber-200 bg-amber-950/40 border-amber-800/60";
}

function ProductCard({ product }: { product: ImportHealthUiProduct }) {
  return (
    <div
      className="bg-m-card/60 rounded-lg p-4 border border-m-border"
      data-testid={product.id === "crm" ? "import-health-product-crm" : "import-health-product-bi"}
    >
      <div className="flex items-start justify-between gap-2 mb-1.5">
        <p className="text-[11px] font-medium uppercase tracking-wider text-m-text-muted">{product.label}</p>
        <StatusPill status={product.status} label={product.summary || summarizeProduct(product.status)} />
      </div>
      {product.note ? <p className="text-xs text-m-text-muted leading-relaxed">{product.note}</p> : null}
    </div>
  );
}

function dollarLabel(status: ImportHealthUiDollarStatus, rowId?: string) {
  if (rowId === "gl-debits-credits") {
    if (status === "reconciled") return "RECONCILED";
    if (status === "review_required" || status === "diff") return "REVIEW REQUIRED";
    if (status === "failed") return "FAILED";
    return "INCOMPLETE";
  }
  if (status === "reconciled") return "Reconciled";
  if (status === "diff") return "Diff";
  if (status === "skipped") return "Skipped";
  return "Missing";
}

function reconLabel(status: ImportHealthUiReconCheck["status"]) {
  if (status === "ok") return "OK";
  if (status === "watch") return "Watch";
  if (status === "gap") return "Gap";
  if (status === "skipped") return "Skipped";
  return "Missing";
}

function sampleLine(check: ImportHealthUiReconCheck) {
  if (!check.samples || !check.samples.length) return null;
  const bits: string[] = [];
  for (let i = 0; i < check.samples.length; i++) {
    const sample = check.samples[i];
    let line = sample.key;
    if (sample.customer) line += " · " + sample.customer;
    if (sample.salesman) line += " · " + sample.salesman;
    bits.push(line);
  }
  return bits.join("; ");
}

export default function DataFreshnessClient() {
  const [data, setData] = useState<ImportHealthUiPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [usingMock, setUsingMock] = useState(false);
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [reconFilter, setReconFilter] = useState<ReconFilter>("all");
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(function () {
    const ac = new AbortController();
    setLoading(true);
    setError("");
    setUsingMock(false);
    fetch(IMPORT_HEALTH_API_PATH, { signal: ac.signal })
      .then(function (res) {
        return res.json().then(function (body) {
          return { ok: res.ok, body: body };
        });
      })
      .then(function (result) {
        if (ac.signal.aborted) return;
        if (result.ok && isImportHealthUiPayload(result.body)) {
          setUsingMock(!!result.body.mock);
          setData(result.body);
          return;
        }
        setUsingMock(true);
        setData(IMPORT_HEALTH_UI_MOCK);
      })
      .catch(function (e: unknown) {
        if (e && (e as { name?: string }).name === "AbortError") return;
        setUsingMock(true);
        setData(IMPORT_HEALTH_UI_MOCK);
        setError("");
      })
      .finally(function () {
        if (!ac.signal.aborted) setLoading(false);
      });
    return function () {
      ac.abort();
    };
  }, [reloadTick]);

  if (loading) return <UiLoading label="Loading import health" />;
  if (error) {
    return (
      <div>
        <UiError error={error} />
        <button
          type="button"
          className="mt-3 text-sm text-sky-200 underline underline-offset-2"
          onClick={function () {
            setReloadTick(function (n) {
              return n + 1;
            });
          }}
        >
          Retry import health
        </button>
      </div>
    );
  }
  if (!data) return <UiError error="No freshness data returned" />;

  const overall = data.overall;
  const overallStatus: ImportHealthStatus = data.overallStatus || (data.stale ? "stale" : "fresh");
  const banner = healthBanner(overallStatus);
  const products = data.products;
  const domains = Array.isArray(data.domains) ? data.domains : [];
  const visible: ImportHealthUiDomain[] = [];
  for (let i = 0; i < domains.length; i++) {
    if (isCrmInformDomainId(domains[i].id) && products && products.crm && !products.crm.activated) {
      continue;
    }
    if (!domains[i].missing || domains[i].lastSuccess || (domains[i].tables && domains[i].tables.length)) {
      if (filter === "all" || domains[i].status === filter) visible.push(domains[i]);
    }
  }
  const filters: StatusFilter[] = ["all", "fresh", "stale", "partial", "failed", "running", "queued"];
  const domainCounts = countByStatus(domains);
  const errors = Array.isArray(data.errors) ? data.errors : [];
  const recon = data.recon;
  const allChecks = recon && Array.isArray(recon.checks) ? recon.checks : [];
  const reconCounts = countReconByStatus(allChecks);
  const reconFilters: ReconFilter[] = ["all", "ok", "watch", "gap", "missing", "skipped"];
  const checks: ImportHealthUiReconCheck[] = [];
  for (let i = 0; i < allChecks.length; i++) {
    if (reconFilter === "all" || allChecks[i].status === reconFilter) checks.push(allChecks[i]);
  }
  const dollarRecon = data.dollarRecon;
  const dollarRows: ImportHealthUiDollarRow[] = dollarRecon && Array.isArray(dollarRecon.rows) ? dollarRecon.rows : [];

  return (
    <div>
      {usingMock || data.mock ? (
        <div
          className="mb-4 text-sm border rounded-lg px-4 py-3 text-sky-100 bg-sky-950/40 border-sky-800/60"
          role="status"
          data-testid="import-health-mock-banner"
        >
          <p>
            Showing sample import-health data so coaches can review this page before the live extract
            API lands. Live stamps replace this when GET {IMPORT_HEALTH_API_PATH} succeeds.
          </p>
          <button
            type="button"
            className="mt-2 text-sm text-sky-200 underline underline-offset-2"
            onClick={function () {
              setReloadTick(function (n) {
                return n + 1;
              });
            }}
          >
            Retry live import health
          </button>
        </div>
      ) : null}
      <p className={"mb-4 text-sm border rounded-lg px-4 py-3 " + bannerClass(banner.tone)} role="status">
        <span className="font-semibold">{summarizeHealth(overallStatus)}. </span>
        {banner.text}
      </p>

      {products && products.bi && products.crm ? (
        <div className="grid gap-4 sm:grid-cols-2 mb-6" data-testid="import-health-products">
          <ProductCard product={products.bi} />
          <ProductCard product={products.crm} />
        </div>
      ) : null}

      <div className="bg-m-card rounded-xl p-4 sm:p-5 border border-m-border mb-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
          <p className="text-[11px] font-medium uppercase tracking-wider text-m-text-muted">
            Inform NTE last updated
            {data.tenantLabel ? " · " + data.tenantLabel : ""}
          </p>
          <StatusPill status={overallStatus} label={summarizeHealth(overallStatus)} />
        </div>
        <StampBlock stamp={overall} empty="No extract timestamp found on Neon." />
        <p className="text-xs text-m-text-muted mt-3 leading-relaxed">{data.sourceSummary}</p>
        {data.snapshotNote ? <p className="text-xs text-m-text-muted mt-2 leading-relaxed">{data.snapshotNote}</p> : null}
        <p className="text-[11px] text-m-text-muted mt-2">
          Fresh if last success, load, or max data timestamp is less than{" "}
          {data.thresholds && data.thresholds.lastSuccessHours ? data.thresholds.lastSuccessHours : data.staleHours || 24}{" "}
          hours old (America/New_York). Calendar book-through alone is not Fresh. Stale if that clock is older, or a job
          stays running longer than{" "}
          {data.thresholds && data.thresholds.runningHours ? data.thresholds.runningHours : data.runningStaleHours || 3} hours.
          {data.jobState && data.jobState !== "unknown" ? " Extract log: " + data.jobState + "." : ""}
        </p>
        {data.lastFail && (data.lastFail.summary || data.lastFail.source) ? (
          <p className="text-xs text-red-200/90 mt-2" data-testid="import-health-last-fail">
            Last fail{data.lastFail.iso ? " · " + data.lastFail.iso : ""}: {data.lastFail.summary || "failed"}
            {data.lastFail.source ? " · " + data.lastFail.source : ""}
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2 mb-4" role="tablist" aria-label="Filter domains by status">
        {filters.map(function (id) {
          if (id !== "all" && !domainCounts[id]) return null;
          const active = filter === id;
          return (
            <button
              key={id}
              type="button"
              onClick={function () {
                setFilter(id);
              }}
              className={
                "rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide " +
                (active ? "bg-white/10 text-white border-white/30" : "text-m-text-muted border-m-border hover:text-white")
              }
            >
              {id === "all" ? "All" : summarizeHealth(id)}
              {domainCounts[id] != null ? " · " + domainCounts[id] : ""}
            </button>
          );
        })}
      </div>

      {errors.length ? (
        <div className="bg-red-950/20 border border-red-800/50 rounded-xl p-4 sm:p-5 mb-6" data-testid="import-health-errors">
          <p className="text-[11px] font-medium uppercase tracking-wider text-red-200 mb-2">Error summary</p>
          <ul className="space-y-2">
            {errors.map(function (row, idx) {
              return (
                <li key={row.source + idx} className="text-sm text-red-100/90">
                  <span className="font-medium">{row.summary}</span>
                  <span className="text-red-200/70"> · {row.source}</span>
                  {row.detail ? <p className="text-xs text-red-200/80 mt-0.5">{row.detail}</p> : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {visible.length ? (
        <div className="grid gap-4 sm:grid-cols-2 mb-8">
          {visible.map(function (domain) {
            return (
              <div key={domain.id} className="bg-m-card/60 rounded-lg p-4 border border-m-border">
                <div className="flex items-start justify-between gap-2 mb-1.5">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-m-text-muted">{domain.label}</p>
                  <StatusPill status={domain.status} label={summarizeHealth(domain.status)} />
                </div>
                <StampBlock stamp={domain.lastSuccess} empty="No timestamp for this domain." />
                {domain.asOf ? (
                  <p className="text-xs text-m-text-muted mt-3">Latest books: {domain.asOf.nyLabel}</p>
                ) : null}
                {domain.tables && domain.tables.length ? (
                  <ul className="mt-3 space-y-1">
                    {domain.tables.map(function (table) {
                      return (
                        <li key={table.table} className="text-xs text-m-text-muted font-mono flex justify-between gap-2">
                          <span className="truncate">{table.present ? table.table : table.table + " (missing)"}</span>
                          <span className="whitespace-nowrap text-white/80">
                            {table.present ? formatRowCount(table.rows) : "—"}
                            {table.delta != null ? " · " + formatRowDelta(table.delta) : ""}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
                {domain.note ? <p className="text-xs text-m-text-muted mt-2 leading-relaxed">{domain.note}</p> : null}
              </div>
            );
          })}
        </div>
      ) : (
        <UiEmpty>
          <p className="text-sm text-m-text-muted">
            {filter === "all"
              ? "No Inform NTE domain tables were found on Neon for this tenant."
              : "No domains match this status filter."}
          </p>
        </UiEmpty>
      )}

      <div className="mb-2">
        <p className="text-xs uppercase tracking-wide text-m-text-muted mb-1">Reconciliation</p>
        <h2 className="text-lg font-semibold text-white mb-1">Expected vs landed</h2>
        <p className="text-sm text-m-text-muted mb-4">
          Read-only checks of Inform table presence and key coverage. No warehouse columns are changed. Customer
          and salesman names in samples follow Demo Mode.
        </p>
        {recon && recon.summary ? <p className="text-sm text-m-text-muted mb-4">{recon.summary}</p> : null}
        <div className="flex flex-wrap gap-2 mb-4" role="tablist" aria-label="Filter reconciliation checks">
          {reconFilters.map(function (id) {
            if (id !== "all" && !reconCounts[id]) return null;
            const active = reconFilter === id;
            return (
              <button
                key={id}
                type="button"
                onClick={function () {
                  setReconFilter(id);
                }}
                className={
                  "rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide " +
                  (active ? "bg-white/10 text-white border-white/30" : "text-m-text-muted border-m-border hover:text-white")
                }
              >
                {id === "all" ? "All" : reconLabel(id)}
                {reconCounts[id] != null ? " · " + reconCounts[id] : ""}
              </button>
            );
          })}
        </div>
      </div>

      {checks.length ? (
        <div className="overflow-x-auto border border-m-border rounded-xl">
          <table className="w-full text-sm">
            <thead className="bg-m-card text-left text-[11px] uppercase tracking-wider text-m-text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Check</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium">Expected</th>
                <th className="px-3 py-2 font-medium">Landed</th>
                <th className="px-3 py-2 font-medium">Gap</th>
              </tr>
            </thead>
            <tbody>
              {checks.map(function (check) {
                const samples = sampleLine(check);
                return (
                  <tr key={check.id} className="border-t border-m-border/70 align-top">
                    <td className="px-3 py-2.5 text-white">
                      {check.label}
                      {check.note ? <p className="text-xs text-m-text-muted mt-1 leading-relaxed">{check.note}</p> : null}
                      {samples ? <p className="text-xs text-m-text-muted mt-1 font-mono">{samples}</p> : null}
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusPill status={check.status} label={reconLabel(check.status)} />
                    </td>
                    <td className="px-3 py-2.5 text-m-text-muted">{check.expected}</td>
                    <td className="px-3 py-2.5 text-m-text-muted">{check.landed}</td>
                    <td className="px-3 py-2.5 text-m-text-muted">{check.gapLabel}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <UiEmpty>
          <p className="text-sm text-m-text-muted">
            {allChecks.length && reconFilter !== "all"
              ? "No reconciliation checks match this status filter."
              : "No reconciliation checks ran for this tenant."}
          </p>
        </UiEmpty>
      )}

      <div className="mt-10 mb-2">
        <p className="text-xs uppercase tracking-wide text-m-text-muted mb-1">Dollar control totals</p>
        <h2 className="text-lg font-semibold text-white mb-1">ERP vs Ask Mike</h2>
        <p className="text-sm text-m-text-muted mb-4">
          Header / extract control totals versus the dollars Ask Mike BI actually rolls up. Dollar metrics
          reconcile at exact $0. GL books are RECONCILED within 0.1% — over that is REVIEW REQUIRED.
          Reconciled rows show the status only; a difference amount appears when review is required.
        </p>
        {dollarRecon && dollarRecon.summary ? <p className="text-sm text-m-text-muted mb-4">{dollarRecon.summary}</p> : null}
      </div>

      {dollarRows.length ? (
        <div className="overflow-x-auto border border-m-border rounded-xl" data-testid="import-health-dollar-recon">
          <table className="w-full text-sm">
            <thead className="bg-m-card text-left text-[11px] uppercase tracking-wider text-m-text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Metric</th>
                <th className="px-3 py-2 font-medium">ERP</th>
                <th className="px-3 py-2 font-medium">Ask Mike</th>
                <th className="px-3 py-2 font-medium">Difference</th>
                <th className="px-3 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {dollarRows.map(function (row) {
                return (
                  <Fragment key={row.id}>
                    <tr className="border-t border-m-border/70 align-top" data-testid={"import-health-dollar-" + row.id}>
                      <td className="px-3 py-2.5 text-white">
                        {row.label}
                        {row.note ? <p className="text-xs text-m-text-muted mt-1 leading-relaxed">{row.note}</p> : null}
                        {row.erpSource || row.askMikeSource ? (
                          <p className="text-[11px] text-m-text-muted/80 mt-1 font-mono leading-relaxed">
                            {row.erpSource}
                            {row.erpSource && row.askMikeSource ? " → " : ""}
                            {row.askMikeSource}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-3 py-2.5 text-white tabular-nums whitespace-nowrap">{row.erpLabel}</td>
                      <td className="px-3 py-2.5 text-white tabular-nums whitespace-nowrap">{row.askMikeLabel}</td>
                      <td className="px-3 py-2.5 text-m-text-muted tabular-nums whitespace-nowrap">
                        {row.status === "reconciled" ? "—" : row.diffLabel}
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusPill status={row.status} label={dollarLabel(row.status, row.id)} />
                      </td>
                    </tr>
                    {row.id === "gl-debits-credits" ? (
                      <tr className="border-t border-m-border/40" data-testid="gl-recon-policy-disclaimer-row">
                        <td colSpan={5} className="px-3 pb-3 pt-1">
                          <p className="text-xs text-m-text-muted leading-relaxed" data-testid="gl-recon-policy-disclaimer">
                            {GL_RECON_POLICY_DISCLAIMER}
                          </p>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <UiEmpty>
          <p className="text-sm text-m-text-muted">No dollar control totals ran for this tenant.</p>
        </UiEmpty>
      )}
    </div>
  );
}
