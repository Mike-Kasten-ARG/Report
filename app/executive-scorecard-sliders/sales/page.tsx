"use client";
// @ts-nocheck

import { useEffect, useMemo, useState } from "react";
import { ScorecardDigIn } from "../../components/ScorecardDigInDrawer";
import {
  DEFAULT_SALES_SCORE_WEIGHTS,
  SALES_SCORE_METRICS,
  emptySalesScoreLocks,
  loadSalesScoreWeights,
  salesCompositeScore,
  salesLetterGrade,
  salesScoreWeightsQuery,
  saveSalesScoreWeights,
  setSalesScoreWeight,
  sumSalesWeights,
  type SalesScoreMetricId,
  type SalesScoreWeights,
} from "../../lib/salesScorecard";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";
import { buildSalesDigIn, emptyDigIn, scorecardApiSuffix } from "../../lib/scorecardDigIn";

const EXAMPLE_SCORES: SalesScoreWeights = {
  sales: 70,
  gp: 62,
  gpPct: 55,
  customers: 58,
  avgInvoice: 65,
};

export default function SalesScorecardSliderPage() {
  const query = useInvoiceQuery();
  const [weights, setWeights] = useState<SalesScoreWeights>(DEFAULT_SALES_SCORE_WEIGHTS);
  const [locked, setLocked] = useState(emptySalesScoreLocks);
  const [ready, setReady] = useState(false);
  const [live, setLive] = useState(null);

  useEffect(() => {
    setWeights(loadSalesScoreWeights());
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    saveSalesScoreWeights(weights);
  }, [ready, weights]);

  const total = sumSalesWeights(weights);
  const exampleScore = useMemo(() => salesCompositeScore(EXAMPLE_SCORES, weights), [weights]);
  const exampleGrade = salesLetterGrade(exampleScore);
  const filters = {
    year: query.year,
    month: query.month,
    salesman: query.salesman,
    branch: query.branch,
  };
  const weightQs = salesScoreWeightsQuery(weights);
  const suffix = scorecardApiSuffix(filters, weightQs);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    fetch("/api/sales-scorecard" + suffix)
      .then(function (r) {
        return r.json();
      })
      .then(function (d) {
        if (!cancelled) setLive(d && d.error ? null : d);
      })
      .catch(function () {
        if (!cancelled) setLive(null);
      });
    return function () {
      cancelled = true;
    };
  }, [ready, suffix]);

  const digIn = buildSalesDigIn(live, filters) || emptyDigIn("Sales", filters);

  function changeWeight(id: SalesScoreMetricId, value: number) {
    setWeights((current) => setSalesScoreWeight(current, id, value, locked));
  }

  function toggleLock(id: SalesScoreMetricId) {
    setLocked((current) => {
      const next = emptySalesScoreLocks();
      for (let i = 0; i < SALES_SCORE_METRICS.length; i++) {
        const metricId = SALES_SCORE_METRICS[i].id;
        next[metricId] = current[metricId];
      }
      next[id] = !current[id];
      return next;
    });
  }

  function resetEqual() {
    setLocked(emptySalesScoreLocks());
    setWeights({
      sales: DEFAULT_SALES_SCORE_WEIGHTS.sales,
      gp: DEFAULT_SALES_SCORE_WEIGHTS.gp,
      gpPct: DEFAULT_SALES_SCORE_WEIGHTS.gpPct,
      customers: DEFAULT_SALES_SCORE_WEIGHTS.customers,
      avgInvoice: DEFAULT_SALES_SCORE_WEIGHTS.avgInvoice,
    });
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <div>
          <h1 className="text-2xl font-bold text-white">Sales Scorecard Slider</h1>
          <p className="text-sm text-m-text-muted mt-1 max-w-3xl">
            Set how much each statistic counts toward the CEO sales grade versus last year. Weights
            always add to 100%. Each metric is scored 0–100 from this year vs the same span last
            year (50 = even, 100 = +20% or better, 0 = −20% or worse; GP% uses ±2 points).
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <ScorecardDigIn model={digIn} />
          <button
            type="button"
            onClick={resetEqual}
            className="px-3 py-1.5 rounded border border-m-border text-sm text-m-text-muted hover:text-white hover:border-m-accent/50"
          >
            Reset to 20% each
          </button>
        </div>
      </div>

      <div className="bg-m-card rounded-lg border border-m-border p-4 mb-6">
        <div className="flex items-center justify-between mb-2">
          <p className="text-sm text-m-text-muted">Scoring mix</p>
          <p className={`text-sm font-medium ${total === 100 ? "text-white" : "text-red-400"}`}>
            {total}% of 100%
          </p>
        </div>
        <div className="flex h-3 rounded overflow-hidden bg-m-dark border border-m-border">
          {SALES_SCORE_METRICS.map((metric) => (
            <div
              key={metric.id}
              title={metric.name + " " + weights[metric.id] + "%"}
              style={{ width: weights[metric.id] + "%", background: metric.color }}
            />
          ))}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3">
          {SALES_SCORE_METRICS.map((metric) => (
            <span key={metric.id} className="text-xs text-m-text-muted inline-flex items-center gap-1.5">
              <span className="inline-block w-2 h-2 rounded-sm" style={{ background: metric.color }} />
              {metric.short} {weights[metric.id]}%
            </span>
          ))}
        </div>
      </div>

      <div className="space-y-4 mb-8">
        {SALES_SCORE_METRICS.map((metric) => (
          <div key={metric.id} className="bg-m-card rounded-lg border border-m-border p-5">
            <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
              <div className="min-w-0">
                <p className="text-white font-medium">{metric.name}</p>
                <p className="text-sm text-m-text-muted mt-1">{metric.why}</p>
                <p className="text-[11px] text-m-text-muted mt-1">{metric.source}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => toggleLock(metric.id)}
                  className={`px-2 py-1 rounded text-xs border ${
                    locked[metric.id]
                      ? "border-m-accent text-white"
                      : "border-m-border text-m-text-muted hover:text-white"
                  }`}
                  title={locked[metric.id] ? "Unlock this weight" : "Lock this weight"}
                >
                  {locked[metric.id] ? "Locked" : "Lock"}
                </button>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={weights[metric.id]}
                  disabled={locked[metric.id]}
                  onChange={(e) => {
                    if (e.target.value === "") return;
                    changeWeight(metric.id, Number(e.target.value));
                  }}
                  className="w-16 bg-m-dark border border-m-border rounded px-2 py-1 text-sm text-white text-right focus:outline-none focus:border-[#c2185b]"
                  aria-label={metric.name + " weight"}
                />
                <span className="text-sm text-white w-5">%</span>
              </div>
            </div>
            <input
              type="range"
              className="score-slider"
              min={0}
              max={100}
              step={1}
              value={weights[metric.id]}
              disabled={locked[metric.id]}
              onChange={(e) => changeWeight(metric.id, Number(e.target.value))}
              style={{ color: metric.color, accentColor: metric.color }}
              aria-label={metric.name + " slider"}
            />
          </div>
        ))}
      </div>

      <div className="bg-m-card rounded-lg border border-m-border p-5">
        <h2 className="text-lg font-semibold text-white mb-1">How the sales grade is built</h2>
        <p className="text-sm text-m-text-muted mb-4">
          The Sales Scorecard scores the whole book (with sidebar filters) versus last year, then
          applies this mix:
        </p>
        <p className="text-sm text-white font-mono mb-4 break-words">
          Score ={" "}
          {SALES_SCORE_METRICS.map((metric, index) => (
            <span key={metric.id}>
              {index > 0 ? " + " : ""}
              {(weights[metric.id] / 100).toFixed(2)}×{metric.short}
            </span>
          ))}
        </p>
        <p className="text-xs uppercase tracking-wide text-m-text-muted mb-2">
          Example book (metric scores vs last year)
        </p>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
          {SALES_SCORE_METRICS.map((metric) => (
            <div key={metric.id} className="bg-m-dark rounded border border-m-border p-3">
              <p className="text-xs text-m-text-muted">{metric.short}</p>
              <p className="text-lg font-semibold text-white">{EXAMPLE_SCORES[metric.id]}</p>
              <p className="text-[11px] text-m-text-muted">
                × {weights[metric.id]}% ={" "}
                {((EXAMPLE_SCORES[metric.id] * weights[metric.id]) / 100).toFixed(1)}
              </p>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <p className="text-2xl font-bold text-white">
            Grade {exampleGrade.letter}
            <span className="text-sm font-medium text-m-text-muted ml-2">
              {exampleScore} / 100 · {exampleGrade.label}
            </span>
          </p>
          <ScorecardDigIn model={digIn} />
        </div>
      </div>
    </div>
  );
}
