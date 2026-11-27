"use client";

import { useEffect, useMemo, useState } from "react";
import { formatMoney } from "../../lib/format/display";
import {
  SERVICE_EQUIPMENT_API,
  SERVICE_PRICEBOOK_MODELS_API,
  SERVICE_PRICEBOOK_PARTS_API,
  SERVICE_PRICEBOOK_SERVICES_API,
} from "../../lib/service/_b_routes";
import { btnGhost, btnPrimary, inputClass, UiEmpty, UiLoading } from "./_ui";

export type PricebookPick =
  | { kind: "part"; id: string; sku: string; name: string; price: number }
  | { kind: "service"; id: string; sku: string; name: string; price: number }
  | { kind: "model"; id: string; sku: string; name: string; brand: string | null; price: number; installHours: number; mode: "repair" | "replace" }
  | { kind: "installed"; id: string; modelId: string | null; description: string; mode: "repair" | "replace" };

type Tab = "equipment" | "parts" | "services";

export function PricebookPicker({
  onPick,
  locationId,
  open = true,
  onClose,
}: {
  onPick: (item: PricebookPick) => void;
  locationId?: string;
  open?: boolean;
  onClose?: () => void;
}) {
  const [tab, setTab] = useState<Tab>("equipment");
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [parts, setParts] = useState<{ id: string; sku: string; name: string; installedPrice: number; price: number }[]>([]);
  const [services, setServices] = useState<{ id: string; sku: string; name: string; price: number }[]>([]);
  const [models, setModels] = useState<{ id: string; sku: string; name: string; brand: string | null; replaceTotal: number; price: number; installHours: number }[]>([]);
  const [installed, setInstalled] = useState<{ id: string; modelId: string | null; description: string | null; brand: string | null; modelName: string | null; replacePrice: number | null }[]>([]);

  useEffect(
    function () {
      if (!open) return;
      setLoading(true);
      const qs = q ? "?q=" + encodeURIComponent(q) : "";
      Promise.all([
        fetch(SERVICE_PRICEBOOK_PARTS_API + qs, { cache: "no-store" }).then(function (r) { return r.json(); }),
        fetch(SERVICE_PRICEBOOK_SERVICES_API + qs, { cache: "no-store" }).then(function (r) { return r.json(); }),
        fetch(SERVICE_PRICEBOOK_MODELS_API + qs, { cache: "no-store" }).then(function (r) { return r.json(); }),
        locationId
          ? fetch(SERVICE_EQUIPMENT_API + "?locationId=" + encodeURIComponent(locationId), { cache: "no-store" }).then(function (r) { return r.json(); })
          : Promise.resolve({ equipment: [] }),
      ]).then(function (bodies) {
        setParts(Array.isArray(bodies[0].parts) ? bodies[0].parts : []);
        setServices(Array.isArray(bodies[1].services) ? bodies[1].services : []);
        setModels(Array.isArray(bodies[2].models) ? bodies[2].models : []);
        setInstalled(Array.isArray(bodies[3].equipment) ? bodies[3].equipment : []);
        setLoading(false);
      }).catch(function () {
        setLoading(false);
      });
    },
    [open, q, locationId]
  );

  const needle = useMemo(function () { return q.trim().toLowerCase(); }, [q]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center bg-black/60 p-4">
      <div className="w-full max-w-3xl rounded-lg border border-m-border bg-m-card p-4 shadow-xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">Add from pricebook</h2>
          {onClose ? (
            <button type="button" className={btnGhost} onClick={onClose}>
              Close
            </button>
          ) : null}
        </div>
        <div className="mb-3 flex gap-2">
          {(["equipment", "parts", "services"] as Tab[]).map(function (id) {
            return (
              <button
                key={id}
                type="button"
                className={tab === id ? btnPrimary : btnGhost}
                onClick={function () { setTab(id); }}
              >
                {id === "parts" ? "Components" : id.charAt(0).toUpperCase() + id.slice(1)}
              </button>
            );
          })}
        </div>
        <input className={inputClass + " mb-3"} placeholder="Search name or SKU" value={q} onChange={function (e) { setQ(e.target.value); }} />
        {loading ? <UiLoading label="Loading pricebook" /> : null}
        {!loading && tab === "equipment" ? (
          <div className="max-h-96 space-y-4 overflow-y-auto">
            {locationId ? (
              <div>
                <p className="mb-2 text-xs uppercase tracking-wide text-m-text-muted">At this location</p>
                {installed.length === 0 ? <UiEmpty>No installed equipment.</UiEmpty> : null}
                {installed.map(function (row) {
                  const title = [row.brand, row.modelName].filter(Boolean).join(" ") || row.description || "Unit";
                  return (
                    <div key={row.id} className="mb-2 flex items-center justify-between rounded border border-m-border px-3 py-2">
                      <span className="text-sm text-white">{title}</span>
                      <span className="flex gap-2">
                        <button type="button" className={btnGhost} onClick={function () { onPick({ kind: "installed", id: row.id, modelId: row.modelId, description: title, mode: "repair" }); }}>Repair</button>
                        <button type="button" className={btnPrimary} onClick={function () { onPick({ kind: "installed", id: row.id, modelId: row.modelId, description: title, mode: "replace" }); }}>Replace {row.replacePrice != null ? formatMoney(row.replacePrice) : ""}</button>
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : null}
            <div>
              <p className="mb-2 text-xs uppercase tracking-wide text-m-text-muted">All equipment</p>
              {models.map(function (row) {
                return (
                  <div key={row.id} className="mb-2 flex items-center justify-between rounded border border-m-border px-3 py-2">
                    <span className="text-sm text-white">{(row.brand ? row.brand + " " : "") + row.name}<span className="ml-2 text-xs text-m-text-muted">{row.sku}</span></span>
                    <span className="flex gap-2">
                      <button type="button" className={btnGhost} onClick={function () { onPick({ kind: "model", id: row.id, sku: row.sku, name: row.name, brand: row.brand, price: row.price, installHours: row.installHours, mode: "repair" }); }}>Repair</button>
                      <button type="button" className={btnPrimary} onClick={function () { onPick({ kind: "model", id: row.id, sku: row.sku, name: row.name, brand: row.brand, price: row.price, installHours: row.installHours, mode: "replace" }); }}>Replace {formatMoney(row.replaceTotal)}</button>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
        {!loading && tab === "parts" ? (
          <div className="max-h-96 overflow-y-auto">
            {parts.filter(function (row) { return !needle || row.name.toLowerCase().indexOf(needle) >= 0 || row.sku.toLowerCase().indexOf(needle) >= 0; }).map(function (row) {
              return (
                <button key={row.id} type="button" className="mb-2 flex w-full items-center justify-between rounded border border-m-border px-3 py-2 text-left hover:bg-white/5" onClick={function () { onPick({ kind: "part", id: row.id, sku: row.sku, name: row.name, price: row.installedPrice || row.price }); }}>
                  <span className="text-sm text-white">{row.name}<span className="ml-2 text-xs text-m-text-muted">{row.sku}</span></span>
                  <span className="text-sm text-m-accent">+ {formatMoney(row.installedPrice || row.price)}</span>
                </button>
              );
            })}
          </div>
        ) : null}
        {!loading && tab === "services" ? (
          <div className="max-h-96 overflow-y-auto">
            {services.filter(function (row) { return !needle || row.name.toLowerCase().indexOf(needle) >= 0 || row.sku.toLowerCase().indexOf(needle) >= 0; }).map(function (row) {
              return (
                <button key={row.id} type="button" className="mb-2 flex w-full items-center justify-between rounded border border-m-border px-3 py-2 text-left hover:bg-white/5" onClick={function () { onPick({ kind: "service", id: row.id, sku: row.sku, name: row.name, price: row.price }); }}>
                  <span className="text-sm text-white">{row.name}<span className="ml-2 text-xs text-m-text-muted">{row.sku}</span></span>
                  <span className="text-sm text-m-accent">{formatMoney(row.price)}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default PricebookPicker;
