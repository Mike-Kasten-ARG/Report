"use client";

import { useMemo, useState } from "react";
import { serviceEstimatePresentHref } from "../../../lib/service/routes";
import {
  estimateLocked,
  formatMoney,
  type CompanySettings,
  type EstimateDetailDto,
  type PricingCatalog,
} from "../../../lib/service/dView";
import { EstimateStatusChip } from "../chips";
import AssemblyLine from "./AssemblyLine";
import OptionCards from "./OptionCards";
import TotalsPanel from "./TotalsPanel";

export default function EstimateEditor({
  estimate,
  catalog,
  settings,
  onSelectPresent,
  onRevise,
  onDuplicate,
  onAddOption,
  onRename,
  onDiscount,
  onMode,
  onParts,
  onRemoveLine,
  onAddFromPricebook,
}: {
  estimate: EstimateDetailDto;
  catalog: PricingCatalog;
  settings: CompanySettings;
  onSelectPresent?: () => void;
  onRevise?: () => void;
  onDuplicate?: (optionId: string) => void;
  onAddOption?: () => void;
  onRename?: (name: string) => void;
  onDiscount?: (optionId: string, pct: number) => void;
  onMode?: (lineId: string, mode: "full" | "repair") => void;
  onParts?: (lineId: string, parts: Record<string, number>) => void;
  onRemoveLine?: (lineId: string) => void;
  onAddFromPricebook?: () => void;
}) {
  const [selected, setSelected] = useState(estimate.options[0] ? estimate.options[0].id : "");
  const option = useMemo(
    function () {
      return estimate.options.find(function (o) {
        return o.id === selected;
      }) || estimate.options[0] || null;
    },
    [estimate.options, selected]
  );
  const locked = estimateLocked(estimate.status);
  const presented = estimate.status === "presented";
  const job = estimate.job;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs text-m-text-muted">EST-{estimate.number}</span>
          <input
            defaultValue={estimate.name}
            disabled={locked}
            onBlur={function (event) {
              if (onRename && event.target.value !== estimate.name) onRename(event.target.value);
            }}
            className="rounded border border-transparent bg-transparent text-lg font-semibold hover:border-m-border focus:border-m-accent"
          />
          <EstimateStatusChip status={estimate.status} />
          {estimate.signedBy ? <span className="text-xs text-m-text-muted">Approved by {estimate.signedBy}</span> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {presented ? (
            <>
              <button
                type="button"
                className="rounded-lg border border-m-border px-3 py-1.5 text-sm"
                onClick={function () {
                  if (onRevise) onRevise();
                }}
              >
                Revise
              </button>
              <a
                href={serviceEstimatePresentHref(estimate.id)}
                className="rounded-lg bg-m-accent px-3 py-1.5 text-sm font-medium text-m-on-accent"
                onClick={function (event) {
                  if (onSelectPresent) {
                    event.preventDefault();
                    onSelectPresent();
                  }
                }}
              >
                Present to customer
              </a>
            </>
          ) : locked ? null : (
            <>
              <button
                type="button"
                className="rounded-lg border border-m-border px-3 py-1.5 text-sm"
                onClick={function () {
                  if (onDuplicate && option) onDuplicate(option.id);
                }}
              >
                Duplicate option
              </button>
              <button type="button" className="rounded-lg border border-m-border px-3 py-1.5 text-sm" onClick={onAddOption}>
                Add option
              </button>
              <a
                href={serviceEstimatePresentHref(estimate.id)}
                className="rounded-lg bg-m-accent px-3 py-1.5 text-sm font-medium text-m-on-accent"
                onClick={function (event) {
                  if (onSelectPresent) {
                    event.preventDefault();
                    onSelectPresent();
                  }
                }}
              >
                Present to customer
              </a>
            </>
          )}
        </div>
      </div>
      <OptionCards
        options={estimate.options}
        selectedId={option ? option.id : null}
        soldOptionId={estimate.soldOptionId}
        settings={settings}
        onSelect={setSelected}
      />
      {option ? (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_280px]">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <label className="text-xs text-m-text-muted">Option name</label>
              <input
                defaultValue={option.name}
                disabled={locked}
                className="rounded-lg border border-m-border bg-m-card px-3 py-1.5 text-sm"
              />
            </div>
            {option.lines.map(function (line) {
              if (line.kind === "assembly") {
                const equip = job && job.installedEquipment.find(function (e) {
                  return e.id === line.installedEquipmentId;
                });
                return (
                  <AssemblyLine
                    key={line.id}
                    line={line}
                    catalog={catalog}
                    settings={settings}
                    installYear={equip ? equip.installYear : null}
                    locked={locked}
                    onMode={function (mode) {
                      if (onMode) onMode(line.id, mode);
                    }}
                    onParts={function (parts) {
                      if (onParts) onParts(line.id, parts);
                    }}
                    onRemove={function () {
                      if (onRemoveLine) onRemoveLine(line.id);
                    }}
                  />
                );
              }
              return (
                <div key={line.id} className="flex items-center justify-between rounded-xl border border-m-border bg-m-card px-4 py-3">
                  <div>
                    <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide">
                      {line.kind}
                    </span>
                    <p className="mt-1 font-medium">{line.copy.title}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="tabular-nums">{formatMoney(line.price.price)}</span>
                    {locked ? null : (
                      <button type="button" className="text-xs text-m-text-muted" onClick={function () {
                        if (onRemoveLine) onRemoveLine(line.id);
                      }}>
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {locked ? null : (
              <button
                type="button"
                className="rounded-lg border border-dashed border-m-border px-4 py-3 text-sm text-m-text-muted hover:text-m-text"
                onClick={onAddFromPricebook}
              >
                + Add item from pricebook
              </button>
            )}
          </div>
          <TotalsPanel
            option={option}
            settings={settings}
            locked={locked}
            onDiscount={function (pct) {
              if (onDiscount) onDiscount(option.id, pct);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
