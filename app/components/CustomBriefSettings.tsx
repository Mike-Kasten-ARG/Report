"use client";

import { useState } from "react";
import Link from "next/link";
import { openAskMike } from "../lib/askMikeOpen";
import {
  CUSTOM_BRIEF_PROMPT_MAX,
  addCustomBriefPromptId,
  customBriefAvailableRows,
  customBriefSelectedRows,
  moveCustomBriefPromptId,
  removeCustomBriefPromptId,
} from "../lib/briefing/customBriefShared";
import AskMikeSchedules from "./AskMikeSchedules";

type SavedPromptOption = {
  id: string;
  name: string;
  prompt: string;
  mode?: string;
  missing?: boolean;
};

export default function CustomBriefSettings({
  enabled,
  selectedIds,
  savedPrompts,
  resolvedPrompts,
  customBriefReady,
  customBriefDbError,
  canAskMike,
  hrefSuffix,
  onEnabledChange,
  onSelectedIdsChange,
}: {
  enabled: boolean;
  selectedIds: string[];
  savedPrompts: SavedPromptOption[];
  resolvedPrompts: SavedPromptOption[];
  customBriefReady: boolean;
  customBriefDbError: string | null;
  canAskMike: boolean;
  hrefSuffix: string;
  onEnabledChange: (enabled: boolean) => void;
  onSelectedIdsChange: (ids: string[]) => void;
}) {
  const [schedulePromptId, setSchedulePromptId] = useState<string | null>(null);
  const selected = customBriefSelectedRows(selectedIds, savedPrompts, resolvedPrompts);
  const available = customBriefAvailableRows(selectedIds, savedPrompts);
  const selectedCount = selected.length;
  const atCap = selectedCount >= CUSTOM_BRIEF_PROMPT_MAX;
  const emptyPicks = enabled && selectedCount === 0;
  const schedulePrompts: { id: string; name: string }[] = [];
  const scheduleIds: string[] = [];
  for (let i = 0; i < selected.length; i++) {
    if (selected[i].missing) continue;
    schedulePrompts.push({ id: selected[i].id, name: selected[i].name });
    scheduleIds.push(selected[i].id);
  }

  return (
    <section className="bg-m-card rounded-lg p-5 border border-m-border mb-5">
      <div className="flex items-center justify-between gap-4 mb-3">
        <div>
          <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold">Custom Brief</p>
          <p className="text-sm text-m-text-muted mt-1">
            Pick up to {CUSTOM_BRIEF_PROMPT_MAX} Ask Mike saved prompts for the Custom Brief tab. The Morning Brief
            email includes them on the tenant schedule above. Each prompt can also email on its own Ask Mike
            schedule (same cron, recipients, tenant scope, and send log).
          </p>
        </div>
        <button
          type="button"
          onClick={function () {
            onEnabledChange(!enabled);
          }}
          className={
            "relative inline-flex h-7 w-12 items-center rounded-full transition-colors shrink-0 " +
            (enabled ? "bg-m-accent" : "bg-m-border")
          }
          aria-pressed={!!enabled}
          aria-label="Enable Custom Brief"
        >
          <span
            className={
              "inline-block h-5 w-5 transform rounded-full bg-white transition " +
              (enabled ? "translate-x-6" : "translate-x-1")
            }
          />
        </button>
      </div>
      {customBriefDbError ? <p className="text-sm text-amber-200 mb-3">{customBriefDbError}</p> : null}
      <div className="flex flex-wrap gap-2 mb-4">
        {canAskMike ? (
          <button
            type="button"
            onClick={function () {
              openAskMike("", { saved: true });
            }}
            className="min-h-11 px-3 py-2 rounded border border-m-border text-white text-sm hover:bg-m-dark"
          >
            Open Ask Mike saved prompts
          </button>
        ) : null}
        <Link
          href={"/executive-overview/custom" + hrefSuffix}
          className="min-h-11 inline-flex items-center px-3 py-2 rounded border border-m-border text-white text-sm hover:bg-m-dark"
        >
          View Custom Brief
        </Link>
      </div>

      {emptyPicks ? (
        <div className="rounded-lg border border-m-accent/40 bg-m-accent/10 px-3 py-3 mb-4">
          <p className="text-[11px] uppercase tracking-widest text-m-accent font-semibold">No prompts selected</p>
          <p className="text-sm text-white mt-1">
            Custom Brief is on, but nothing is picked yet. Add up to {CUSTOM_BRIEF_PROMPT_MAX} saved prompts below so
            the tab and emails have something to show.
          </p>
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-3 mb-2">
        <p className="text-xs text-m-text-muted">
          Selected prompts
          <span className="ml-2 text-white font-medium">
            {selectedCount} of {CUSTOM_BRIEF_PROMPT_MAX}
          </span>
        </p>
        {atCap ? (
          <p className="text-xs text-amber-200" role="status">
            Maximum {CUSTOM_BRIEF_PROMPT_MAX}. Remove one to add another.
          </p>
        ) : null}
      </div>

      {selected.length ? (
        <ol className="space-y-2 mb-4">
          {selected.map(function (prompt, index) {
            return (
              <li
                key={prompt.id}
                className={
                  "rounded border px-3 py-3 " +
                  (prompt.missing ? "border-amber-400/50 bg-amber-950/20" : "border-m-accent/50 bg-m-accent/10")
                }
              >
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-m-accent/60 text-[11px] text-m-accent">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-white font-medium">
                      {prompt.name}
                      {prompt.mode === "Predict" ? " · Predict" : ""}
                    </p>
                    {prompt.missing ? (
                      <p className="text-xs text-amber-200 mt-1">This Ask Mike saved prompt is no longer available.</p>
                    ) : (
                      <p className="text-xs text-m-text-muted mt-1 whitespace-pre-wrap">{prompt.prompt}</p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-1">
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={function () {
                          onSelectedIdsChange(moveCustomBriefPromptId(selectedIds, prompt.id, -1));
                        }}
                        className="min-h-11 px-2 text-xs rounded border border-m-border text-m-text-muted hover:text-white disabled:opacity-40"
                      >
                        Move up
                      </button>
                      <button
                        type="button"
                        disabled={index === selected.length - 1}
                        onClick={function () {
                          onSelectedIdsChange(moveCustomBriefPromptId(selectedIds, prompt.id, 1));
                        }}
                        className="min-h-11 px-2 text-xs rounded border border-m-border text-m-text-muted hover:text-white disabled:opacity-40"
                      >
                        Move down
                      </button>
                      {canAskMike && prompt.prompt ? (
                        <button
                          type="button"
                          onClick={function () {
                            openAskMike(prompt.prompt, { predict: prompt.mode === "Predict", saved: true });
                          }}
                          className="min-h-11 px-2 text-xs rounded border border-m-border text-m-text-muted hover:text-white"
                        >
                          Edit in Ask Mike
                        </button>
                      ) : null}
                      {canAskMike && !prompt.missing ? (
                        <button
                          type="button"
                          onClick={function () {
                            setSchedulePromptId(prompt.id);
                          }}
                          className="min-h-11 px-2 text-xs rounded border border-m-border text-m-text-muted hover:text-white"
                        >
                          Schedule email
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={function () {
                          onSelectedIdsChange(removeCustomBriefPromptId(selectedIds, prompt.id));
                        }}
                        className="min-h-11 px-2 text-xs rounded border border-m-border text-m-text-muted hover:text-white"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-sm text-m-text-muted mb-4">
          None selected. Custom Brief stays empty on the tab and in email until you pick prompts.
        </p>
      )}

      <p className="text-xs text-m-text-muted mb-2">Add from saved prompts</p>
      {!savedPrompts.length ? (
        <p className="text-sm text-m-text-muted mb-4">
          No saved Ask Mike prompts yet. Save a question in Ask Mike, then return here to include it.
        </p>
      ) : !available.length ? (
        <p className="text-sm text-m-text-muted mb-4">
          {atCap
            ? "All five slots are filled. Remove one above to add a different prompt."
            : "Every saved prompt is already on the Custom Brief."}
        </p>
      ) : (
        <ul className="space-y-2 mb-4">
          {available.map(function (prompt) {
            return (
              <li key={prompt.id}>
                <button
                  type="button"
                  disabled={atCap}
                  onClick={function () {
                    if (atCap) return;
                    onSelectedIdsChange(addCustomBriefPromptId(selectedIds, prompt.id));
                  }}
                  className={
                    "w-full text-left rounded border px-3 py-3 transition-colors " +
                    (atCap
                      ? "bg-m-dark/40 border-m-border opacity-50 cursor-not-allowed"
                      : "bg-m-dark/60 border-m-border hover:border-m-accent/50")
                  }
                >
                  <span className="flex items-start gap-3">
                    <span className="mt-0.5 inline-flex h-4 w-4 items-center justify-center rounded border border-m-border text-[10px] text-m-text-muted">
                      +
                    </span>
                    <span>
                      <span className="block text-sm text-white font-medium">
                        {prompt.name}
                        {prompt.mode === "Predict" ? " · Predict" : ""}
                      </span>
                      <span className="block text-xs text-m-text-muted mt-0.5 whitespace-pre-wrap">{prompt.prompt}</span>
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {canAskMike ? (
        <div className="mt-2 rounded-lg border border-m-border bg-m-dark/40 px-3 py-3">
          <AskMikeSchedules
            open={true}
            prompts={schedulePrompts}
            filterPromptIds={scheduleIds}
            focusPromptId={schedulePromptId}
            onFocusConsumed={function () {
              setSchedulePromptId(null);
            }}
            heading="Email these Custom Brief prompts"
            hint="Reuses Ask Mike schedules — same 15-minute cron, recipients, tenant scope, and send log. Morning Brief still emails these prompts when that schedule is on."
          />
        </div>
      ) : (
        <p className="text-sm text-m-text-muted mt-2">
          Ask Mike access is required to create per-prompt email schedules. Morning Brief still includes Custom Brief
          sections when both are on.
        </p>
      )}

      {!customBriefReady ? (
        <p className="text-xs text-m-text-muted mt-3">
          Custom Brief settings will persist after the owner SQL pack is applied.
        </p>
      ) : null}
    </section>
  );
}
