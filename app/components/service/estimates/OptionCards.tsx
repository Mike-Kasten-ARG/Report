"use client";

import type { PricingSettings } from "../../../lib/service/pricing";
import {
  formatHours,
  formatMoney,
  type EstimateOptionDto,
} from "../../../lib/service/dView";
import { MarginChip } from "../chips";

export default function OptionCards({
  options,
  selectedId,
  soldOptionId,
  settings,
  onSelect,
}: {
  options: EstimateOptionDto[];
  selectedId: string | null;
  soldOptionId?: string | null;
  settings: PricingSettings;
  onSelect?: (id: string) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {options.map(function (option) {
        const selected = option.id === selectedId;
        const sold = option.id === soldOptionId;
        return (
          <button
            key={option.id}
            type="button"
            onClick={function () {
              if (onSelect) onSelect(option.id);
            }}
            className={`rounded-xl border bg-m-card p-4 text-left ${
              selected ? "border-m-accent ring-1 ring-m-accent" : "border-m-border"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <p className="font-semibold">{option.name}</p>
              {sold ? <span className="text-xs text-emerald-800 dark:text-emerald-300">Approved</span> : null}
            </div>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{formatMoney(option.totals.total)}</p>
            <p className="mt-1 text-xs text-m-text-muted">{option.mix}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-m-text-muted">
              {Object.prototype.hasOwnProperty.call(option.totals, "margin") ? (
                <MarginChip margin={option.totals.margin} settings={settings} />
              ) : null}
              {Object.prototype.hasOwnProperty.call(option.totals, "profit") ? (
                <span>{formatMoney(option.totals.profit)} profit</span>
              ) : null}
              <span>{formatHours(option.totals.hrs)}</span>
            </div>
          </button>
        );
      })}
    </div>
  );
}
