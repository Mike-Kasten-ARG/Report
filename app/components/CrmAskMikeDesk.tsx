"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import type { SavedPrompt } from "../lib/askSaved/types";
import { askUiFromMode } from "../lib/askSaved/normalize";
import { openAskMike } from "../lib/askMikeOpen";
import { crmAskContextNote, crmAskStarters, crmAskSurface } from "../lib/crm/askMike";
import AskMikeSaved from "./AskMikeSaved";

/**
 * Pipeline desk on every master-only CRM route.
 * Saved list + Run reuse AskMikeSaved. Does not replace page cores.
 */
export function CrmAskMikeButton() {
  return (
    <button
      type="button"
      onClick={function () {
        openAskMike("");
      }}
      className="inline-flex min-h-11 shrink-0 items-center rounded-lg bg-m-accent px-3 text-sm font-semibold text-m-on-accent hover:opacity-90"
      title="Ask Mike CRM"
    >
      Ask Mike
    </button>
  );
}

export default function CrmAskMikeDesk() {
  const pathname = usePathname() || "";
  const surface = crmAskSurface(pathname);
  const starters = crmAskStarters(surface);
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
      aria-label="Ask Mike in CRM"
      className="border-t border-m-accent/25 bg-gradient-to-r from-m-dark via-m-card/80 to-m-dark"
    >
      <div className="flex flex-wrap items-center gap-2 px-3 py-2.5 sm:px-6">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-m-accent">Pipeline desk</p>
          <p className="text-sm font-semibold text-white">{crmAskContextNote(surface)}</p>
          <p className="text-[11px] text-m-text-muted">
            Master-only. Accounts, contacts, prospects, opps/quotes, open-opps dash, and audit — not BI sales, not
            Collections.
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
          <button
            type="button"
            onClick={function () {
              openAskMike("", { predict: true, saved: savedOpen });
            }}
            className="min-h-9 px-3 py-1.5 rounded-full border border-m-border text-m-text-muted text-[11px] font-semibold hover:text-white hover:border-m-accent/60"
          >
            Predict
          </button>
        </div>
      </div>
      {!savedOpen ? (
        <div className="flex flex-wrap gap-1.5 border-t border-m-border/60 px-3 py-2 sm:px-6">
          {starters.map(function (starter) {
            return (
              <button
                key={starter.label}
                type="button"
                onClick={function () {
                  openAskMike(starter.question);
                }}
                className="min-h-8 text-[11px] px-2.5 py-1 rounded-full border border-m-border bg-m-dark/50 text-m-text hover:text-white hover:border-m-accent/60"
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
