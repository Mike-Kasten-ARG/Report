"use client";
// @ts-nocheck

import { useEffect, useMemo, useRef, useState } from "react";

type CustomerOption = {
  cust: string;
  name: string;
};

export default function CustomerChooser({
  customers,
  value,
  onChange,
}: {
  customers: CustomerOption[];
  value: string;
  onChange: (cust: string) => void;
}) {
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const needle = q.trim().toLowerCase();

  const shown = useMemo(function () {
    const out: CustomerOption[] = [];
    for (let i = 0; i < customers.length; i++) {
      const row = customers[i];
      if (
        !needle ||
        row.name.toLowerCase().indexOf(needle) >= 0 ||
        row.cust.toLowerCase().indexOf(needle) >= 0
      ) {
        out.push(row);
        if (out.length >= 80) break;
      }
    }
    return out;
  }, [customers, needle]);

  const selected = useMemo(function () {
    for (let i = 0; i < customers.length; i++) {
      if (customers[i].cust === value) return customers[i];
    }
    return null;
  }, [customers, value]);

  const active = shown.length ? (hi < shown.length ? hi : 0) : -1;

  useEffect(() => {
    setHi(0);
  }, [needle]);

  function pick(cust: string) {
    onChange(cust);
    setQ("");
    if (inputRef.current) inputRef.current.blur();
  }

  return (
    <div className="w-full max-w-xl">
      <label className="block text-[10px] uppercase tracking-wide text-m-text-muted mb-1">Customer</label>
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
            if (active >= 0 && shown[active]) pick(shown[active].cust);
          }
        }}
        placeholder="Search customer name or number"
        className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-[#c2185b]"
        aria-label="Search customers"
      />
      {selected ? (
        <p className="text-xs text-m-text-muted mt-1">
          Selected {selected.name}
          <span className="text-m-text-muted"> · {selected.cust}</span>
        </p>
      ) : (
        <p className="text-xs text-m-text-muted mt-1">Choose a customer to score</p>
      )}
      <ul className="mt-2 max-h-48 overflow-auto rounded border border-m-border bg-m-card">
        {shown.map(function (row, idx) {
          const isSel = row.cust === value;
          const highlighted = idx === active;
          return (
            <li key={row.cust}>
              <button
                type="button"
                onMouseEnter={() => setHi(idx)}
                onClick={() => pick(row.cust)}
                className={
                  "w-full text-left px-3 py-1.5 text-sm flex items-center justify-between gap-2 " +
                  (highlighted || isSel ? "bg-m-dark text-white" : "text-m-text hover:bg-m-dark")
                }
              >
                <span className={"truncate " + (isSel ? "text-[#c2185b] font-medium" : "")}>{row.name}</span>
                <span className="text-xs text-m-text-muted shrink-0">{row.cust}</span>
              </button>
            </li>
          );
        })}
        {!shown.length ? (
          <li className="px-3 py-2 text-xs text-m-text-muted">No matching customers</li>
        ) : null}
      </ul>
    </div>
  );
}
