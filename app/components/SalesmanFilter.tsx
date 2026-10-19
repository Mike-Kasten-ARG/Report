"use client";

import { useEffect, useRef, useState } from "react";
import { identityMatchesSearch } from "../lib/demo/nameSearch";
import { overlaySalesmanCode, overlaySalesmanName } from "../lib/demo/overlay";
import { usePathname } from "next/navigation";
import { useDemoMode } from "../lib/demo/useDemoMode";
import {
  formatSeasonalSalesmanLabel,
  formatSeasonalSalesmanOptionLabel,
  isSeasonalNoShowPath,
} from "../lib/seasonalSalesmanLabel";
import {
  displaySalesmanSelection,
  formatSalesmanOptionLabel,
  isReadOnlySalesmanFilter,
  normalizeSalesmanOptions,
  salesmanAllOptionLabel,
  salesmanCodeForOverlay,
  salesmanOptionByValue,
  type SalesmanFilterOption,
} from "../lib/salesmanFilterUi";

const SELECT_CLASS =
  "min-h-11 rounded-lg border border-m-border bg-m-dark px-3 py-2 text-sm text-m-text normal-case tracking-normal focus:border-m-accent focus:outline-none focus:ring-2 focus:ring-m-accent/25";

function optionMatches(opt: SalesmanFilterOption, display: string, needle: string, demo: boolean) {
  return identityMatchesSearch({
    needle: needle,
    demo: demo,
    displayName: display,
    rawId: opt.value,
    rawName: opt.label,
  });
}

export default function SalesmanFilter({
  options,
  values,
  userType,
  assignedCodes,
  onChange,
  allLabel,
  fullWidth = true,
  inline = true,
}: {
  options: Array<SalesmanFilterOption | string>;
  values: string[];
  userType?: string | null;
  assignedCodes?: string[] | null;
  onChange: (values: string[]) => void;
  allLabel?: string;
  fullWidth?: boolean;
  inline?: boolean;
}) {
  const { enabled: demoMode } = useDemoMode();
  const pathname = usePathname();
  const seasonal = isSeasonalNoShowPath(pathname);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState<string[]>(values);
  const rootRef = useRef<HTMLDivElement>(null);
  const resolved = normalizeSalesmanOptions(options);
  const resolvedAll = allLabel || salesmanAllOptionLabel(userType);
  const readOnly = isReadOnlySalesmanFilter({
    userType: userType,
    assignedCodes: assignedCodes,
    options: resolved,
  });
  const selected = open ? draft : values;
  const isAll = selected.length === 0;

  function displayFor(opt: SalesmanFilterOption | string) {
    if (typeof opt === "string") {
      const match = salesmanOptionByValue(resolved, opt);
      if (match) return displayFor(match);
      if (seasonal) {
        if (!demoMode) return formatSeasonalSalesmanOptionLabel(opt);
        const code = salesmanCodeForOverlay(opt);
        const colon = opt.indexOf(":");
        return formatSeasonalSalesmanLabel({
          code: overlaySalesmanCode(code),
          name: overlaySalesmanName(code),
          tenantTag: colon > 0 ? opt.slice(0, colon) : "",
        });
      }
      if (!demoMode) return opt;
      const code = salesmanCodeForOverlay(opt);
      return overlaySalesmanName(code) + " (" + overlaySalesmanCode(code) + ")";
    }
    if (seasonal) {
      if (!demoMode) return formatSeasonalSalesmanOptionLabel(opt);
      const code = salesmanCodeForOverlay(opt.value);
      const colon = String(opt.value || "").indexOf(":");
      return formatSeasonalSalesmanLabel({
        code: overlaySalesmanCode(code),
        name: overlaySalesmanName(code),
        tenantTag: colon > 0 ? String(opt.value).slice(0, colon) : "",
      });
    }
    if (!demoMode) return formatSalesmanOptionLabel(opt);
    const code = salesmanCodeForOverlay(opt.value);
    return overlaySalesmanName(code) + " (" + overlaySalesmanCode(code) + ")";
  }

  const shown: SalesmanFilterOption[] = [];
  const needle = q.trim().toLowerCase();
  for (let i = 0; i < resolved.length; i++) {
    const opt = resolved[i];
    if (optionMatches(opt, displayFor(opt), needle, demoMode)) shown.push(opt);
  }
  for (let i = 0; i < selected.length; i++) {
    if (!salesmanOptionByValue(resolved, selected[i]) && !salesmanOptionByValue(shown, selected[i])) {
      shown.push({ value: selected[i], label: selected[i] });
    }
  }

  const triggerLabel = displaySalesmanSelection(
    values,
    resolved.map(function (opt) {
      return { value: opt.value, label: displayFor(opt) };
    }),
    resolvedAll
  );

  useEffect(
    function () {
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
      return function () {
        document.removeEventListener("mousedown", onDoc);
        document.removeEventListener("keydown", onKey);
      };
    },
    [open, values]
  );

  function emit(next: string[]) {
    if (resolved.length && next.length >= resolved.length) onChange([]);
    else onChange(next);
  }

  function toggle(name: string) {
    const current = draft;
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
    if (resolved.length && next.length >= resolved.length) next = [];
    setDraft(next);
  }

  function apply() {
    emit(draft);
    setOpen(false);
  }

  function clearAll() {
    onChange([]);
    setDraft([]);
    setOpen(false);
  }

  function remove(name: string) {
    const next: string[] = [];
    for (let i = 0; i < values.length; i++) {
      if (values[i] !== name) next.push(values[i]);
    }
    emit(next);
  }

  const readonlyOption =
    resolved[0] ||
    (Array.isArray(assignedCodes) && assignedCodes[0]
      ? { value: String(assignedCodes[0]), label: String(assignedCodes[0]) }
      : null);
  const menuClass = inline
    ? "relative z-40 mt-1 w-full rounded-xl border border-m-border bg-m-card shadow-xl"
    : "absolute left-0 top-full z-40 mt-1 w-64 rounded-xl border border-m-border bg-m-card shadow-xl";

  if (readOnly) {
    return (
      <div className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted" data-testid="salesman-filter" data-readonly="true">
        Salesman
        <div
          className={SELECT_CLASS + " flex items-center " + (fullWidth ? "w-full " : "")}
          title={readonlyOption ? displayFor(readonlyOption) : resolvedAll}
        >
          <span className="truncate normal-case tracking-normal text-white">
            {readonlyOption ? displayFor(readonlyOption) : resolvedAll}
          </span>
        </div>
        <div className="mt-1 flex flex-wrap gap-1" data-testid="salesman-filter-chips">
          <span
            className="inline-flex max-w-full items-center rounded-full border border-m-border bg-m-card/50 px-2 py-0.5 text-[11px] leading-4 text-white normal-case tracking-normal"
            data-testid="salesman-filter-chip"
          >
            {readonlyOption ? displayFor(readonlyOption) : resolvedAll}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      className={"relative flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted" + (fullWidth ? " w-full" : "")}
      data-testid="salesman-filter"
    >
      Salesman
      <button
        type="button"
        onClick={function () {
          setOpen(!open);
        }}
        className={
          SELECT_CLASS +
          (fullWidth ? " w-full min-h-11 " : " min-w-[11rem] ") +
          "text-left flex items-center justify-between gap-2 normal-case tracking-normal"
        }
        aria-haspopup="listbox"
        aria-expanded={open}
        data-testid="salesman-filter-trigger"
        title={values.length ? values.map(displayFor).join(", ") : resolvedAll}
      >
        <span className="truncate">{triggerLabel}</span>
        <span className="text-m-text-muted">{open ? "▴" : "▾"}</span>
      </button>
      {open ? (
        <div className={menuClass}>
          <div className="p-2 border-b border-m-border">
            <input
              value={q}
              onChange={function (e) {
                setQ(e.target.value);
              }}
              placeholder="Search salesman name or code"
              className={SELECT_CLASS + " w-full normal-case tracking-normal"}
            />
          </div>
          <div className="flex items-center justify-between px-2 py-1.5 border-b border-m-border text-[10px]">
            <button type="button" className="text-m-accent hover:underline" onClick={clearAll} data-testid="salesman-filter-clear">
              Clear
            </button>
            <span className="text-m-text-muted normal-case tracking-normal">
              {isAll ? "Showing " + resolvedAll.toLowerCase() : selected.length + " selected"}
            </span>
          </div>
          <ul className="max-h-64 overflow-auto py-1" role="listbox" aria-multiselectable="true">
            {!needle || resolvedAll.toLowerCase().indexOf(needle) >= 0 ? (
              <li>
                <label className="flex items-center gap-2 min-h-11 px-3 py-2 text-sm normal-case tracking-normal text-m-text hover:bg-m-dark cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isAll}
                    onChange={function () {
                      setDraft([]);
                    }}
                    className="accent-m-accent"
                    data-testid="salesman-filter-all"
                  />
                  <span className="truncate">{resolvedAll}</span>
                </label>
              </li>
            ) : null}
            {shown.map(function (opt) {
              const checked = !isAll && selected.indexOf(opt.value) >= 0;
              return (
                <li key={opt.value}>
                  <label className="flex items-center gap-2 min-h-11 px-3 py-2 text-sm normal-case tracking-normal text-m-text hover:bg-m-dark cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={function () {
                        toggle(opt.value);
                      }}
                      className="accent-m-accent"
                    />
                    <span className="truncate">{displayFor(opt)}</span>
                  </label>
                </li>
              );
            })}
            {!shown.length && needle && resolvedAll.toLowerCase().indexOf(needle) < 0 ? (
              <li className="px-2 py-2 text-xs text-m-text-muted normal-case">No matching salesmen</li>
            ) : null}
          </ul>
          <div className="flex items-center justify-end gap-2 px-2 py-2 border-t border-m-border">
            <button
              type="button"
              className="text-[10px] uppercase tracking-wide text-m-text-muted hover:text-white"
              onClick={function () {
                setOpen(false);
              }}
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
        </div>
      ) : null}
      <div className="mt-1 flex flex-wrap gap-1" data-testid="salesman-filter-chips">
        {values.length === 0 ? (
          <span className="inline-flex max-w-full items-center rounded-full border border-m-border bg-m-card/50 px-2 py-0.5 text-[11px] leading-4 text-m-text normal-case tracking-normal">
            {resolvedAll}
          </span>
        ) : (
          values.map(function (code) {
            return (
              <button
                key={code}
                type="button"
                onClick={function () {
                  remove(code);
                }}
                title={"Remove " + displayFor(code)}
                data-testid="salesman-filter-chip"
                className="inline-flex max-w-full items-center gap-1 rounded-full border border-m-accent/40 bg-m-accent/10 px-2 py-0.5 text-[11px] leading-4 text-white normal-case tracking-normal hover:border-m-accent"
              >
                <span className="min-w-0 truncate">{displayFor(code)}</span>
                <span aria-hidden="true" className="text-m-text-muted">
                  x
                </span>
              </button>
            );
          })
        )}
        {values.length ? (
          <button
            type="button"
            onClick={clearAll}
            className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold normal-case tracking-normal text-m-accent hover:text-white"
            data-testid="salesman-filter-clear-all"
          >
            Clear
          </button>
        ) : null}
      </div>
    </div>
  );
}
