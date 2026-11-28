"use client";

import { marginTone, type PricingSettings } from "../../../lib/service/pricing";
import { formatHours, formatMoney, formatTaxRate, type EstimateOptionDto } from "../../../lib/service/dView";

export default function TotalsPanel({
  option,
  settings,
  locked,
  onDiscount,
}: {
  option: EstimateOptionDto | null;
  settings: PricingSettings;
  locked?: boolean;
  onDiscount?: (pct: number) => void;
}) {
  if (!option) {
    return <aside className="rounded-xl border border-m-border bg-m-card p-4 text-sm text-m-text-muted">Select an option.</aside>;
  }
  const t = option.totals;
  const showCost = Object.prototype.hasOwnProperty.call(t, "cost");
  const tone = showCost ? marginTone(t.margin, settings.targetMargin) : "good";
  const bar = showCost ? Math.max(0, Math.min(100, t.margin * 100)) : 0;
  return (
    <aside className="rounded-xl border border-m-border bg-m-card p-4">
      <p className="font-semibold">{option.name}</p>
      <dl className="mt-3 space-y-2 text-sm">
        <div className="flex justify-between">
          <dt className="text-m-text-muted">Subtotal</dt>
          <dd className="tabular-nums">{formatMoney(t.subtotal)}</dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-m-text-muted">Discount</dt>
          <dd className="flex items-center gap-1">
            <input
              type="number"
              min={0}
              max={50}
              disabled={locked}
              value={option.discountPct}
              onChange={function (event) {
                if (onDiscount) onDiscount(Number(event.target.value));
              }}
              className="w-16 rounded border border-m-border bg-m-dark px-2 py-1 text-right tabular-nums"
            />
            <span className="text-m-text-muted">%</span>
            <span className="tabular-nums">-{formatMoney(t.discount)}</span>
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-m-text-muted">Tax ({formatTaxRate(settings.taxRate)} on materials)</dt>
          <dd className="tabular-nums">{formatMoney(t.tax)}</dd>
        </div>
        <div className="flex justify-between border-t border-m-border pt-2 text-base font-semibold">
          <dt>Customer pays</dt>
          <dd className="tabular-nums">{formatMoney(t.total)}</dd>
        </div>
      </dl>
      <div className="mt-4 space-y-1 text-xs text-m-text-muted">
        {showCost ? (
          <div className="flex justify-between">
            <span>Your cost (parts + labor)</span>
            <span className="tabular-nums">{formatMoney(t.cost)}</span>
          </div>
        ) : null}
        {showCost ? (
          <div className="flex justify-between">
            <span>Gross profit</span>
            <span className="tabular-nums">{formatMoney(t.profit)}</span>
          </div>
        ) : null}
        <div className="flex justify-between">
          <span>Labor</span>
          <span>{formatHours(t.hrs)}</span>
        </div>
        {showCost ? (
          <div className="mt-2 h-2 rounded-full bg-white/10">
            <div
              className={`h-2 rounded-full ${tone === "good" ? "bg-emerald-400" : tone === "warn" ? "bg-amber-400" : "bg-rose-400"}`}
              style={{ width: bar + "%" }}
            />
          </div>
        ) : null}
        {showCost ? (
          <div className="flex justify-between">
            <span>{Math.round(t.margin * 1000) / 10}% margin</span>
            <span>target {Math.round(settings.targetMargin * 100)}%</span>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
