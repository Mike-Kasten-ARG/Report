"use client";

import { useEffect, useRef, useState } from "react";

const SELECT_CLASS =
  "bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-m-text focus:outline-none focus:border-[#c2185b]";

export function FilterSelect({
  title,
  value,
  options,
  allLabel,
  onChange,
}: {
  title: string;
  value: string;
  options: string[];
  allLabel: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
      {title}
      <select value={value || "all"} onChange={(e) => onChange(e.target.value)} className={SELECT_CLASS} title={title}>
        <option value="all">{allLabel}</option>
        {value && value !== "all" && options.indexOf(value) === -1 ? <option value={value}>{value}</option> : null}
        {options.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function FilterMultiSelect({
  title,
  values,
  options,
  allLabel,
  onChange,
  countNoun = "groups",
  searchPlaceholder = "Search groups",
}: {
  title: string;
  values: string[];
  options: string[];
  allLabel: string;
  onChange: (values: string[]) => void;
  countNoun?: string;
  searchPlaceholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const isAll = values.length === 0;
  const shown: string[] = [];
  const needle = q.trim().toLowerCase();
  for (let i = 0; i < options.length; i++) {
    const name = options[i];
    if (!needle || name.toLowerCase().indexOf(needle) >= 0) shown.push(name);
  }
  for (let i = 0; i < values.length; i++) {
    if (options.indexOf(values[i]) < 0 && shown.indexOf(values[i]) < 0) shown.push(values[i]);
  }
  const label = isAll ? allLabel : values.length === 1 ? values[0] : values.length + " " + countNoun;

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function toggle(name: string) {
    if (isAll) {
      onChange([name]);
      return;
    }
    const next: string[] = [];
    let found = false;
    for (let i = 0; i < values.length; i++) {
      if (values[i] === name) found = true;
      else next.push(values[i]);
    }
    if (!found) next.push(name);
    if (options.length && next.length >= options.length) onChange([]);
    else onChange(next);
  }

  return (
    <div ref={rootRef} className="relative flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
      {title}
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className={SELECT_CLASS + " min-w-[11rem] text-left flex items-center justify-between gap-2 normal-case tracking-normal"}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={isAll ? allLabel : values.join(", ")}
      >
        <span className="truncate">{label}</span>
        <span className="text-m-text-muted">{open ? "▴" : "▾"}</span>
      </button>
      {open ? (
        <div className="absolute left-0 top-full z-40 mt-1 w-64 rounded border border-m-border bg-m-card shadow-xl">
          <div className="p-2 border-b border-m-border">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={searchPlaceholder}
              className={SELECT_CLASS + " w-full normal-case tracking-normal"}
            />
          </div>
          <div className="flex items-center justify-between px-2 py-1.5 border-b border-m-border text-[10px]">
            <button type="button" className="text-m-accent hover:underline" onClick={() => onChange([])}>
              {allLabel}
            </button>
            <span className="text-m-text-muted normal-case tracking-normal">
              {isAll ? "Showing all" : values.length + " selected"}
            </span>
          </div>
          <ul className="max-h-64 overflow-auto py-1" role="listbox" aria-multiselectable="true">
            {shown.map((name) => {
              const checked = !isAll && values.indexOf(name) >= 0;
              return (
                <li key={name}>
                  <label className="flex items-center gap-2 px-2 py-1.5 text-sm normal-case tracking-normal text-m-text hover:bg-m-dark cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(name)}
                      className="accent-[#c2185b]"
                    />
                    <span className="truncate">{name}</span>
                  </label>
                </li>
              );
            })}
            {!shown.length ? <li className="px-2 py-2 text-xs text-m-text-muted normal-case">No matching groups</li> : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function compactMoney(n: number) {
  const abs = Math.abs(n || 0);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1000000) return sign + "$" + (abs / 1000000).toFixed(2) + "M";
  if (abs >= 1000) return sign + "$" + (abs / 1000).toFixed(2) + "K";
  return sign + "$" + abs.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

export function compactCount(n: number) {
  const abs = Math.abs(n || 0);
  if (abs >= 1000000) return (abs / 1000000).toFixed(3) + "M";
  if (abs >= 1000) return (abs / 1000).toFixed(3) + "K";
  return abs.toLocaleString("en-US");
}

export function compactQty(n: number) {
  const abs = Math.abs(n || 0);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1000000) return sign + (abs / 1000000).toFixed(2) + "M";
  if (abs >= 1000) return sign + (abs / 1000).toFixed(0) + "K";
  return sign + abs.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

export function clip(text: string, n: number) {
  const value = String(text || "");
  if (value.length <= n) return value;
  return value.slice(0, n - 1) + "…";
}
