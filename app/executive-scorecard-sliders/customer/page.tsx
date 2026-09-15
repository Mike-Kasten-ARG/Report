"use client";

import { useEffect, useMemo, useState } from "react";
import { ScorecardDigIn } from "../../components/ScorecardDigInDrawer";
import {
  CUSTOMER_SCORE_METRICS,
  DEFAULT_CUSTOMER_SCORE_WEIGHTS,
  customerCompositeScore,
  customerScoreWeightsQuery,
  emptyCustomerScoreLocks,
  loadCustomerScoreWeights,
  saveCustomerScoreWeights,
  setCustomerScoreWeight,
  sumWeights,
  type CustomerScoreMetricId,
  type CustomerScoreWeights,
} from "../../lib/customerScorecard";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";
import { buildCustomerDigIn, emptyDigIn, scorecardApiSuffix } from "../../lib/scorecardDigIn";

const EXAMPLE_PERCENTILES: CustomerScoreWeights = {
  sales: 82,
  gpPct: 64,
  growth: 41,
  onTime: 91,
  conversion: 58,
};

export default function CustomerScorecardSliderPage() {
  const query = useInvoiceQuery();
  const [weights, setWeights] = useState<CustomerScoreWeights>(DEFAULT_CUSTOMER_SCORE_WEIGHTS);
  const [locked, setLocked] = useState(emptyCustomerScoreLocks);
  const [ready, setReady] = useState(false);
  const [live, setLive] = useState<any>(null);

  useEffect(() => {
    setWeights(loadCustomerScoreWeights());
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    saveCustomerScoreWeights(weights);
  }, [ready, weights]);

  const total = sumWeights(weights);
  const exampleScore = useMemo(
    () => customerCompositeScore(EXAMPLE_PERCENTILES, weights),
    [weights]
  );
  const filters = {
    year: query.year,
    month: query.month,
    salesman: query.salesman,
    branch: query.branch,
  };
  const weightQs = customerScoreWeightsQuery(weights);
  const suffix = scorecardApiSuffix(filters, weightQs);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    fetch("/api/customer-scorecard" + suffix)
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

  const digIn = buildCustomerDigIn(live, filters) || emptyDigIn("Customer", filters);

  function changeWeight(id: CustomerScoreMetricId, value: number) {
    setWeights((current) => setCustomerScoreWeight(current, id, value, locked));
  }

  function toggleLock(id: CustomerScoreMetricId) {
    setLocked((current) => {
      const next = emptyCustomerScoreLocks();
      for (let i = 0; i < CUSTOMER_SCORE_METRICS.length; i++) {
        const metricId = CUSTOMER_SCORE_METRICS[i].id;
        next[metricId] = current[metricId];
      }
      next[id] = !current[id];
      return next;
    });
  }

  function resetEqual() {
    setLocked(emptyCustomerScoreLocks());
    setWeights({
      sales: DEFAULT_CUSTOMER_SCORE_WEIGHTS.sales,
      gpPct: DEFAULT_CUSTOMER_SCORE_WEIGHTS.gpPct,
      growth: DEFAULT_CUSTOMER_SCORE_WEIGHTS.growth,
      onTime: DEFAULT_CUSTOMER_SCORE_WEIGHTS.onTime,
      conversion: DEFAULT_CUSTOMER_SCORE_WEIGHTS.conversion,
    });
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <div>
          <h1 className="text-2xl font-bold text-white">Customer Scorecard Slider</h1>
          <p className="text-sm text-m-text-muted mt-1 max-w-3xl">
            Set how much each statistic counts toward a customer&apos;s 0–100 score. Weights always
            add to 100%. The Customer Scorecard will rank each customer on these five measures,
            scale each one 0–100 versus peers, then apply this mix.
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
          {CUSTOMER_SCORE_METRICS.map((metric) => (
            <div
              key={metric.id}
              title={metric.name + " " + weights[metric.id] + "%"}
              style={{
                width: weights[metric.id] + "%",
                background: metric.color,
              }}
            />
          ))}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3">
          {CUSTOMER_SCORE_METRICS.map((metric) => (
            <span key={metric.id} className="text-xs text-m-text-muted inline-flex items-center gap-1.5">
              <span className="inline-block w-2 h-2 rounded-sm" style={{ background: metric.color }} />
              {metric.short} {weights[metric.id]}%
            </span>
          ))}
        </div>
      </div>

      <div className="space-y-4 mb-8">
        {CUSTOMER_SCORE_METRICS.map((metric) => (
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
        <h2 className="text-lg font-semibold text-white mb-1">How a customer scores to 100%</h2>
        <p className="text-sm text-m-text-muted mb-4">
          On the Customer Scorecard, each statistic is ranked 0–100 against other customers. This
          mix then produces one score:
        </p>
        <p className="text-sm text-white font-mono mb-4 break-words">
          Score ={" "}
          {CUSTOMER_SCORE_METRICS.map((metric, index) => (
            <span key={metric.id}>
              {index > 0 ? " + " : ""}
              {(weights[metric.id] / 100).toFixed(2)}×{metric.short}
            </span>
          ))}
        </p>
        <p className="text-xs uppercase tracking-wide text-m-text-muted mb-2">
          Example account (peer percentile)
        </p>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
          {CUSTOMER_SCORE_METRICS.map((metric) => (
            <div key={metric.id} className="bg-m-dark rounded border border-m-border p-3">
              <p className="text-xs text-m-text-muted">{metric.short}</p>
              <p className="text-lg font-semibold text-white">{EXAMPLE_PERCENTILES[metric.id]}</p>
              <p className="text-[11px] text-m-text-muted">
                × {weights[metric.id]}% ={" "}
                {((EXAMPLE_PERCENTILES[metric.id] * weights[metric.id]) / 100).toFixed(1)}
              </p>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <p className="text-2xl font-bold text-white">
            Composite {exampleScore}
            <span className="text-sm font-medium text-m-text-muted ml-2">/ 100</span>
          </p>
          <ScorecardDigIn model={digIn} />
        </div>
      </div>
    </div>
  );
}
