"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { identityMatchesSearch } from "../lib/demo/nameSearch";
import { useDemoMode } from "../lib/demo/useDemoMode";

export type EntityOption = {
  id: string;
  name: string;
  sub?: string;
};

function optionText(value: unknown) {
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (value && typeof value === "object") {
    const row = value as { name?: unknown; salesman?: unknown; id?: unknown };
    if (typeof row.name === "string" || typeof row.name === "number") return String(row.name);
    if (typeof row.salesman === "string" || typeof row.salesman === "number") return String(row.salesman);
    if (typeof row.id === "string" || typeof row.id === "number") return String(row.id);
  }
  return "";
}

export default function EntityChooser({
  label,
  placeholder,
  emptyLabel,
  noneLabel,
  options,
  value,
  selectedName,
  onChange,
}: {
  label: string;
  placeholder: string;
  emptyLabel: string;
  noneLabel: string;
  options: EntityOption[];
  value: string;
  selectedName?: string;
  onChange: (id: string) => void;
}) {
  const { enabled: demoMode } = useDemoMode();
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const [browsing, setBrowsing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const needle = q.trim().toLowerCase();

  const shown = useMemo(
    function () {
      const out: EntityOption[] = [];
      for (let i = 0; i < options.length; i++) {
        const row = options[i];
        if (
          identityMatchesSearch({
            needle: needle,
            demo: demoMode,
            displayName: optionText(row && row.name),
            extraDisplay: optionText(row && row.sub),
            rawId: optionText(row && row.id),
          })
        ) {
          out.push(row);
          if (out.length >= 80) break;
        }
      }
      return out;
    },
    [options, needle, demoMode]
  );

  const selected = useMemo(
    function () {
      for (let i = 0; i < options.length; i++) {
        if (options[i].id === value) return options[i];
      }
      return null;
    },
    [options, value]
  );

  const active = shown.length ? (hi < shown.length ? hi : 0) : -1;
  const selectedTitle = selected ? optionText(selected.name) : selectedName || value;
  const collapsed = !!value && !browsing && !!(selected || selectedName);

  useEffect(() => {
    setHi(0);
  }, [needle]);

  useEffect(() => {
    if (value) {
      setBrowsing(false);
      setQ("");
    }
  }, [value]);

  useEffect(() => {
    if (browsing && inputRef.current) inputRef.current.focus();
  }, [browsing]);

  function pick(id: string) {
    onChange(id);
    setQ("");
    setBrowsing(false);
    if (inputRef.current) inputRef.current.blur();
  }

  return (
    <div className="w-full max-w-xl">
      <label className="block text-[11px] uppercase tracking-wider text-m-text-muted mb-1.5 font-medium">{label}</label>
      {collapsed ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-m-border bg-m-card px-3 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-white">{selectedTitle}</p>
            {selected && selected.sub ? <p className="truncate text-xs text-m-text-muted">{selected.sub}</p> : null}
          </div>
          <button
            type="button"
            className="shrink-0 min-h-9 rounded-lg border border-m-border px-2.5 text-xs font-medium text-white hover:border-m-accent/70"
            onClick={function () {
              setBrowsing(true);
            }}
          >
            Change
          </button>
        </div>
      ) : (
        <>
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
                if (active >= 0 && shown[active]) pick(shown[active].id);
              }
            }}
            placeholder={placeholder}
            className="ui-input"
            aria-label={placeholder}
          />
          <p className="text-xs text-m-text-muted mt-1">{selected || selectedName ? "Choose a different " + label.toLowerCase() : noneLabel}</p>
          <ul className="mt-2 max-h-48 overflow-auto rounded-xl border border-m-border bg-m-card">
            {shown.map(function (row, idx) {
              const isSel = row.id === value;
              const highlighted = idx === active;
              return (
                <li key={row.id}>
                  <button
                    type="button"
                    onMouseEnter={() => setHi(idx)}
                    onClick={() => pick(row.id)}
                    className={
                      "w-full min-h-11 text-left px-3 py-2.5 text-sm flex items-center justify-between gap-2 " +
                      (highlighted || isSel ? "bg-m-dark text-white" : "text-m-text hover:bg-m-dark")
                    }
                  >
                    <span className={"truncate " + (isSel ? "text-m-accent font-medium" : "")}>{optionText(row.name)}</span>
                    {optionText(row.sub) ? <span className="text-xs text-m-text-muted shrink-0">{optionText(row.sub)}</span> : null}
                  </button>
                </li>
              );
            })}
            {!shown.length ? <li className="px-3 py-2 text-xs text-m-text-muted">{emptyLabel}</li> : null}
          </ul>
        </>
      )}
    </div>
  );
}
