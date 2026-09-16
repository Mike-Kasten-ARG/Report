"use client";
// @ts-nocheck

import { useEffect, useRef, useState } from "react";

const SELECT_CLASS =
  "min-h-11 rounded-lg border border-m-border bg-m-dark px-3 py-2 text-sm text-m-text normal-case tracking-normal focus:border-m-accent focus:outline-none focus:ring-2 focus:ring-m-accent/25";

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

export function FilterSearchSelect({
  title,
  value,
  options,
  allLabel,
  onChange,
  searchPlaceholder = "Search",
}: {
  title: string;
  value: string;
  options: string[];
  allLabel: string;
  onChange: (value: string) => void;
  searchPlaceholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const isAll = !value || value === "all";
  const label = isAll ? allLabel : value;
  const shown: string[] = [];
  const needle = q.trim().toLowerCase();
  if (!needle || allLabel.toLowerCase().indexOf(needle) >= 0) shown.push("all");
  if (value && value !== "all" && options.indexOf(value) === -1) {
    if (!needle || value.toLowerCase().indexOf(needle) >= 0) shown.push(value);
  }
  for (let i = 0; i < options.length; i++) {
    const name = options[i];
    if (!needle || name.toLowerCase().indexOf(needle) >= 0) shown.push(name);
  }
  const active = shown.length ? (hi < shown.length ? hi : 0) : -1;

  useEffect(() => {
    if (!open) return;
    setQ("");
    setHi(0);
    function onDoc(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    const t = window.setTimeout(function () {
      if (inputRef.current) inputRef.current.focus();
    }, 0);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
      window.clearTimeout(t);
    };
  }, [open]);

  function pick(name: string) {
    onChange(name);
    setOpen(false);
    setQ("");
  }

  function onSearchKey(e: { key: string; preventDefault: () => void }) {
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      return;
    }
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
      if (active >= 0 && shown[active]) pick(shown[active]);
      else if (shown.length) pick(shown[0]);
    }
  }

  return (
    <div ref={rootRef} className="relative flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
      {title}
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className={SELECT_CLASS + " min-w-[11rem] max-w-[18rem] text-left flex items-center justify-between gap-2 normal-case tracking-normal"}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={label}
      >
        <span className="truncate">{label}</span>
        <span className="text-m-text-muted">{open ? "▴" : "▾"}</span>
      </button>
      {open ? (
        <div className="absolute right-0 top-full z-40 mt-1 w-72 rounded-xl border border-m-border bg-m-card shadow-xl">
          <div className="p-2 border-b border-m-border">
            <input
              ref={inputRef}
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setHi(0);
              }}
              onKeyDown={onSearchKey}
              placeholder={searchPlaceholder}
              className={SELECT_CLASS + " w-full normal-case tracking-normal"}
              aria-autocomplete="list"
              aria-controls={title.replace(/\s+/g, "-").toLowerCase() + "-search-list"}
            />
          </div>
          <ul
            id={title.replace(/\s+/g, "-").toLowerCase() + "-search-list"}
            className="max-h-64 overflow-auto py-1"
            role="listbox"
          >
            {shown.map((name, idx) => {
              const isAllOpt = name === "all";
              const text = isAllOpt ? allLabel : name;
              const selected = isAllOpt ? isAll : value === name;
              const highlighted = idx === active;
              return (
                <li key={isAllOpt ? "__all__" : name}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={
                      "w-full min-h-11 text-left px-3 py-2 text-sm normal-case tracking-normal truncate " +
                      (highlighted ? "bg-m-dark text-white" : "text-m-text hover:bg-m-dark")
                    }
                    onMouseEnter={() => setHi(idx)}
                    onClick={() => pick(isAllOpt ? "all" : name)}
                    title={text}
                  >
                    {text}
                  </button>
                </li>
              );
            })}
            {!shown.length ? (
              <li className="px-2 py-2 text-xs text-m-text-muted normal-case">No matching options</li>
            ) : null}
          </ul>
        </div>
      ) : null}
    </div>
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
        <div className="absolute left-0 top-full z-40 mt-1 w-64 rounded-xl border border-m-border bg-m-card shadow-xl">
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
                  <label className="flex items-center gap-2 min-h-11 px-3 py-2 text-sm normal-case tracking-normal text-m-text hover:bg-m-dark cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(name)}
                      className="accent-m-accent"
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
