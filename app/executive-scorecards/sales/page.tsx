"use client";
// @ts-nocheck

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { compactMoney } from "../../components/OpenOrderControls";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";
import { querySuffix } from "../../lib/auth/tenantFilter";
import {
  SALES_SCORE_METRICS,
  loadSalesScoreWeights,
  salesScoreWeightsQuery,
  type SalesScoreMetricId,
  type SalesScoreWeights,
} from "../../lib/salesScorecard";
import ExportButtons from "../../components/ExportButtons";
import { ScorecardDigIn } from "../../components/ScorecardDigInDrawer";
import { MomDelta, ScoreLookbackToggle, ScoreTrendBlock, lookbackCopy, loadScoreLookback, saveScoreLookback } from "../../components/ScoreTrend";
import { WhyDownChip } from "../../components/WhyDownChip";
import { whyDownContextFromFilters } from "../../lib/bi/whyDown";
import { overlaySalesmanName } from "../../lib/demo/overlay";
import { useDemoMode } from "../../lib/demo/useDemoMode";
import { buildSalesDigIn, emptyDigIn } from "../../lib/scorecardDigIn";

function formatValue(id: SalesScoreMetricId, value: number | null) {
  if (value == null) return "—";
  if (id === "sales" || id === "gp" || id === "avgInvoice") return compactMoney(value);
  if (id === "gpPct") return value.toFixed(1) + "%";
  return Math.round(value).toLocaleString("en-US");
}

function formatYoy(id: SalesScoreMetricId, yoyPct: number | null) {
  if (yoyPct == null) return "—";
  const sign = yoyPct > 0 ? "+" : "";
  if (id === "gpPct") return sign + yoyPct.toFixed(1) + " pts";
  return sign + yoyPct.toFixed(1) + "%";
}

function ScoreRing({ score, letter }: { score: number; letter: string }) {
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
      <text x="70" y="62" textAnchor="middle" fill="#ffffff" fontSize="32" fontWeight="700">
        {letter}
      </text>
      <text x="70" y="86" textAnchor="middle" fill="#9e8fb8" fontSize="12">
        {score.toFixed(1)} / 100
      </text>
    </svg>
  );
}

export default function SalesScorecardPage() {
  const query = useInvoiceQuery();
  const demo = useDemoMode();
  const salesmanLabel = query.salesman
    ? demo.enabled
      ? overlaySalesmanName(query.salesman)
      : query.salesman
    : "All salesmen";
  const [weights, setWeights] = useState<SalesScoreWeights | null>(null);
  const [lookback, setLookback] = useState<1 | 6>(6);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function sync() {
      setWeights(loadSalesScoreWeights());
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

  const weightQs = weights ? salesScoreWeightsQuery(weights) : "";
  const suffix = useMemo(() => {
    const params = new URLSearchParams();
    if (query.year) params.set("year", query.year);
    if (query.month) params.set("month", query.month);
    if (query.salesman) params.set("salesman", query.salesman);
    if (query.branch) params.set("branch", query.branch);
    if (weightQs) {
      const parts = weightQs.split("&");
      for (let i = 0; i < parts.length; i++) {
        const pair = parts[i].split("=");
        if (pair[0]) params.set(decodeURIComponent(pair[0]), decodeURIComponent(pair[1] || ""));
      }
    }
    return querySuffix(params, query.tenantId);
  }, [query.year, query.month, query.salesman, query.branch, query.tenantId, weightQs]);

  const sliderHref = useMemo(() => {
    const params = new URLSearchParams();
    if (query.year) params.set("year", query.year);
    if (query.month) params.set("month", query.month);
    if (query.salesman) params.set("salesman", query.salesman);
    if (query.branch) params.set("branch", query.branch);
    const qs = params.toString();
    return "/executive-scorecard-sliders/sales" + (qs ? "?" + qs : "");
  }, [query.year, query.month, query.salesman, query.branch]);

  const salespersonHref = useMemo(() => {
    const params = new URLSearchParams();
    if (query.year) params.set("year", query.year);
    if (query.month) params.set("month", query.month);
    if (query.salesman) params.set("salesperson", query.salesman);
    if (query.branch) params.set("branch", query.branch);
    const qs = params.toString();
    return "/executive-scorecards/salesperson" + (qs ? "?" + qs : "");
  }, [query.year, query.month, query.salesman, query.branch]);

  useEffect(() => {
    if (!weights) return;
    setLoading(true);
    setError(null);
    fetch("/api/sales-scorecard" + suffix)
      .then((r) => r.json())
      .then((d) => {
        if (d?.error) setError(d.error);
        else setData(d);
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
        <h1 className="text-2xl font-bold text-white mb-6">Sales Scorecard</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const mix = (data && data.weights) || weights;
  const metrics = (data && data.metrics) || {};
  const score = Number(data?.score) || 0;
  const grade = data?.grade || "—";
  const digIn = buildSalesDigIn(
    data,
    { year: query.year, month: query.month, salesman: query.salesman, branch: query.branch, productLine: query.productLine, priceGroup: query.priceGroup },
    lookbackCopy(data, lookback)
  );

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-white">Sales Scorecard</h1>
          <p className="text-sm text-m-text-muted mt-1 max-w-3xl">
            CEO-level grade of how sales is doing versus last year. Sidebar filters set the book
            (year, month, salesman, branch). Each metric is scored against the same span last year,
            then weighted by the Sales Scorecard Slider. To rank one rep against other salespeople,
            use the{" "}
            <Link href={salespersonHref} className="text-m-accent hover:text-white underline-offset-2 hover:underline">
              Salesperson Scorecard
            </Link>
            .
          </p>
          <p className="text-xs text-m-text-muted mt-1">
            {(query.year ? query.year : "This year") +
              (query.month ? " · month " + query.month : " YTD") +
              " · " +
              salesmanLabel +
              (query.branch ? " · branch " + query.branch : " · All branches") +
              (data?.vsLabel ? " · vs " + data.vsLabel : "")}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <ScorecardDigIn
            model={
              digIn ||
              emptyDigIn("Sales", {
                year: query.year,
                month: query.month,
                salesman: query.salesman,
                branch: query.branch,
              })
            }
          />
          <ExportButtons path="/api/sales-scorecard" suffix={suffix} csvLabel="Export CSV" />
          <Link
            href={sliderHref}
            className="px-3 py-1.5 rounded border border-m-border text-sm text-m-text-muted hover:text-white hover:border-m-accent/50"
          >
            Edit slider mix
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-6">
        <div className="xl:col-span-4 bg-m-card rounded-lg border border-m-border p-5 flex flex-col items-center justify-center">
          <p className="text-sm text-m-text-muted mb-1">Overall grade</p>
          <ScoreRing score={score} letter={grade} />
          <p className="text-sm text-white mt-2">{data?.gradeLabel || ""}</p>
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
              { year: query.year, month: query.month, salesman: query.salesman, branch: query.branch },
              {
                label: "Sales score",
                current: data && data.score != null ? Number(data.score) : undefined,
                prior:
                  lookback === 1
                    ? data && data.mom
                      ? data.mom.priorScore
                      : undefined
                    : data && data.six
                      ? data.six.priorScore
                      : undefined,
                delta: lookbackCopy(data, lookback).delta,
              }
            )}
          />
          <ScorecardDigIn
            className="mt-4"
            model={
              digIn ||
              emptyDigIn("Sales", {
                year: query.year,
                month: query.month,
                salesman: query.salesman,
                branch: query.branch,
              })
            }
          />
          <p className="text-xs text-m-text-muted mt-1">
            {data?.ytdStart || "—"} → {data?.ytdEnd || "—"} vs {data?.lytdStart || "—"} →{" "}
            {data?.lytdEnd || "—"}
          </p>
          {lookbackCopy(data, lookback).hint ? (
            <p className="text-[11px] text-m-text-muted mt-1 text-center max-w-sm">{lookbackCopy(data, lookback).hint}</p>
          ) : null}
        </div>
        <div className="xl:col-span-8 bg-m-card rounded-lg border border-m-border p-5">
          <div className="flex items-center justify-between mb-2">
            <p className="text-sm text-m-text-muted">Slider mix</p>
            <p className="text-sm text-white">100%</p>
          </div>
          <div className="flex h-3 rounded overflow-hidden bg-m-dark border border-m-border mb-3">
            {SALES_SCORE_METRICS.map((metric) => (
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
            {SALES_SCORE_METRICS.map((metric) => {
              const row = metrics[metric.id];
              const width = row ? row.contribution : 0;
              return (
                <div
                  key={metric.id}
                  title={metric.short + " " + width.toFixed(1) + " pts"}
                  style={{ width: width + "%", background: metric.color, opacity: 0.85 }}
                />
              );
            })}
          </div>
          <p className="text-xs text-m-text-muted mb-3">
            Top bar is the slider weights. Bottom bar is how those weights became this {score.toFixed(1)}{" "}
            / {grade} grade versus last year.
          </p>
          <p className="text-sm text-white font-mono break-words">
            Score ={" "}
            {SALES_SCORE_METRICS.map((metric, index) => {
              const row = metrics[metric.id];
              return (
                <span key={metric.id}>
                  {index > 0 ? " + " : ""}
                  {row && row.score != null ? Number(row.score).toFixed(0) : "—"}×
                  {(row ? row.effectiveWeight : 0).toFixed(0)}%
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
        {SALES_SCORE_METRICS.map((metric) => {
          const row = metrics[metric.id];
          const metricScore = row && row.score != null ? row.score : 0;
          const has = row && !row.missing;
          return (
            <div key={metric.id} className="bg-m-card rounded-lg border border-m-border p-4">
              <div className="flex flex-wrap items-start justify-between gap-3 mb-2">
                <div>
                  <p className="text-white font-medium">{metric.name}</p>
                  <p className="text-xs text-m-text-muted mt-0.5">{metric.source}</p>
                </div>
                <p className="text-lg font-semibold text-white">
                  {has ? metricScore.toFixed(1) : "—"}
                  <span className="text-sm font-medium text-m-text-muted ml-1">/ 100</span>
                </p>
              </div>
              <div className="h-2 rounded bg-m-dark border border-m-border overflow-hidden mb-3">
                <div
                  className="h-full"
                  style={{ width: has ? metricScore + "%" : "0%", background: metric.color }}
                />
              </div>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-sm">
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-m-text-muted">This year</p>
                  <p className="text-white">{formatValue(metric.id, row ? row.current : null)}</p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Last year</p>
                  <p className="text-white">{formatValue(metric.id, row ? row.previous : null)}</p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-m-text-muted">vs last year</p>
                  <p className="text-white">{formatYoy(metric.id, row ? row.yoyPct : null)}</p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Slider weight</p>
                  <p className="text-white">{row ? row.weight : 0}%</p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Points</p>
                  <p className="text-white">{has ? Number(row.contribution).toFixed(1) : "—"}</p>
                </div>
              </div>
              <p className="text-xs text-m-text-muted mt-2">
                {has
                  ? "Metric score " +
                    Number(row.score).toFixed(1) +
                    " × " +
                    Number(row.effectiveWeight).toFixed(1) +
                    "% = " +
                    Number(row.contribution).toFixed(1) +
                    " points. 50 is even with last year."
                  : "No " +
                    metric.short.toLowerCase() +
                    " in this filter. That slider weight was redistributed."}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
