"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import type { SavedPrompt } from "../lib/askSaved/types";
import { askUiFromMode } from "../lib/askSaved/normalize";
import { openAskMike } from "../lib/askMikeOpen";
import {
  collectionsAskContextNote,
  collectionsAskStarters,
  collectionsAskSurface,
} from "../lib/collections/askMike";
import AskMikeSaved from "./AskMikeSaved";

/**
 * Light Ask Mike strip on Collections pages.
 * Saved list + Run reuse AskMikeSaved (schedules included). Does not replace page cores.
 */
export default function CollectionsAskMikePanel() {
  const pathname = usePathname() || "";
  const surface = collectionsAskSurface(pathname);
  const starters = collectionsAskStarters(surface);
  const [savedOpen, setSavedOpen] = useState(false);
  const [composing, setComposing] = useState(false);

  function rerunSaved(item: SavedPrompt) {
    const nextMode = askUiFromMode(item.mode);
    setSavedOpen(false);
    setComposing(true);
    void fetch("/api/ask/saved/" + item.id, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lastUsed: true }),
    }).catch(function () {
      return null;
    });
    openAskMike(item.prompt, { predict: nextMode === "predict" });
    window.setTimeout(function () {
      setComposing(false);
    }, 400);
  }

  return (
    <section
      aria-label="Ask Mike in Collections"
      className="mb-5 overflow-hidden rounded-xl border border-m-accent/35 bg-gradient-to-br from-m-card via-m-card/90 to-m-dark"
    >
      <div className="flex flex-wrap items-center gap-2 px-3 py-3">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-medium uppercase tracking-wide text-m-accent">Ask Mike desk</p>
          <p className="text-sm font-semibold text-white">{collectionsAskContextNote(surface)}</p>
          <p className="text-[11px] text-m-text-muted">
            Master-only. Answers from aging, letters, follow-ups, PTP, notes, over-promise, and letterhead — not BI sales.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={function () {
              setSavedOpen(!savedOpen);
            }}
            aria-expanded={savedOpen}
            aria-controls="ask-mike-saved"
            className={
              "min-h-9 px-3 py-1.5 rounded-full border text-[11px] " +
              (savedOpen
                ? "border-m-accent bg-m-accent text-m-on-accent"
                : "border-m-border text-m-text-muted hover:text-white")
            }
          >
            Saved
          </button>
          <button
            type="button"
            onClick={function () {
              openAskMike("", { saved: savedOpen });
            }}
            className="min-h-9 px-3 py-1.5 rounded-full bg-m-accent text-m-on-accent text-[11px] font-semibold"
          >
            Ask
          </button>
        </div>
      </div>
      {!savedOpen ? (
        <div className="flex flex-wrap gap-1.5 border-t border-m-border/70 px-3 py-2.5">
          {starters.map(function (starter) {
            return (
              <button
                key={starter.label}
                type="button"
                onClick={function () {
                  openAskMike(starter.question);
                }}
                className="min-h-8 text-[11px] px-2.5 py-1 rounded-full border border-m-border bg-m-dark/40 text-m-text hover:text-white hover:border-m-accent/60"
              >
                {starter.label}
              </button>
            );
          })}
        </div>
      ) : null}
      <AskMikeSaved
        open={savedOpen}
        currentPrompt=""
        currentUiMode="ask"
        composing={composing}
        draftTick={0}
        onRerun={rerunSaved}
      />
    </section>
  );
}
