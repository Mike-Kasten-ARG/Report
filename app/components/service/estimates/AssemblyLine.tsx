"use client";

import { repairVsReplaceAdvice } from "../../../lib/service/pricing";
import {
  formatMoney,
  fullReplacePrice,
  repairPartsPrice,
  type CatalogPart,
  type CompanySettings,
  type EstimateLineDto,
  type PricingCatalog,
} from "../../../lib/service/dView";

export default function AssemblyLine({
  line,
  catalog,
  settings,
  installYear,
  locked,
  onMode,
  onParts,
  onRemove,
}: {
  line: EstimateLineDto;
  catalog: PricingCatalog;
  settings: CompanySettings;
  installYear?: number | null;
  locked?: boolean;
  onMode?: (mode: "full" | "repair") => void;
  onParts?: (parts: Record<string, number>) => void;
  onRemove?: () => void;
}) {
  const model = line.modelId ? catalog.models[line.modelId] : null;
  const replace = model ? fullReplacePrice(model, settings) : null;
  const repair = repairPartsPrice(line.parts, catalog, settings);
  const advice = repairVsReplaceAdvice({
    repairPrice: repair.price,
    replacePrice: replace ? replace.price : 0,
    installYear: installYear ?? null,
    currentYear: 2026,
  });
  const ageNote =
    advice && advice.ageYears != null && advice.ageTimesRepair != null
      ? advice.ageYears + " yr × repair = " + formatMoney(advice.ageTimesRepair)
      : null;
  const bom = (line.modelId && catalog.bom[line.modelId]) || [];
  const extraIds = Object.keys(line.parts || {}).filter(function (id) {
    return !bom.some(function (entry) {
      return entry.partId === id;
    });
  });
  const partIds = bom.map(function (b) {
    return b.partId;
  }).concat(extraIds);

  function togglePart(partId: string, defaultQty: number) {
    if (locked || !onParts) return;
    const next = { ...line.parts };
    if (next[partId]) delete next[partId];
    else next[partId] = defaultQty;
    onParts(next);
  }

  function setQty(partId: string, qty: number) {
    if (locked || !onParts) return;
    const next = { ...line.parts, [partId]: qty };
    if (!(qty > 0)) delete next[partId];
    onParts(next);
  }

  return (
    <div className="rounded-xl border border-m-border bg-m-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-900 dark:text-amber-200">
            Equipment
          </span>
          <p className="mt-1 font-medium">
            {model ? [model.brand, model.name].filter(Boolean).join(" ") : line.copy.title}
          </p>
          <p className="text-xs text-m-text-muted">
            {model ? model.sku : ""}
            {installYear ? " · installed " + installYear + " (" + Math.max(0, 2026 - installYear) + " yrs)" : ""}
          </p>
        </div>
        {onRemove && !locked ? (
          <button type="button" className="text-xs text-m-text-muted hover:text-m-text" onClick={onRemove}>
            Remove
          </button>
        ) : null}
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Quote type">
        <button
          type="button"
          role="radio"
          aria-checked={line.mode === "full"}
          disabled={locked}
          onClick={function () {
            if (onMode) onMode("full");
          }}
          className={`rounded-lg border p-3 text-left ${line.mode === "full" ? "border-m-accent bg-m-accent/10" : "border-m-border"}`}
        >
          <p className="font-medium">Replace whole unit</p>
          <p className="text-xs text-m-text-muted">Equipment + {model ? model.installHours : 0} h install</p>
          <p className="mt-1 text-lg font-semibold tabular-nums">{replace ? formatMoney(replace.price) : "—"}</p>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={line.mode === "repair"}
          disabled={locked}
          onClick={function () {
            if (onMode) onMode("repair");
          }}
          className={`rounded-lg border p-3 text-left ${line.mode === "repair" ? "border-m-accent bg-m-accent/10" : "border-m-border"}`}
        >
          <p className="font-medium">Repair components</p>
          <p className="text-xs text-m-text-muted">
            {repair.count || 0} component{(repair.count || 0) === 1 ? "" : "s"} · {repair.hrs} h labor
          </p>
          <p className="mt-1 text-lg font-semibold tabular-nums">{formatMoney(repair.price)}</p>
        </button>
      </div>
      {line.mode === "repair" && advice ? (
        <div
          className={`mt-3 rounded-lg px-3 py-2 text-sm ${
            advice.leansReplace
              ? "bg-amber-500/10 text-amber-900 dark:text-amber-100"
              : "bg-emerald-500/10 text-emerald-900 dark:text-emerald-100"
          }`}
        >
          <p>
            Repair is <strong>{Math.round(advice.ratio * 1000) / 10}%</strong> of replacing.
          </p>
          {ageNote ? <p className="mt-1 text-xs opacity-90">{ageNote}</p> : null}
        </div>
      ) : null}
      {line.mode === "repair" ? (
        <table className="mt-3 w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-m-text-muted">
            <tr>
              <th className="py-1">Component</th>
              <th className="py-1">Qty</th>
              <th className="py-1 text-right">Part</th>
              <th className="py-1 text-right">Labor</th>
              <th className="py-1 text-right">Line</th>
            </tr>
          </thead>
          <tbody>
            {partIds.map(function (partId) {
              const part: CatalogPart | undefined = catalog.parts[partId];
              if (!part) return null;
              const selectedQty = line.parts[partId] || 0;
              const selected = selectedQty > 0;
              const qty = selectedQty || 1;
              const one = repairPartsPrice({ [partId]: qty }, catalog, settings);
              return (
                <tr key={partId} className={selected ? "" : "opacity-50"}>
                  <td className="py-1">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={selected}
                        disabled={locked}
                        onChange={function () {
                          togglePart(partId, part.unit === "lb" ? 2 : 1);
                        }}
                      />
                      <span>{part.name}</span>
                    </label>
                  </td>
                  <td>
                    <input
                      type="number"
                      min={1}
                      step={part.unit === "lb" ? 0.5 : 1}
                      disabled={locked || !selected}
                      value={qty}
                      onChange={function (event) {
                        setQty(partId, Number(event.target.value));
                      }}
                      className="w-16 rounded border border-m-border bg-m-dark px-2 py-0.5 tabular-nums"
                    />
                  </td>
                  <td className="text-right tabular-nums">{formatMoney(part.price * qty)}</td>
                  <td className="text-right tabular-nums">{one.hrs} h</td>
                  <td className="text-right tabular-nums">{formatMoney(one.price)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : replace && model ? (
        <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
          <div>
            <dt className="text-xs text-m-text-muted">Equipment</dt>
            <dd className="tabular-nums">{formatMoney(model.price)}</dd>
          </div>
          <div>
            <dt className="text-xs text-m-text-muted">Install labor</dt>
            <dd className="tabular-nums">{formatMoney(model.installHours * settings.laborRate)}</dd>
          </div>
          <div>
            <dt className="text-xs text-m-text-muted">Warranty</dt>
            <dd>{model.warrantyText}</dd>
          </div>
        </dl>
      ) : null}
    </div>
  );
}
