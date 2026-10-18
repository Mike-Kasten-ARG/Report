"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { identityMatchesSearch } from "../lib/demo/nameSearch";
import { useDemoMode } from "../lib/demo/useDemoMode";

export type EntityOption = {
  id: string;
  name: string;
  sub?: string;
};

export default function EntityChooser({
  label,
  placeholder,
  emptyLabel,
  noneLabel,
  options,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  emptyLabel: string;
  noneLabel: string;
  options: EntityOption[];
  value: string;
  onChange: (id: string) => void;
}) {
  const { enabled: demoMode } = useDemoMode();
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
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
            displayName: row.name,
            extraDisplay: row.sub,
            rawId: row.id,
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

  useEffect(() => {
    setHi(0);
  }, [needle]);

  function pick(id: string) {
    onChange(id);
    setQ("");
    if (inputRef.current) inputRef.current.blur();
  }

  return (
    <div className="w-full max-w-xl">
      <label className="block text-[11px] uppercase tracking-wider text-m-text-muted mb-1.5 font-medium">{label}</label>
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
      {selected ? (
        <p className="text-xs text-m-text-muted mt-1">
          Selected {selected.name}
          {selected.sub ? <span className="text-m-text-muted"> · {selected.sub}</span> : null}
        </p>
      ) : (
        <p className="text-xs text-m-text-muted mt-1">{noneLabel}</p>
      )}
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
                <span className={"truncate " + (isSel ? "text-m-accent font-medium" : "")}>{row.name}</span>
                {row.sub ? <span className="text-xs text-m-text-muted shrink-0">{row.sub}</span> : null}
              </button>
            </li>
          );
        })}
        {!shown.length ? <li className="px-3 py-2 text-xs text-m-text-muted">{emptyLabel}</li> : null}
      </ul>
    </div>
  );
}
