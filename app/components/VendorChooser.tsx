"use client";
// @ts-nocheck

import { useEffect, useMemo, useRef, useState } from "react";
import { identityMatchesSearch } from "../lib/demo/nameSearch";
import { overlayVendorName } from "../lib/demo/overlay";
import { useDemoMode } from "../lib/demo/useDemoMode";

type VendorOption = {
  vendor: string;
  name: string;
};

export default function VendorChooser({
  vendors,
  value,
  selectedName,
  onChange,
}: {
  vendors: VendorOption[];
  value: string;
  selectedName?: string;
  onChange: (vendor: string) => void;
}) {
  const { enabled: demoMode } = useDemoMode();
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const [browsing, setBrowsing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const needle = q.trim().toLowerCase();

  function displayName(row: VendorOption) {
    return demoMode ? overlayVendorName(row.vendor || row.name) : row.name;
  }

  const shown = useMemo(function () {
    const out: VendorOption[] = [];
    for (let i = 0; i < vendors.length; i++) {
      const row = vendors[i];
      const name = demoMode ? overlayVendorName(row.vendor || row.name) : row.name;
      if (
        identityMatchesSearch({
          needle: needle,
          demo: demoMode,
          displayName: name,
          rawId: row.vendor,
          rawName: row.name,
        })
      ) {
        out.push(row);
        if (out.length >= 80) break;
      }
    }
    return out;
  }, [vendors, needle, demoMode]);

  const selected = useMemo(function () {
    for (let i = 0; i < vendors.length; i++) {
      if (vendors[i].vendor === value) return vendors[i];
    }
    return null;
  }, [vendors, value]);

  const active = shown.length ? (hi < shown.length ? hi : 0) : -1;

  useEffect(() => {
    setHi(0);
  }, [needle]);

  useEffect(() => {
    if (browsing && inputRef.current) inputRef.current.focus();
  }, [browsing]);

  function pick(vendor: string) {
    onChange(vendor);
    setQ("");
    setBrowsing(false);
    if (inputRef.current) inputRef.current.blur();
  }

  const selectedTitle = selected ? displayName(selected) : selectedName || value;
  const selectedCode = selected ? (demoMode ? overlayVendorName(selected.vendor) : selected.vendor) : "";

  if (value && !needle && !browsing) {
    return (
      <div className="w-full max-w-xl">
        <div className="flex items-center justify-between gap-3 rounded-lg border border-m-border bg-m-card px-3 py-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-wider text-m-text-muted">Vendor</p>
            <p className="truncate text-sm text-white">
              {selectedTitle}
              {selectedCode && selectedCode !== selectedTitle ? (
                <span className="text-m-text-muted"> · {selectedCode}</span>
              ) : null}
            </p>
          </div>
          <button type="button" className="ui-btn-secondary shrink-0" onClick={function () { setBrowsing(true); }}>
            Change
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-xl">
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <label className="block text-[10px] uppercase tracking-wide text-m-text-muted">Vendor</label>
        {value ? (
          <button
            type="button"
            className="text-xs text-drill"
            onClick={function () {
              setBrowsing(false);
              setQ("");
            }}
          >
            Close
          </button>
        ) : null}
      </div>
      <input
        ref={inputRef}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            if (!shown.length) return;
            setHi(active < shown.length - 1 ? active + 1 : 0);
            return;
          }
          if (e.key === "ArrowUp") {
            e.preventDefault();
            if (!shown.length) return;
            setHi(active > 0 ? active - 1 : shown.length - 1);
            return;
          }
          if (e.key === "Enter") {
            e.preventDefault();
            if (active >= 0 && shown[active]) pick(shown[active].vendor);
          }
        }}
        placeholder="Search vendor name or number"
        className="ui-input"
        aria-label="Search vendors"
      />
      {value ? (
        <p className="text-xs text-m-text-muted mt-1">
          Selected {selectedTitle}
          {selectedCode && selectedCode !== selectedTitle ? (
            <span className="text-m-text-muted"> · {selectedCode}</span>
          ) : null}
        </p>
      ) : (
        <p className="text-xs text-m-text-muted mt-1">Choose a vendor to score</p>
      )}
      <ul className="mt-2 max-h-48 overflow-auto rounded-xl border border-m-border bg-m-card">
        {shown.map(function (row, idx) {
          const isSel = row.vendor === value;
          const highlighted = idx === active;
          return (
            <li key={row.vendor}>
              <button
                type="button"
                onMouseEnter={() => setHi(idx)}
                onClick={() => pick(row.vendor)}
                className={
                  "w-full min-h-11 text-left px-3 py-2.5 text-sm flex items-center justify-between gap-2 " +
                  (highlighted || isSel ? "bg-m-dark text-white" : "text-m-text hover:bg-m-dark")
                }
              >
                <span className={"truncate " + (isSel ? "text-m-accent font-medium" : "")}>{displayName(row)}</span>
                <span className="text-xs text-m-text-muted shrink-0">
                  {demoMode ? overlayVendorName(row.vendor) : row.vendor}
                </span>
              </button>
            </li>
          );
        })}
        {!shown.length ? (
          <li className="px-3 py-2 text-xs text-m-text-muted">No matching vendors</li>
        ) : null}
      </ul>
    </div>
  );
}
