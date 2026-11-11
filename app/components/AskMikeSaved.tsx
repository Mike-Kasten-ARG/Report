"use client";

import { useEffect, useRef, useState } from "react";
import { modeFromAskUi, sortSavedPrompts } from "../lib/askSaved/normalize";
import type { SavedPrompt, SavedPromptMode } from "../lib/askSaved/types";
import { askSavedCollectionUrl, askSavedItemUrl } from "../lib/askSaved/urls";
import { PUBLIC_UI_ERROR_MESSAGE } from "../lib/http/publicErrorMessage";
import { isPickOneTenantError } from "../lib/tenantScopeConstants";
import { useSelectedTenantId } from "../lib/useTenantScope";
import { PickOneOrFallback } from "./PickOneTenantNotice";
import AskMikeSchedules from "./AskMikeSchedules";

type Draft = {
  name: string;
  prompt: string;
  mode: SavedPromptMode;
};

function emptyDraft(prompt: string, mode: SavedPromptMode): Draft {
  return { name: "", prompt: prompt, mode: mode };
}

export default function AskMikeSaved({
  open,
  currentPrompt,
  currentUiMode,
  composing,
  draftTick,
  onRerun,
}: {
  open: boolean;
  currentPrompt: string;
  currentUiMode: "ask" | "predict";
  composing: boolean;
  draftTick: number;
  onRerun: (item: SavedPrompt) => void;
}) {
  const [items, setItems] = useState<SavedPrompt[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [edit, setEdit] = useState<Draft | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [schedulePromptId, setSchedulePromptId] = useState<string | null>(null);
  const seenDraftTick = useRef(0);
  const tenantId = useSelectedTenantId();

  useEffect(() => {
    if (!open || !draftTick || draftTick === seenDraftTick.current) return;
    seenDraftTick.current = draftTick;
    setDraft(emptyDraft(currentPrompt, modeFromAskUi(currentUiMode)));
  }, [open, draftTick, currentPrompt, currentUiMode]);

  useEffect(() => {
    if (!open) {
      setDraft(null);
      setEditingId(null);
      setEdit(null);
      setConfirmId(null);
      setError(null);
      setSchedulePromptId(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(askSavedCollectionUrl(tenantId))
      .then(function (res) {
        return res.json().then(function (data) {
          return { ok: res.ok, data: data };
        });
      })
      .then(function (out) {
        if (cancelled) return;
        if (!out.ok || (out.data && out.data.error)) {
          setError(String((out.data && out.data.error) || "Could not load saved prompts"));
          setItems([]);
          return;
        }
        setItems(Array.isArray(out.data.prompts) ? out.data.prompts : []);
      })
      .catch(function (e) {
        if (cancelled) return;
        setError(e && e.message ? String(e.message) : "Could not load saved prompts");
        setItems([]);
      })
      .finally(function () {
        if (!cancelled) setLoading(false);
      });
    return function () {
      cancelled = true;
    };
  }, [open, tenantId]);

  function applyList(next: SavedPrompt[]) {
    setItems(sortSavedPrompts(next));
  }

  async function saveNew() {
    if (!draft) return;
    setBusyId("new");
    setError(null);
    try {
      const res = await fetch(askSavedCollectionUrl(tenantId), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: draft.name,
          prompt: draft.prompt,
          mode: draft.mode,
        }),
      });
      const data = await res.json().catch(function () {
        return {};
      });
      if (!res.ok || data.error) throw new Error(String(data.error || "Could not save prompt"));
      applyList([data.prompt].concat(items.filter(function (row) {
        return row.id !== data.prompt.id;
      })));
      setDraft(null);
    } catch (e: any) {
      setError(e && e.message ? String(e.message) : "Could not save prompt");
    } finally {
      setBusyId(null);
    }
  }

  async function patchItem(id: string, body: Record<string, unknown>) {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(askSavedItemUrl(id, tenantId), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(function () {
        return {};
      });
      if (!res.ok || data.error) throw new Error(String(data.error || "Could not update prompt"));
      const next = items.map(function (row) {
        return row.id === id ? data.prompt : row;
      });
      applyList(next);
      setEditingId(null);
      setEdit(null);
      return data.prompt as SavedPrompt;
    } catch (e: any) {
      setError(e && e.message ? String(e.message) : "Could not update prompt");
      return null;
    } finally {
      setBusyId(null);
    }
  }

  async function removeItem(id: string) {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(askSavedItemUrl(id, tenantId), { method: "DELETE" });
      const data = await res.json().catch(function () {
        return {};
      });
      if (!res.ok || data.error) throw new Error(String(data.error || "Could not delete prompt"));
      applyList(items.filter(function (row) {
        return row.id !== id;
      }));
      setConfirmId(null);
    } catch (e: any) {
      setError(e && e.message ? String(e.message) : "Could not delete prompt");
    } finally {
      setBusyId(null);
    }
  }

  if (!open) return null;

  return (
    <div id="ask-mike-saved" className="border-b border-m-border bg-m-dark/70 px-4 py-3 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-[10px] uppercase tracking-wide text-m-text-muted">Saved prompts</p>
          <p className="text-[11px] text-m-text-muted">Pinned first, then recently used. Only you can see these in this tenant.</p>
        </div>
        <button
          type="button"
          onClick={() =>
            setDraft(
              draft
                ? null
                : emptyDraft(currentPrompt, modeFromAskUi(currentUiMode))
            )
          }
          className="text-[11px] px-2 py-1 rounded border border-m-border text-m-text hover:text-white hover:border-m-accent/50"
        >
          {draft ? "Cancel" : "Save current"}
        </button>
      </div>
      {error ? (
        <PickOneOrFallback
          error={error}
          fallback={<p className="text-[11px] text-red-300">{PUBLIC_UI_ERROR_MESSAGE}</p>}
        />
      ) : null}
      {draft ? (
        <div className="rounded border border-m-border bg-m-card p-2 space-y-2">
          <input
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            placeholder="Name (optional)"
            className="w-full bg-m-dark border border-m-border rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-m-accent"
          />
          <textarea
            value={draft.prompt}
            onChange={(e) => setDraft({ ...draft, prompt: e.target.value })}
            rows={3}
            placeholder="Prompt text"
            className="w-full bg-m-dark border border-m-border rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-m-accent"
          />
          <div className="flex items-center justify-between gap-2">
            <label className="text-[11px] text-m-text-muted flex items-center gap-1">
              <input
                type="checkbox"
                checked={draft.mode === "Predict"}
                onChange={(e) => setDraft({ ...draft, mode: e.target.checked ? "Predict" : "normal" })}
              />
              Predict mode
            </label>
            <button
              type="button"
              disabled={busyId === "new" || !draft.prompt.trim()}
              onClick={() => void saveNew()}
              className="text-[11px] px-2 py-1 rounded bg-m-accent text-m-on-accent disabled:opacity-50"
            >
              {busyId === "new" ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      ) : null}
      {loading ? <p className="text-[11px] text-m-text-muted">Loading saved prompts…</p> : null}
      {!loading && !items.length && !draft ? (
        <p className="text-[11px] text-m-text-muted">No saved prompts yet. Save the current composer text to rerun it later.</p>
      ) : null}
      <ul className="space-y-2 max-h-64 overflow-y-auto">
        {items.map(function (item) {
          const editing = editingId === item.id;
          return (
            <li key={item.id} className="rounded border border-m-border bg-m-card px-2 py-2">
              <div className="flex items-start gap-2">
                <button
                  type="button"
                  title={item.pinned ? "Unpin" : "Pin"}
                  disabled={busyId === item.id}
                  onClick={() => void patchItem(item.id, { pinned: !item.pinned })}
                  className={
                    "mt-0.5 text-sm leading-none " +
                    (item.pinned ? "text-m-accent" : "text-m-text-muted hover:text-white")
                  }
                >
                  {item.pinned ? "★" : "☆"}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1">
                    <p className="text-xs text-white truncate">{item.name}</p>
                    {item.mode === "Predict" ? (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full border border-m-accent/50 text-m-accent">
                        Predict
                      </span>
                    ) : null}
                  </div>
                  <p className="text-[11px] text-m-text-muted truncate">{item.prompt}</p>
                </div>
                <div className="flex flex-wrap justify-end gap-1">
                  <button
                    type="button"
                    disabled={composing || busyId === item.id}
                    onClick={() => onRerun(item)}
                    className="text-[11px] px-2 py-0.5 rounded bg-m-accent text-m-on-accent disabled:opacity-50"
                  >
                    Run
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSchedulePromptId(item.id);
                      setEditingId(null);
                      setConfirmId(null);
                    }}
                    className="text-[11px] px-2 py-0.5 rounded border border-m-border text-m-text-muted hover:text-white"
                  >
                    Schedule
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (editing) {
                        setEditingId(null);
                        setEdit(null);
                        return;
                      }
                      setEditingId(item.id);
                      setEdit({ name: item.name, prompt: item.prompt, mode: item.mode });
                      setConfirmId(null);
                    }}
                    className="text-[11px] px-2 py-0.5 rounded border border-m-border text-m-text-muted hover:text-white"
                  >
                    {editing ? "Close" : "Edit"}
                  </button>
                  {confirmId === item.id ? (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void removeItem(item.id)}
                      className="text-[11px] px-2 py-0.5 rounded border border-m-accent/70 text-[#ffb4c6]"
                    >
                      Confirm
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmId(item.id);
                        setEditingId(null);
                      }}
                      className="text-[11px] px-2 py-0.5 rounded border border-m-border text-m-text-muted hover:text-white"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
              {editing && edit ? (
                <div className="mt-2 space-y-2">
                  <input
                    value={edit.name}
                    onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                    className="w-full bg-m-dark border border-m-border rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-m-accent"
                  />
                  <textarea
                    value={edit.prompt}
                    onChange={(e) => setEdit({ ...edit, prompt: e.target.value })}
                    rows={3}
                    className="w-full bg-m-dark border border-m-border rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-m-accent"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] text-m-text-muted flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={edit.mode === "Predict"}
                        onChange={(e) => setEdit({ ...edit, mode: e.target.checked ? "Predict" : "normal" })}
                      />
                      Predict mode
                    </label>
                    <button
                      type="button"
                      disabled={busyId === item.id || !edit.prompt.trim()}
                      onClick={() => void patchItem(item.id, { name: edit.name, prompt: edit.prompt, mode: edit.mode })}
                      className="text-[11px] px-2 py-1 rounded bg-m-accent text-m-on-accent disabled:opacity-50"
                    >
                      {busyId === item.id ? "Saving…" : "Save changes"}
                    </button>
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      <AskMikeSchedules
        open={open}
        prompts={items}
        focusPromptId={schedulePromptId}
        onFocusConsumed={() => setSchedulePromptId(null)}
        hidePickOneNotice={isPickOneTenantError(error)}
      />
    </div>
  );
}
