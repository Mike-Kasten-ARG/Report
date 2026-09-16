"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import type { DigInDriver, DigInModel } from "../lib/scorecardDigIn";

function signedPts(value: number) {
  const sign = value > 0 ? "+" : "";
  return sign + value.toFixed(1) + " pts";
}

function DriverList({
  title,
  empty,
  rows,
  tone,
}: {
  title: string;
  empty: string;
  rows: DigInDriver[];
  tone: "hurt" | "help";
}) {
  const color = tone === "hurt" ? "text-red-400" : "text-green-400";
  return (
    <div>
      <p className="text-[11px] uppercase tracking-wide text-m-text-muted mb-2">{title}</p>
      {rows.length === 0 ? (
        <p className="text-sm text-m-text-muted">{empty}</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((row) => (
            <li key={row.id} className="bg-m-card border border-m-border rounded-md p-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm text-white font-medium">{row.name}</p>
                  <p className="text-xs text-m-text-muted mt-0.5">{row.detail}</p>
                </div>
                <p className={"text-sm font-semibold whitespace-nowrap " + color}>{signedPts(row.delta)}</p>
              </div>
              <p className="text-[11px] text-m-text-muted mt-1">
                {row.scoreLabel}
                {" · "}
                {row.contribution.toFixed(1)} points in the mix
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ScorecardDigInDrawer({
  open,
  onClose,
  model,
  labelledBy,
  panelId,
}: {
  open: boolean;
  onClose: () => void;
  model: DigInModel;
  labelledBy: string;
  panelId: string;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(function () {
      if (closeRef.current) closeRef.current.focus();
    }, 0);
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return function () {
      window.clearTimeout(timer);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      if (previous && typeof previous.focus === "function") previous.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  const lookback = model.lookback;
  const lookbackText =
    lookback && lookback.delta != null && Number.isFinite(lookback.delta)
      ? signedPts(lookback.delta) + " " + (lookback.label || "vs last month")
      : lookback && lookback.label
        ? "No " + lookback.label.replace(/^vs\s+/, "") + " comparison"
        : "";

  return (
    <div className="fixed inset-0 z-[60] flex justify-end">
      <button type="button" className="hidden sm:block flex-1 bg-black/50" onClick={onClose} aria-label="Close Dig in" />
      <section
        id={panelId}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className="w-full sm:max-w-lg h-dvh max-h-dvh bg-m-dark border-l border-m-border flex flex-col shadow-2xl"
        style={{
          paddingTop: "env(safe-area-inset-top, 0px)",
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
        }}
      >
        <header className="p-4 border-b border-m-border flex items-start justify-between gap-3">
          <div>
            <h2 id={labelledBy} className="text-lg font-bold text-white">
              {model.title}
            </h2>
            {model.subtitle ? <p className="text-xs text-m-text-muted mt-0.5">{model.subtitle}</p> : null}
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="shrink-0 h-11 px-3 rounded border border-m-border text-m-text-muted hover:text-white focus:outline-none focus:ring-2 focus:ring-m-accent"
            aria-label="Close"
          >
            Close
          </button>
        </header>
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          <section className="bg-m-card border border-m-border rounded-lg p-4">
            <p className="text-[11px] uppercase tracking-wide text-m-text-muted mb-2">Score snapshot</p>
            <p className="text-white text-lg font-semibold">
              {model.letter ? model.letter + " · " : ""}
              {model.score == null ? "—" : model.score.toFixed(1) + " / 100"}
            </p>
            {model.vsLabel ? <p className="text-sm text-m-text-muted mt-1">vs {model.vsLabel}</p> : null}
            {lookbackText ? <p className="text-sm text-white mt-1">{lookbackText}</p> : null}
            {model.windowLabel ? <p className="text-xs text-m-text-muted mt-1">{model.windowLabel}</p> : null}
          </section>

          {model.summary ? (
            <section className="bg-m-card border border-m-border rounded-lg p-4">
              <p className="text-[11px] uppercase tracking-wide text-m-text-muted mb-2">Why this score</p>
              <p className="text-sm text-white leading-relaxed">{model.summary}</p>
            </section>
          ) : null}

          <section>
            <p className="text-[11px] uppercase tracking-wide text-m-text-muted mb-3">Top drivers</p>
            <div className="space-y-4">
              <DriverList
                title="Hurting the score"
                empty="No lagging weighted metrics in this mix."
                rows={model.driversHurt}
                tone="hurt"
              />
              <DriverList
                title="Helping the score"
                empty="No leading weighted metrics in this mix."
                rows={model.driversHelp}
                tone="help"
              />
            </div>
          </section>

          <section>
            <p className="text-[11px] uppercase tracking-wide text-m-text-muted mb-2">Movers</p>
            {model.movers.length === 0 ? (
              <p className="text-sm text-m-text-muted">No month-over-month or versus-last-year changes in this payload.</p>
            ) : (
              <ul className="space-y-2">
                {model.movers.map((mover) => (
                  <li
                    key={mover.id + "-" + mover.label}
                    className="bg-m-card border border-m-border rounded-md p-3 flex items-start justify-between gap-3"
                  >
                    <p className="text-sm text-white">{mover.name}</p>
                    <p
                      className={
                        "text-sm font-medium whitespace-nowrap " +
                        (mover.direction === "up" ? "text-green-400" : "text-red-400")
                      }
                    >
                      {mover.direction === "up" ? "↑ " : "↓ "}
                      {mover.label}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <p className="text-[11px] uppercase tracking-wide text-m-text-muted mb-2">Deep links</p>
            {model.links.length === 0 ? (
              <p className="text-sm text-m-text-muted">No related dashes for this scorecard.</p>
            ) : (
              <ul className="space-y-1">
                {model.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="text-sm text-m-accent hover:text-white underline-offset-2 hover:underline focus:outline-none focus:ring-2 focus:ring-m-accent rounded"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </section>
    </div>
  );
}

const FALLBACK_MODEL: DigInModel = {
  title: "Why this score",
  kind: "Sales",
  subtitle: "",
  letter: "",
  score: null,
  vsLabel: "",
  windowLabel: "",
  lookback: null,
  summary: "",
  driversHurt: [],
  driversHelp: [],
  movers: [],
  links: [],
};

export function ScorecardDigIn({
  model,
  className,
}: {
  model: DigInModel | null;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const panelId = useId();
  const onClose = useCallback(function () {
    setOpen(false);
  }, []);

  const resolved = model || FALLBACK_MODEL;

  return (
    <>
      <button
        type="button"
        className={
          "inline-flex items-center justify-center min-h-11 px-4 py-2 rounded-md bg-m-accent text-m-on-accent text-sm font-semibold hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-white focus:ring-offset-2 focus:ring-offset-m-card " +
          (className || "")
        }
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={panelId}
        onClick={function () {
          setOpen(true);
        }}
      >
        Dig in
      </button>
      <ScorecardDigInDrawer
        open={open}
        onClose={onClose}
        model={resolved}
        labelledBy={titleId}
        panelId={panelId}
      />
    </>
  );
}
