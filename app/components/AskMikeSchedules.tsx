"use client";

import { FormEvent, useEffect, useState } from "react";
import type { AskSchedule, AskScheduleCadence } from "../lib/askSchedules/types";
import { askScheduleCollectionUrl, askScheduleItemUrl, askScheduleSendTestUrl } from "../lib/askSaved/urls";
import { PUBLIC_UI_ERROR_MESSAGE } from "../lib/http/publicErrorMessage";
import { isPickOneTenantError } from "../lib/tenantScopeConstants";
import { useSelectedTenantId } from "../lib/useTenantScope";
import { PickOneOrFallback } from "./PickOneTenantNotice";

function cadenceLabel(cadence: AskScheduleCadence) {
  return cadence === "daily" ? "Daily" : "Weekdays";
}

type Draft = {
  savedPromptId: string;
  cadence: AskScheduleCadence;
  sendTime: string;
  ownerEmail: string;
  extraRecipients: string[];
  enabled: boolean;
};

function emptyDraft(promptId: string, defaultEmail: string): Draft {
  return {
    savedPromptId: promptId,
    cadence: "weekdays",
    sendTime: "07:00",
    ownerEmail: defaultEmail,
    extraRecipients: [],
    enabled: true,
  };
}

function fromSchedule(row: AskSchedule): Draft {
  return {
    savedPromptId: row.savedPromptId,
    cadence: row.cadence,
    sendTime: row.sendTime,
    ownerEmail: row.ownerEmail,
    extraRecipients: row.extraRecipients.slice(),
    enabled: row.enabled,
  };
}

export default function AskMikeSchedules({
  open,
  prompts,
  focusPromptId,
  onFocusConsumed,
  filterPromptIds,
  heading,
  hint,
  hidePickOneNotice,
}: {
  open: boolean;
  prompts: { id: string; name: string }[];
  focusPromptId?: string | null;
  onFocusConsumed?: () => void;
  filterPromptIds?: string[] | null;
  heading?: string;
  hint?: string;
  hidePickOneNotice?: boolean;
}) {
  const [items, setItems] = useState<AskSchedule[]>([]);
  const [defaultEmail, setDefaultEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [edit, setEdit] = useState<Draft | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [emailDraft, setEmailDraft] = useState("");
  const tenantId = useSelectedTenantId();
  const promptKey = prompts
    .map(function (row) {
      return row.id;
    })
    .join(",");

  useEffect(
    function () {
      if (!open) {
        setDraft(null);
        setEditingId(null);
        setEdit(null);
        setConfirmId(null);
        setError(null);
        setNotice(null);
        return;
      }
      let cancelled = false;
      setLoading(true);
      setError(null);
      fetch(askScheduleCollectionUrl(tenantId))
        .then(function (res) {
          return res.json().then(function (data) {
            return { ok: res.ok, data: data };
          });
        })
        .then(function (out) {
          if (cancelled) return;
          if (!out.ok || (out.data && out.data.error)) {
            setError(String((out.data && out.data.error) || "Could not load schedules"));
            setItems([]);
            return;
          }
          setItems(Array.isArray(out.data.schedules) ? out.data.schedules : []);
          setDefaultEmail(String(out.data.defaultEmail || ""));
        })
        .catch(function (e) {
          if (cancelled) return;
          setError(e && e.message ? String(e.message) : "Could not load schedules");
          setItems([]);
        })
        .finally(function () {
          if (!cancelled) setLoading(false);
        });
      return function () {
        cancelled = true;
      };
    },
    [open, promptKey, tenantId]
  );

  useEffect(
    function () {
      if (!open || !focusPromptId) return;
      setDraft(emptyDraft(focusPromptId, defaultEmail));
      setEditingId(null);
      setEdit(null);
      setConfirmId(null);
      setNotice(null);
      if (onFocusConsumed) onFocusConsumed();
    },
    [open, focusPromptId, defaultEmail, onFocusConsumed]
  );

  function applyList(next: AskSchedule[]) {
    setItems(next);
  }

  function promptAllowed(promptId: string) {
    if (!filterPromptIds) return true;
    for (let i = 0; i < filterPromptIds.length; i++) {
      if (filterPromptIds[i] === promptId) return true;
    }
    return false;
  }

  const visibleItems: AskSchedule[] = [];
  for (let i = 0; i < items.length; i++) {
    if (promptAllowed(items[i].savedPromptId)) visibleItems.push(items[i]);
  }

  function addExtra(current: Draft, setter: (next: Draft) => void, event?: FormEvent) {
    if (event) event.preventDefault();
    const email = emailDraft.trim().toLowerCase();
    if (!email || email.indexOf("@") < 1) return;
    if (current.extraRecipients.indexOf(email) >= 0 || current.ownerEmail === email) {
      setEmailDraft("");
      return;
    }
    setter({ ...current, extraRecipients: current.extraRecipients.concat([email]) });
    setEmailDraft("");
  }

  function removeExtra(current: Draft, setter: (next: Draft) => void, email: string) {
    setter({
      ...current,
      extraRecipients: current.extraRecipients.filter(function (row) {
        return row !== email;
      }),
    });
  }

  async function saveNew() {
    if (!draft) return;
    setBusyId("new");
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(askScheduleCollectionUrl(tenantId), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const data = await res.json().catch(function () {
        return {};
      });
      if (!res.ok || data.error) throw new Error(String(data.error || "Could not save schedule"));
      applyList([data.schedule].concat(items.filter(function (row) {
        return row.id !== data.schedule.id;
      })));
      setDefaultEmail(data.schedule.ownerEmail || defaultEmail);
      setDraft(null);
      setNotice("Schedule saved. Delivery is checked about every 15 minutes.");
    } catch (e: any) {
      setError(e && e.message ? String(e.message) : "Could not save schedule");
    } finally {
      setBusyId(null);
    }
  }

  async function patchItem(id: string, body: Record<string, unknown>) {
    setBusyId(id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(askScheduleItemUrl(id, tenantId), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(function () {
        return {};
      });
      if (!res.ok || data.error) throw new Error(String(data.error || "Could not update schedule"));
      applyList(
        items.map(function (row) {
          return row.id === id ? data.schedule : row;
        })
      );
      setEditingId(null);
      setEdit(null);
      return data.schedule as AskSchedule;
    } catch (e: any) {
      setError(e && e.message ? String(e.message) : "Could not update schedule");
      return null;
    } finally {
      setBusyId(null);
    }
  }

  async function removeItem(id: string) {
    setBusyId(id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(askScheduleItemUrl(id, tenantId), { method: "DELETE" });
      const data = await res.json().catch(function () {
        return {};
      });
      if (!res.ok || data.error) throw new Error(String(data.error || "Could not delete schedule"));
      applyList(
        items.filter(function (row) {
          return row.id !== id;
        })
      );
      setConfirmId(null);
    } catch (e: any) {
      setError(e && e.message ? String(e.message) : "Could not delete schedule");
    } finally {
      setBusyId(null);
    }
  }

  async function sendTest(row: AskSchedule) {
    setBusyId("test-" + row.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(askScheduleSendTestUrl(row.id, tenantId), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(function () {
        return {};
      });
      if (!res.ok || !data.ok) throw new Error(String((data && data.error) || "Test email was not sent"));
      setNotice("Test email sent to " + row.recipients.join(", ") + ".");
    } catch (e: any) {
      setError(e && e.message ? String(e.message) : "Test email failed");
    } finally {
      setBusyId(null);
    }
  }

  function renderForm(current: Draft, setter: (next: Draft) => void, onSave: () => void, busy: boolean, saveLabel: string) {
    return (
      <div className="rounded border border-m-border bg-m-card p-2 space-y-2">
        <label className="block text-[11px] text-m-text-muted">
          Saved prompt
          <select
            value={current.savedPromptId}
            onChange={function (e) {
              setter({ ...current, savedPromptId: e.target.value });
            }}
            className="mt-1 w-full bg-m-dark border border-m-border rounded px-2 py-1 text-xs text-white"
          >
            {prompts.length ? null : (
              <option value="">No saved prompts</option>
            )}
            {prompts.map(function (prompt) {
              return (
                <option key={prompt.id} value={prompt.id}>
                  {prompt.name}
                </option>
              );
            })}
          </select>
        </label>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={function () {
              setter({ ...current, cadence: "weekdays" });
            }}
            className={
              "flex-1 text-[11px] px-2 py-1 rounded border " +
              (current.cadence === "weekdays"
                ? "bg-m-accent border-m-accent text-m-on-accent"
                : "border-m-border text-m-text-muted")
            }
          >
            Weekdays
          </button>
          <button
            type="button"
            onClick={function () {
              setter({ ...current, cadence: "daily" });
            }}
            className={
              "flex-1 text-[11px] px-2 py-1 rounded border " +
              (current.cadence === "daily"
                ? "bg-m-accent border-m-accent text-m-on-accent"
                : "border-m-border text-m-text-muted")
            }
          >
            Daily
          </button>
        </div>
        <label className="block text-[11px] text-m-text-muted">
          Time (America/New_York)
          <input
            type="time"
            value={current.sendTime}
            onChange={function (e) {
              setter({ ...current, sendTime: e.target.value });
            }}
            className="mt-1 w-full bg-m-dark border border-m-border rounded px-2 py-1 text-xs text-white"
          />
        </label>
        <label className="block text-[11px] text-m-text-muted">
          Your email
          <input
            type="email"
            value={current.ownerEmail}
            onChange={function (e) {
              setter({ ...current, ownerEmail: e.target.value });
            }}
            placeholder="you@company.com"
            className="mt-1 w-full bg-m-dark border border-m-border rounded px-2 py-1 text-xs text-white"
          />
        </label>
        <div>
          <p className="text-[11px] text-m-text-muted mb-1">Extra recipients (optional)</p>
          {current.extraRecipients.length ? (
            <ul className="space-y-1 mb-2">
              {current.extraRecipients.map(function (email) {
                return (
                  <li key={email} className="flex items-center justify-between gap-2 text-xs text-white">
                    <span className="truncate">{email}</span>
                    <button
                      type="button"
                      onClick={function () {
                        removeExtra(current, setter, email);
                      }}
                      className="text-m-text-muted hover:text-white"
                    >
                      ×
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-[11px] text-m-text-muted mb-2">None yet.</p>
          )}
          <form
            onSubmit={function (event) {
              addExtra(current, setter, event);
            }}
            className="flex gap-1"
          >
            <input
              type="email"
              value={emailDraft}
              onChange={function (e) {
                setEmailDraft(e.target.value);
              }}
              placeholder="ops@company.com"
              className="flex-1 bg-m-dark border border-m-border rounded px-2 py-1 text-[11px] text-white"
            />
            <button type="submit" className="px-2 py-1 rounded border border-m-border text-[11px] text-white">
              Add
            </button>
          </form>
        </div>
        <label className="flex items-center justify-between gap-2 text-xs text-m-text">
          <span>Send on this schedule</span>
          <input
            type="checkbox"
            checked={current.enabled}
            onChange={function (e) {
              setter({ ...current, enabled: e.target.checked });
            }}
          />
        </label>
        <button
          type="button"
          disabled={busy || !current.savedPromptId || !current.ownerEmail.trim()}
          onClick={onSave}
          className="w-full text-[11px] px-2 py-1.5 rounded bg-m-accent text-m-on-accent disabled:opacity-50"
        >
          {busy ? "Saving…" : saveLabel}
        </button>
      </div>
    );
  }

  if (!open) return null;

  return (
    <div className="border-t border-m-border pt-3 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-[10px] uppercase tracking-wide text-m-text-muted">
            {heading || "Email schedules"}
          </p>
          <p className="text-[11px] text-m-text-muted">
            {hint ||
              "Pick a saved prompt. Cron reruns it against live tenant data and emails Mike's answer (America/New_York)."}
          </p>
        </div>
        <button
          type="button"
          disabled={!prompts.length}
          onClick={function () {
            setDraft(draft ? null : emptyDraft(prompts[0] ? prompts[0].id : "", defaultEmail));
            setEditingId(null);
            setEdit(null);
          }}
          className="text-[11px] px-2 py-1 rounded border border-m-border text-m-text hover:text-white hover:border-m-accent/50 disabled:opacity-50"
        >
          {draft ? "Cancel" : "New schedule"}
        </button>
      </div>
      {error && !(hidePickOneNotice && isPickOneTenantError(error)) ? (
        <PickOneOrFallback
          error={error}
          fallback={<p className="text-[11px] text-red-300">{PUBLIC_UI_ERROR_MESSAGE}</p>}
        />
      ) : null}
      {notice ? <p className="text-[11px] text-green-300">{notice}</p> : null}
      {!prompts.length ? (
        <p className="text-[11px] text-m-text-muted">Save a prompt first, then you can email it on a schedule.</p>
      ) : null}
      {draft ? renderForm(draft, setDraft, function () { void saveNew(); }, busyId === "new", "Save schedule") : null}
      {loading ? <p className="text-[11px] text-m-text-muted">Loading schedules…</p> : null}
      {!loading && !visibleItems.length && !draft && prompts.length ? (
        <p className="text-[11px] text-m-text-muted">
          No schedules yet. Weekdays at 7:00 AM Eastern is the default. Pause any time after you save.
        </p>
      ) : null}
      <ul className="space-y-2 max-h-56 overflow-y-auto">
        {visibleItems.map(function (item) {
          const editing = editingId === item.id;
          return (
            <li key={item.id} className="rounded border border-m-border bg-m-card px-2 py-2">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1">
                    <p className="text-xs text-white truncate">{item.promptName}</p>
                    {!item.enabled ? (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full border border-m-border text-m-text-muted">
                        Paused
                      </span>
                    ) : (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full border border-m-accent/50 text-m-accent">
                        {cadenceLabel(item.cadence)} {item.sendTime}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-m-text-muted truncate">
                    {item.recipients.join(", ") || "No recipients"}
                  </p>
                  <p className="text-[11px] text-m-text-muted">
                    {item.lastSentAt ? "Last sent " + item.lastSentAt : "Never sent"}
                    {item.lastError ? " · " + item.lastError : ""}
                  </p>
                </div>
                <div className="flex flex-wrap justify-end gap-1">
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={function () {
                      void patchItem(item.id, { enabled: !item.enabled });
                    }}
                    className="text-[11px] px-2 py-0.5 rounded border border-m-border text-m-text-muted hover:text-white"
                  >
                    {item.enabled ? "Pause" : "Resume"}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === "test-" + item.id || busyId === item.id}
                    onClick={function () {
                      void sendTest(item);
                    }}
                    className="text-[11px] px-2 py-0.5 rounded border border-m-border text-m-text-muted hover:text-white disabled:opacity-50"
                  >
                    {busyId === "test-" + item.id ? "Sending…" : "Send test"}
                  </button>
                  <button
                    type="button"
                    onClick={function () {
                      if (editing) {
                        setEditingId(null);
                        setEdit(null);
                        return;
                      }
                      setEditingId(item.id);
                      setEdit(fromSchedule(item));
                      setConfirmId(null);
                      setDraft(null);
                    }}
                    className="text-[11px] px-2 py-0.5 rounded border border-m-border text-m-text-muted hover:text-white"
                  >
                    {editing ? "Close" : "Edit"}
                  </button>
                  {confirmId === item.id ? (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={function () {
                        void removeItem(item.id);
                      }}
                      className="text-[11px] px-2 py-0.5 rounded border border-m-accent/70 text-[#ffb4c6]"
                    >
                      Confirm
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={function () {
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
              {editing && edit
                ? renderForm(
                    edit,
                    setEdit,
                    function () {
                      void patchItem(item.id, edit);
                    },
                    busyId === item.id,
                    "Save changes"
                  )
                : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
