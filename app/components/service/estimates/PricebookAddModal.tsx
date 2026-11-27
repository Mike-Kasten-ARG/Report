"use client";

import { useMemo, useState } from "react";
import { formatMoney, type PricingCatalog } from "../../../lib/service/dView";

export default function PricebookAddModal({
  catalog,
  onClose,
  onAdd,
}: {
  catalog: PricingCatalog;
  onClose: () => void;
  onAdd: (item: { kind: "part" | "service"; id: string }) => void;
}) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const rows = useMemo(
    function () {
      const out: Array<{ kind: "part" | "service"; id: string; sku: string; name: string; price: number }> = [];
      Object.keys(catalog.parts).forEach(function (id) {
        const p = catalog.parts[id];
        out.push({ kind: "part", id: id, sku: p.sku || "", name: p.name, price: p.price });
      });
      Object.keys(catalog.services).forEach(function (id) {
        const s = catalog.services[id];
        out.push({ kind: "service", id: id, sku: s.sku || "", name: s.name, price: s.price });
      });
      return out.filter(function (row) {
        if (!needle) return true;
        return (row.sku + " " + row.name).toLowerCase().indexOf(needle) >= 0;
      });
    },
    [catalog, needle]
  );
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 p-4 sm:items-center" role="dialog" aria-label="Add from pricebook">
      <div className="max-h-[80vh] w-full max-w-lg overflow-hidden rounded-2xl border border-m-border bg-m-card">
        <div className="flex items-center justify-between border-b border-m-border px-4 py-3">
          <p className="font-semibold">Add item from pricebook</p>
          <button type="button" className="text-sm text-m-text-muted" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="px-4 py-3">
          <input
            value={q}
            onChange={function (event) {
              setQ(event.target.value);
            }}
            placeholder="Search parts and services"
            className="w-full rounded-lg border border-m-border bg-m-dark px-3 py-2 text-sm"
          />
        </div>
        <ul className="max-h-80 overflow-y-auto px-2 pb-3">
          {rows.map(function (row) {
            return (
              <li key={row.kind + row.id}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-m-dark"
                  onClick={function () {
                    onAdd({ kind: row.kind, id: row.id });
                  }}
                >
                  <span>
                    <span className="text-[10px] uppercase text-m-text-muted">{row.kind}</span>
                    <span className="ml-2">{row.name}</span>
                    <span className="ml-2 text-xs text-m-text-muted">{row.sku}</span>
                  </span>
                  <span className="tabular-nums">{formatMoney(row.price)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
