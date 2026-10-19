"use client";
// @ts-nocheck

import { useEffect, useRef, useState } from "react";
import { identityMatchesSearch } from "../lib/demo/nameSearch";
import { overlayFilterOption } from "../lib/demo/overlay";
import { useDemoMode } from "../lib/demo/useDemoMode";
import { formatCount, formatMoney, formatNumber } from "../lib/format/display";
import { humanizeFieldLabel } from "../lib/format/labels";

function optionValue(opt: unknown): string {
  if (opt == null) return "";
  if (typeof opt === "string" || typeof opt === "number") return String(opt);
  if (typeof opt === "object") {
    const rec = opt as { value?: unknown; id?: unknown; label?: unknown };
    return String(rec.value || rec.id || "");
  }
  return "";
}

function optionIndex(options: unknown[], value: string): number {
  for (let i = 0; i < options.length; i++) {
    if (optionValue(options[i]) === value) return i;
  }
  return -1;
}

function filterTitle(title: string) {
  return humanizeFieldLabel(title) || title;
}

function useFilterOptionLabel(title: string) {
  const { enabled } = useDemoMode();
  return function (opt: unknown) {
    if (opt && typeof opt === "object") {
      const rec = opt as { label?: unknown; name?: unknown };
      if (rec.label) return String(rec.label);
      if (rec.name) return String(rec.name);
    }
    const value = optionValue(opt);
    if (!enabled) return value;
    return overlayFilterOption(title, value);
  };
}

function optionMatchesNeedle(name: string, display: string, needle: string, demo?: boolean) {
  return identityMatchesSearch({
    needle: needle,
    demo: !!demo,
    displayName: display,
    rawId: name,
    rawName: name,
  });
}

const SELECT_CLASS =
  "min-h-11 rounded-lg border border-m-border bg-m-dark px-3 py-2 text-sm text-m-text normal-case tracking-normal focus:border-m-accent focus:outline-none focus:ring-2 focus:ring-m-accent/25";

export type FilterOption =
  | string
  | { value?: string; id?: string; label?: string; name?: string; tenant?: string };

export function FilterSelect({
  title,
  value,
  options,
  allLabel,
  onChange,
}: {
  title: string;
  value: string;
  options: FilterOption[];
  allLabel: string;
  onChange: (value: string) => void;
}) {
  const optionLabel = useFilterOptionLabel(title);
  return (
    <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
      {filterTitle(title)}
      <select value={value || "all"} onChange={(e) => onChange(e.target.value)} className={SELECT_CLASS} title={filterTitle(title)}>
        <option value="all">{allLabel}</option>
        {value && value !== "all" && optionIndex(options, value) === -1 ? (
          <option value={value}>{optionLabel(value)}</option>
        ) : null}
        {options.map((opt) => {
          const name = optionValue(opt);
          return (
            <option key={name} value={name}>
              {optionLabel(opt)}
            </option>
          );
        })}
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
  options: FilterOption[];
  allLabel: string;
  onChange: (value: string) => void;
  searchPlaceholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { enabled: demoMode } = useDemoMode();
  const optionLabel = useFilterOptionLabel(title);
  const isAll = !value || value === "all";
  const selectedIdx = optionIndex(options, value);
  const label = isAll ? allLabel : optionLabel(selectedIdx >= 0 ? options[selectedIdx] : value);
  const shown: string[] = [];
  const needle = q.trim().toLowerCase();
  if (!needle || allLabel.toLowerCase().indexOf(needle) >= 0) shown.push("all");
  if (value && value !== "all" && optionIndex(options, value) === -1) {
    if (optionMatchesNeedle(value, optionLabel(value), needle, demoMode)) shown.push(value);
  }
  for (let i = 0; i < options.length; i++) {
    const name = optionValue(options[i]);
    if (optionMatchesNeedle(name, optionLabel(options[i]), needle, demoMode)) shown.push(name);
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
      {filterTitle(title)}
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
              const optIdx = optionIndex(options, name);
              const text = isAllOpt ? allLabel : optionLabel(optIdx >= 0 ? options[optIdx] : name);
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
  fullWidth = false,
  inline = false,
  deferApply = false,
}: {
  title: string;
  values: string[];
  options: FilterOption[];
  allLabel: string;
  onChange: (values: string[]) => void;
  countNoun?: string;
  searchPlaceholder?: string;
  fullWidth?: boolean;
  inline?: boolean;
  deferApply?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState<string[]>(values);
  const rootRef = useRef<HTMLDivElement>(null);
  const { enabled: demoMode } = useDemoMode();
  const optionLabel = useFilterOptionLabel(title);
  const selected = deferApply && open ? draft : values;
  const isAll = selected.length === 0;
  const shown: string[] = [];
  const needle = q.trim().toLowerCase();
  for (let i = 0; i < options.length; i++) {
    const name = optionValue(options[i]);
    if (optionMatchesNeedle(name, optionLabel(options[i]), needle, demoMode)) shown.push(name);
  }
  for (let i = 0; i < selected.length; i++) {
    if (optionIndex(options, selected[i]) < 0 && shown.indexOf(selected[i]) < 0) shown.push(selected[i]);
  }
  const singleIdx = values.length === 1 ? optionIndex(options, values[0]) : -1;
  const label =
    values.length === 0
      ? allLabel
      : values.length === 1
        ? optionLabel(singleIdx >= 0 ? options[singleIdx] : values[0])
        : values.length + " " + countNoun;

  useEffect(() => {
    if (!open) return;
    setQ("");
    setDraft(values.slice());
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

  function emit(next: string[]) {
    if (options.length && next.length >= options.length) onChange([]);
    else onChange(next);
  }

  function displayForValue(name: string) {
    const idx = optionIndex(options, name);
    return optionLabel(idx >= 0 ? options[idx] : name);
  }

  function toggle(name: string) {
    const current = deferApply ? draft : values;
    const baseIsAll = current.length === 0;
    let next: string[] = [];
    if (baseIsAll) {
      next = [name];
    } else {
      let found = false;
      for (let i = 0; i < current.length; i++) {
        if (current[i] === name) found = true;
        else next.push(current[i]);
      }
      if (!found) next.push(name);
    }
    if (options.length && next.length >= options.length) next = [];
    if (deferApply) setDraft(next);
    else emit(next);
  }

  function clear() {
    if (deferApply) setDraft([]);
    else onChange([]);
  }

  function apply() {
    emit(draft);
    setOpen(false);
  }

  const menuClass = inline
    ? "relative z-40 mt-1 w-full rounded-xl border border-m-border bg-m-card shadow-xl"
    : "absolute left-0 top-full z-40 mt-1 w-64 rounded-xl border border-m-border bg-m-card shadow-xl";

  return (
    <div
      ref={rootRef}
      className={
        "relative flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted" +
        (fullWidth ? " w-full" : "")
      }
    >
      {filterTitle(title)}
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className={
          SELECT_CLASS +
          (fullWidth ? " w-full min-h-11 " : " min-w-[11rem] ") +
          "text-left flex items-center justify-between gap-2 normal-case tracking-normal"
        }
        aria-haspopup="listbox"
        aria-expanded={open}
        title={values.length ? values.map(displayForValue).join(", ") : allLabel}
      >
        <span className="truncate">{label}</span>
        <span className="text-m-text-muted">{open ? "▴" : "▾"}</span>
      </button>
      {open ? (
        <div className={menuClass}>
          <div className="p-2 border-b border-m-border">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={searchPlaceholder}
              className={SELECT_CLASS + " w-full normal-case tracking-normal"}
            />
          </div>
          <div className="flex items-center justify-between px-2 py-1.5 border-b border-m-border text-[10px]">
            <button type="button" className="text-m-accent hover:underline" onClick={clear}>
              Clear
            </button>
            <span className="text-m-text-muted normal-case tracking-normal">
              {isAll ? "Showing all" : selected.length + " selected"}
            </span>
          </div>
          <ul className="max-h-64 overflow-auto py-1" role="listbox" aria-multiselectable="true">
            {shown.map((name) => {
              const checked = !isAll && selected.indexOf(name) >= 0;
              return (
                <li key={name}>
                  <label className="flex items-center gap-2 min-h-11 px-3 py-2 text-sm normal-case tracking-normal text-m-text hover:bg-m-dark cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(name)}
                      className="accent-m-accent"
                    />
                    <span className="truncate">{displayForValue(name)}</span>
                  </label>
                </li>
              );
            })}
            {!shown.length ? <li className="px-2 py-2 text-xs text-m-text-muted normal-case">No matching groups</li> : null}
          </ul>
          {deferApply ? (
            <div className="flex items-center justify-end gap-2 px-2 py-2 border-t border-m-border">
              <button
                type="button"
                className="text-[10px] uppercase tracking-wide text-m-text-muted hover:text-white"
                onClick={() => setOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="px-2 py-1 rounded bg-m-accent text-m-on-accent text-[10px] uppercase tracking-wide"
                onClick={apply}
              >
                Apply
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function compactMoney(n: number) {
  return formatMoney(n, { compact: true, empty: "$0" });
}

export function compactCount(n: number) {
  return formatCount(n, "0");
}

export function compactQty(n: number) {
  return formatNumber(n, { digits: 0, empty: "0" });
}

export function clip(text: string, n: number) {
  const value = String(text || "");
  if (value.length <= n) return value;
  return value.slice(0, n - 1) + "…";
}
