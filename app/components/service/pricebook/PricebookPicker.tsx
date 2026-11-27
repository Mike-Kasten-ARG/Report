"use client";

/**
 * SEAM (owner: B / Coder 2). D's estimate editor imports this exact name and props.
 * Keep the export name and the props shape.
 */

import { useEffect, useMemo, useState } from "react";
import { formatMoney } from "../../../lib/format/display";
import {
  SERVICE_EQUIPMENT_API,
  SERVICE_PRICEBOOK_MODELS_API,
  SERVICE_PRICEBOOK_PARTS_API,
  SERVICE_PRICEBOOK_SERVICES_API,
} from "../../../lib/service/routes";
import { btnGhost, btnPrimary, inputClass, UiEmpty, UiLoading } from "../b/_ui";

export type PricebookPick =
  | { kind: "assembly"; modelId: string; mode: "full" | "repair"; installedEquipmentId?: string | null }
  | { kind: "part"; partId: string }
  | { kind: "service"; serviceId: string };

export type PricebookPickerProps = {
  open: boolean;
  /** Installed units at the job location, shown under "At <address>". */
  locationId?: string | null;
  initialTab?: "equipment" | "components" | "services";
  exclude?: string[];
  onPick: (pick: PricebookPick) => void;
  onClose: () => void;
};

type Tab = "equipment" | "components" | "services";

export default function PricebookPicker(props: PricebookPickerProps) {
  const { open, locationId, initialTab, exclude, onPick, onClose } = props;
  const [tab, setTab] = useState<Tab>(initialTab || "equipment");
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [parts, setParts] = useState<{ id: string; sku: string; name: string; installedPrice: number; price: number }[]>([]);
  const [services, setServices] = useState<{ id: string; sku: string; name: string; price: number }[]>([]);
  const [models, setModels] = useState<{ id: string; sku: string; name: string; brand: string | null; replaceTotal: number; price: number; installHours: number }[]>([]);
  const [installed, setInstalled] = useState<
    { id: string; modelId: string | null; description: string | null; brand: string | null; modelName: string | null; replacePrice: number | null; whereInstalled?: string | null }[]
  >([]);

  useEffect(
    function () {
      if (open) setTab(initialTab || "equipment");
    },
    [open, initialTab]
  );

  useEffect(
    function () {
      if (!open) return;
      setLoading(true);
      const qs = q ? "?q=" + encodeURIComponent(q) : "";
      Promise.all([
        fetch(SERVICE_PRICEBOOK_PARTS_API + qs, { cache: "no-store" }).then(function (r) {
          return r.json();
        }),
        fetch(SERVICE_PRICEBOOK_SERVICES_API + qs, { cache: "no-store" }).then(function (r) {
          return r.json();
        }),
        fetch(SERVICE_PRICEBOOK_MODELS_API + qs, { cache: "no-store" }).then(function (r) {
          return r.json();
        }),
        locationId
          ? fetch(SERVICE_EQUIPMENT_API + "?locationId=" + encodeURIComponent(locationId), { cache: "no-store" }).then(function (r) {
              return r.json();
            })
          : Promise.resolve({ equipment: [] }),
      ])
        .then(function (bodies) {
          setParts(Array.isArray(bodies[0].parts) ? bodies[0].parts : []);
          setServices(Array.isArray(bodies[1].services) ? bodies[1].services : []);
          setModels(Array.isArray(bodies[2].models) ? bodies[2].models : []);
          setInstalled(Array.isArray(bodies[3].equipment) ? bodies[3].equipment : []);
          setLoading(false);
        })
        .catch(function () {
          setLoading(false);
        });
    },
    [open, q, locationId]
  );

  const skipped = useMemo(
    function () {
      return new Set((exclude || []).map(function (id) {
        return String(id);
      }));
    },
    [exclude]
  );
  const needle = useMemo(
    function () {
      return q.trim().toLowerCase();
    },
    [q]
  );

  if (!open) return null;

  function notExcluded(id: string) {
    return !skipped.has(id);
  }

  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center bg-black/60 p-4">
      <div
        role="dialog"
        aria-label="Add from pricebook"
        className="w-full max-w-3xl rounded-lg border border-m-border bg-m-card p-4 shadow-xl"
        data-testid="service-pricebook-picker"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">Add from pricebook</h2>
          <button type="button" className={btnGhost} onClick={onClose}>
            Close
          </button>
        </div>
        <div className="mb-3 flex gap-2">
          {(["equipment", "components", "services"] as Tab[]).map(function (id) {
            return (
              <button
                key={id}
                type="button"
                className={tab === id ? btnPrimary : btnGhost}
                onClick={function () {
                  setTab(id);
                }}
              >
                {id.charAt(0).toUpperCase() + id.slice(1)}
              </button>
            );
          })}
        </div>
        <input
          className={inputClass + " mb-3"}
          placeholder="Search name or SKU"
          value={q}
          onChange={function (e) {
            setQ(e.target.value);
          }}
        />
        {loading ? <UiLoading label="Loading pricebook" /> : null}
        {!loading && tab === "equipment" ? (
          <div className="max-h-96 space-y-4 overflow-y-auto">
            {locationId ? (
              <div>
                <p className="mb-2 text-xs uppercase tracking-wide text-m-text-muted">At this location</p>
                {installed.filter(function (row) { return notExcluded(row.id); }).length === 0 ? <UiEmpty>No installed equipment.</UiEmpty> : null}
                {installed.filter(function (row) { return notExcluded(row.id); }).map(function (row) {
                  const title = [row.brand, row.modelName].filter(Boolean).join(" ") || row.description || "Unit";
                  if (!row.modelId) {
                    return (
                      <div key={row.id} className="mb-2 flex items-center justify-between rounded border border-m-border px-3 py-2">
                        <span className="text-sm text-white">{title}</span>
                        <span className="text-xs text-m-text-muted">No catalog model</span>
                      </div>
                    );
                  }
                  return (
                    <div key={row.id} className="mb-2 flex items-center justify-between rounded border border-m-border px-3 py-2">
                      <span className="text-sm text-white">{title}</span>
                      <span className="flex gap-2">
                        <button
                          type="button"
                          className={btnGhost}
                          onClick={function () {
                            onPick({ kind: "assembly", modelId: row.modelId as string, mode: "repair", installedEquipmentId: row.id });
                          }}
                        >
                          Repair
                        </button>
                        <button
                          type="button"
                          className={btnPrimary}
                          onClick={function () {
                            onPick({ kind: "assembly", modelId: row.modelId as string, mode: "full", installedEquipmentId: row.id });
                          }}
                        >
                          Replace {row.replacePrice != null ? formatMoney(row.replacePrice) : ""}
                        </button>
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : null}
            <div>
              <p className="mb-2 text-xs uppercase tracking-wide text-m-text-muted">All equipment</p>
              {models.filter(function (row) { return notExcluded(row.id); }).map(function (row) {
                return (
                  <div key={row.id} className="mb-2 flex items-center justify-between rounded border border-m-border px-3 py-2">
                    <span className="text-sm text-white">
                      {(row.brand ? row.brand + " " : "") + row.name}
                      <span className="ml-2 text-xs text-m-text-muted">{row.sku}</span>
                    </span>
                    <span className="flex gap-2">
                      <button
                        type="button"
                        className={btnGhost}
                        onClick={function () {
                          onPick({ kind: "assembly", modelId: row.id, mode: "repair" });
                        }}
                      >
                        Repair
                      </button>
                      <button
                        type="button"
                        className={btnPrimary}
                        onClick={function () {
                          onPick({ kind: "assembly", modelId: row.id, mode: "full" });
                        }}
                      >
                        Replace {formatMoney(row.replaceTotal)}
                      </button>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
        {!loading && tab === "components" ? (
          <div className="max-h-96 overflow-y-auto">
            {parts
              .filter(function (row) {
                return notExcluded(row.id) && (!needle || row.name.toLowerCase().indexOf(needle) >= 0 || row.sku.toLowerCase().indexOf(needle) >= 0);
              })
              .map(function (row) {
                return (
                  <button
                    key={row.id}
                    type="button"
                    className="mb-2 flex w-full items-center justify-between rounded border border-m-border px-3 py-2 text-left hover:bg-white/5"
                    onClick={function () {
                      onPick({ kind: "part", partId: row.id });
                    }}
                  >
                    <span className="text-sm text-white">
                      {row.name}
                      <span className="ml-2 text-xs text-m-text-muted">{row.sku}</span>
                    </span>
                    <span className="text-sm text-m-accent">+ {formatMoney(row.installedPrice || row.price)}</span>
                  </button>
                );
              })}
          </div>
        ) : null}
        {!loading && tab === "services" ? (
          <div className="max-h-96 overflow-y-auto">
            {services
              .filter(function (row) {
                return notExcluded(row.id) && (!needle || row.name.toLowerCase().indexOf(needle) >= 0 || row.sku.toLowerCase().indexOf(needle) >= 0);
              })
              .map(function (row) {
                return (
                  <button
                    key={row.id}
                    type="button"
                    className="mb-2 flex w-full items-center justify-between rounded border border-m-border px-3 py-2 text-left hover:bg-white/5"
                    onClick={function () {
                      onPick({ kind: "service", serviceId: row.id });
                    }}
                  >
                    <span className="text-sm text-white">
                      {row.name}
                      <span className="ml-2 text-xs text-m-text-muted">{row.sku}</span>
                    </span>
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
