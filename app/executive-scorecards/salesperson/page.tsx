"use client";
// @ts-nocheck

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import SalespersonChooser from "../../components/SalespersonChooser";
import { compactMoney } from "../../components/OpenOrderControls";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";
import { querySuffix } from "../../lib/auth/tenantFilter";
import {
  SALESPERSON_SCORE_METRICS,
  loadSalespersonScoreWeights,
  salespersonScoreWeightsQuery,
  type SalespersonScoreMetricId,
  type SalespersonScoreWeights,
} from "../../lib/salespersonScorecard";
import ExportButtons from "../../components/ExportButtons";
import { ScorecardDigIn } from "../../components/ScorecardDigInDrawer";
import { MomDelta, ScoreLookbackToggle, ScoreTrendBlock, lookbackCopy, loadScoreLookback, saveScoreLookback } from "../../components/ScoreTrend";
import { WhyDownChip } from "../../components/WhyDownChip";
import { whyDownContextFromFilters } from "../../lib/bi/whyDown";
import { buildSalespersonDigIn, emptyDigIn } from "../../lib/scorecardDigIn";

function formatRaw(id: SalespersonScoreMetricId, raw: number | null, extra?: { growthPct?: number | null }) {
  if (raw == null) return "—";
  if (id === "sales" || id === "gp") return compactMoney(raw);
  if (id === "gpPct") return raw.toFixed(1) + "%";
  if (id === "growth") {
    if (extra && extra.growthPct != null) {
      const sign = extra.growthPct > 0 ? "+" : "";
      return sign + extra.growthPct.toFixed(1) + "%";
    }
    return compactMoney(raw);
  }
  return Math.round(raw).toLocaleString("en-US");
}

function ScoreRing({ score }: { score: number }) {
  const r = 54;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, score)) / 100;
  const dash = c * pct;
  const rest = c - dash;
  return (
    <svg viewBox="0 0 140 140" className="w-40 h-40">
      <circle cx="70" cy="70" r={r} fill="none" stroke="#2d2240" strokeWidth="12" />
      <circle
        cx="70"
        cy="70"
        r={r}
        fill="none"
        stroke="#c2185b"
        strokeWidth="12"
        strokeDasharray={dash + " " + rest}
        strokeLinecap="round"
        transform="rotate(-90 70 70)"
      />
      <text x="70" y="66" textAnchor="middle" fill="#ffffff" fontSize="28" fontWeight="700">
        {score.toFixed(1)}
      </text>
      <text x="70" y="88" textAnchor="middle" fill="#9e8fb8" fontSize="12">
        / 100
      </text>
    </svg>
  );
}

export default function SalespersonScorecardPage() {
  const query = useInvoiceQuery();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [weights, setWeights] = useState<SalespersonScoreWeights | null>(null);
  const [lookback, setLookback] = useState<1 | 6>(6);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const salesperson = searchParams.get("salesperson") || "";

  const setSalesperson = useCallback(
    (next: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (!next) params.delete("salesperson");
      else params.set("salesperson", next);
      const qs = params.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
  );

  useEffect(() => {
    function sync() {
      setWeights(loadSalespersonScoreWeights());
      setLookback(loadScoreLookback());
    }
    sync();
    window.addEventListener("focus", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("focus", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const weightQs = weights ? salespersonScoreWeightsQuery(weights) : "";
  const suffix = useMemo(() => {
    const params = new URLSearchParams();
    if (query.year) params.set("year", query.year);
    if (query.month) params.set("month", query.month);
    if (query.branch) params.set("branch", query.branch);
    if (salesperson) params.set("salesperson", salesperson);
    else if (query.salesman) params.set("salesperson", query.salesman);
    if (weightQs) {
      const parts = weightQs.split("&");
      for (let i = 0; i < parts.length; i++) {
        const pair = parts[i].split("=");
        if (pair[0]) params.set(decodeURIComponent(pair[0]), decodeURIComponent(pair[1] || ""));
      }
    }
    return querySuffix(params, query.tenantId);
  }, [query.year, query.month, query.salesman, query.branch, query.tenantId, salesperson, weightQs]);

  const sliderHref = useMemo(() => {
    const params = new URLSearchParams();
    if (query.year) params.set("year", query.year);
    if (query.month) params.set("month", query.month);
    if (query.salesman) params.set("salesman", query.salesman);
    if (query.branch) params.set("branch", query.branch);
    if (salesperson) params.set("salesperson", salesperson);
    const qs = params.toString();
    return "/executive-scorecard-sliders/salesperson" + (qs ? "?" + qs : "");
  }, [query.year, query.month, query.salesman, query.branch, salesperson]);

  useEffect(() => {
    if (!weights) return;
    setLoading(true);
    setError(null);
    fetch("/api/salesperson-scorecard" + suffix)
      .then((r) => r.json())
      .then((d) => {
        if (d?.error) setError(d.error);
        else {
          setData(d);
          if (!salesperson && d?.selected?.salesman) {
            setSalesperson(d.selected.salesman);
          }
        }
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message || "Failed to fetch data");
        setLoading(false);
      });
  }, [suffix, weights]);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-m-accent"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Salesperson Scorecard</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const selected = data?.selected;
  const mix = (data && data.weights) || weights;
  const metrics = (selected && selected.metrics) || {};
  const peerCount = Number(data?.peers) || 0;
  const digIn = buildSalespersonDigIn(
    data,
    {
      year: query.year,
      month: query.month,
      salesman: selected?.salesman || query.salesman,
      branch: query.branch,
      productLine: query.productLine,
      priceGroup: query.priceGroup,
    },
    lookbackCopy(data, lookback)
  );

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <div>
          <h1 className="text-2xl font-bold text-white">Salesperson Scorecard</h1>
          <p className="text-sm text-m-text-muted mt-1 max-w-3xl">
            Score uses the sidebar year, month, and branch filters and the Salesperson Scorecard Slider mix.
            Each statistic is ranked 0–100 against other salespeople in this tenant, then weighted to one overall
            score. The Sales Scorecard remains the company-book YoY grade.
          </p>
          <p className="text-xs text-m-text-muted mt-1">
            {(query.year ? query.year : "Last 3 years") +
              (query.month ? " · month " + query.month : "") +
              (query.branch ? " · branch " + query.branch : " · All branches") +
              (query.productLine ? " · line " + query.productLine : "") +
              (query.priceGroup ? " · price group " + query.priceGroup : "")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <ScorecardDigIn
            model={
              digIn ||
              emptyDigIn("Salesperson", {
                year: query.year,
                month: query.month,
                salesman: selected?.salesman || query.salesman,
                branch: query.branch,
                productLine: query.productLine,
                priceGroup: query.priceGroup,
              })
            }
          />
          <ExportButtons path="/api/salesperson-scorecard" suffix={suffix} csvLabel="Export CSV" />
          <Link
            href={sliderHref}
            className="inline-flex items-center justify-center min-h-11 px-3 py-1.5 rounded border border-m-border text-sm text-m-text-muted hover:text-white hover:border-m-accent/50"
          >
            Edit slider mix
          </Link>
        </div>
      </div>

      <div className="mb-6">
        <SalespersonChooser
          salespeople={data?.salespeople || []}
          value={selected?.salesman || salesperson}
          onChange={setSalesperson}
        />
      </div>

      {!selected ? (
        <p className="text-m-text-muted">No salespeople in this filter.</p>
      ) : (
        <>
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-6">
            <div className="xl:col-span-4 bg-m-card rounded-lg border border-m-border p-5 flex flex-col items-center justify-center">
              <p className="text-sm text-m-text-muted mb-1 truncate max-w-full">{selected.name}</p>
              <ScoreRing score={Number(selected.score) || 0} />
              <p className="text-xs text-m-text-muted mt-2">
                Rank {selected.rank} of {peerCount}
                {data?.vsLabel ? " · Growth vs " + data.vsLabel : ""}
              </p>
              <div className="mt-3">
                <ScoreLookbackToggle
                  value={lookback}
                  onChange={(v) => {
                    setLookback(v);
                    saveScoreLookback(v);
                  }}
                />
              </div>
              <MomDelta delta={lookbackCopy(data, lookback).delta} label={lookbackCopy(data, lookback).label} />
              <WhyDownChip
                context={whyDownContextFromFilters(
                  "scorecard",
                  "scorecard",
                  "mom",
                  {
                    year: query.year,
                    month: query.month,
                    salesman: selected && selected.salesman,
                    branch: query.branch,
                    productLine: query.productLine,
                    priceGroup: query.priceGroup,
                  },
                  {
                    label: (selected && selected.name ? selected.name + " score" : "Salesperson score"),
                    delta: lookbackCopy(data, lookback).delta,
                    entityKind: "salesman",
                    entityId: selected && selected.salesman,
                    entityName: selected && selected.name,
                  }
                )}
              />
              <ScorecardDigIn
                className="mt-4"
                model={
                  digIn ||
                  emptyDigIn("Salesperson", {
                    year: query.year,
                    month: query.month,
                    salesman: selected.salesman,
                    branch: query.branch,
                    productLine: query.productLine,
                    priceGroup: query.priceGroup,
                  })
                }
              />
              {lookbackCopy(data, lookback).hint ? (
                <p className="text-[11px] text-m-text-muted mt-1 text-center max-w-sm">
                  {lookbackCopy(data, lookback).hint}
                </p>
              ) : null}
            </div>
            <div className="xl:col-span-8 bg-m-card rounded-lg border border-m-border p-5">
              <div className="flex items-center justify-between mb-2">
                <p className="text-sm text-m-text-muted">Slider mix</p>
                <p className="text-sm text-white">100%</p>
              </div>
              <div className="flex h-3 rounded overflow-hidden bg-m-dark border border-m-border mb-3">
                {SALESPERSON_SCORE_METRICS.map((metric) => (
                  <div
                    key={metric.id}
                    title={metric.name + " " + (mix ? mix[metric.id] : 0) + "%"}
                    style={{
                      width: (mix ? mix[metric.id] : 0) + "%",
                      background: metric.color,
                    }}
                  />
                ))}
              </div>
              <div className="flex h-3 rounded overflow-hidden bg-m-dark border border-m-border mb-3">
                {SALESPERSON_SCORE_METRICS.map((metric) => {
                  const row = metrics[metric.id];
                  const width = row ? row.contribution : 0;
                  return (
                    <div
                      key={metric.id}
                      title={metric.short + " " + width.toFixed(1) + " pts"}
                      style={{
                        width: width + "%",
                        background: metric.color,
                        opacity: 0.85,
                      }}
                    />
                  );
                })}
              </div>
              <p className="text-xs text-m-text-muted mb-3">
                Top bar is the slider weights. Bottom bar is how those weights turned into this
                salesperson&apos;s {Number(selected.score).toFixed(1)} points.
              </p>
              <p className="text-sm text-white font-mono break-words">
                Score ={" "}
                {SALESPERSON_SCORE_METRICS.map((metric, index) => {
                  const row = metrics[metric.id];
                  return (
                    <span key={metric.id}>
                      {index > 0 ? " + " : ""}
                      {(row ? row.percentile : 0) == null ? "—" : Number(row.percentile).toFixed(0)}
                      ×{(row ? row.effectiveWeight : 0).toFixed(0)}%
                    </span>
                  );
                })}
              </p>
              <div className="mt-4 pt-4 border-t border-m-border">
                <ScoreTrendBlock
                  points={data?.trend || []}
                  lookback={lookback}
                  subtitle={lookbackCopy(data, lookback).subtitle}
                />
              </div>
            </div>
          </div>

          <div className="space-y-3">
            {SALESPERSON_SCORE_METRICS.map((metric) => {
              const row = metrics[metric.id];
              const percentile = row && row.percentile != null ? row.percentile : 0;
              const has = row && !row.missing;
              return (
                <div key={metric.id} className="bg-m-card rounded-lg border border-m-border p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 mb-2">
                    <div>
                      <p className="text-white font-medium">{metric.name}</p>
                      <p className="text-xs text-m-text-muted mt-0.5">{metric.source}</p>
                    </div>
                    <p className="text-lg font-semibold text-white">
                      {has ? percentile.toFixed(1) : "—"}
                      <span className="text-sm font-medium text-m-text-muted ml-1">/ 100</span>
                    </p>
                  </div>
                  <div className="h-2 rounded bg-m-dark border border-m-border overflow-hidden mb-3">
                    <div
                      className="h-full"
                      style={{
                        width: has ? percentile + "%" : "0%",
                        background: metric.color,
                      }}
                    />
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Raw</p>
                      <p className="text-white">
                        {formatRaw(metric.id, row ? row.raw : null, { growthPct: selected.growthPct })}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Slider weight</p>
                      <p className="text-white">{row ? row.weight : 0}%</p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Effective weight</p>
                      <p className="text-white">{row ? row.effectiveWeight : 0}%</p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Points</p>
                      <p className="text-white">{has ? Number(row.contribution).toFixed(1) : "—"}</p>
                    </div>
                  </div>
                  <p className="text-xs text-m-text-muted mt-2">
                    {has
                      ? "Peer percentile vs " +
                        (row.peers || 0) +
                        " salespeople. " +
                        Number(row.percentile).toFixed(1) +
                        " × " +
                        Number(row.effectiveWeight).toFixed(1) +
                        "% = " +
                        Number(row.contribution).toFixed(1) +
                        " points."
                      : "No " +
                        metric.short.toLowerCase() +
                        " in this filter. That slider weight was redistributed to the other statistics."}
                  </p>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
