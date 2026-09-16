"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { openAskMike } from "../lib/askMikeOpen";

type ScorecardMeta = {
  id: string;
  label: string;
  description: string;
  enabledByDefault: boolean;
};

type SavedPromptOption = {
  id: string;
  name: string;
  prompt: string;
  mode?: string;
  missing?: boolean;
};

type BriefingSettings = {
  recipients: string[];
  daysOfWeek: number[];
  sendTime: string;
  timezone: string;
  enabled: boolean;
  selectedScorecardIds: string[];
  customBriefEnabled: boolean;
  customBriefPromptIds: string[];
  customBriefUserId: string | null;
  lastSentAt: string | null;
  lastError: string | null;
  lastSentLocalDate: string | null;
};

const DAYS = [
  { n: 0, label: "Sun" },
  { n: 1, label: "Mon" },
  { n: 2, label: "Tue" },
  { n: 3, label: "Wed" },
  { n: 4, label: "Thu" },
  { n: 5, label: "Fri" },
  { n: 6, label: "Sat" },
];

const TIMEZONES = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Phoenix",
  "America/Anchorage",
  "Pacific/Honolulu",
  "UTC",
];

function hasId(ids: string[], id: string) {
  for (let i = 0; i < ids.length; i++) {
    if (ids[i] === id) return true;
  }
  return false;
}

function hasDay(days: number[], n: number) {
  for (let i = 0; i < days.length; i++) {
    if (days[i] === n) return true;
  }
  return false;
}

function toggleId(ids: string[], id: string) {
  if (hasId(ids, id)) {
    const out: string[] = [];
    for (let i = 0; i < ids.length; i++) {
      if (ids[i] !== id) out.push(ids[i]);
    }
    return out;
  }
  const out = ids.slice();
  out.push(id);
  return out;
}

function toggleDay(days: number[], n: number) {
  if (hasDay(days, n)) {
    const out: number[] = [];
    for (let i = 0; i < days.length; i++) {
      if (days[i] !== n) out.push(days[i]);
    }
    return out;
  }
  const out = days.slice();
  out.push(n);
  out.sort(function (a, b) {
    return a - b;
  });
  return out;
}

export default function BriefingSettingsPage() {
  const [settings, setSettings] = useState<BriefingSettings | null>(null);
  const [scorecards, setScorecards] = useState<ScorecardMeta[]>([]);
  const [savedPrompts, setSavedPrompts] = useState<SavedPromptOption[]>([]);
  const [customBriefReady, setCustomBriefReady] = useState(true);
  const [customBriefDbError, setCustomBriefDbError] = useState<string | null>(null);
  const [emailDraft, setEmailDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(function () {
    setLoading(true);
    setError(null);
    Promise.all([
      fetch("/api/briefing/settings").then(function (r) {
        return r.json();
      }),
      fetch("/api/briefing/scorecards").then(function (r) {
        return r.json();
      }),
    ])
      .then(function (pair) {
        const settingsJson = pair[0];
        const scorecardsJson = pair[1];
        if (settingsJson && settingsJson.error && !settingsJson.settings) {
          setError(String(settingsJson.error));
        } else {
          const next = settingsJson.settings || {};
          setSettings({
            recipients: Array.isArray(next.recipients) ? next.recipients : [],
            daysOfWeek: Array.isArray(next.daysOfWeek) ? next.daysOfWeek : [],
            sendTime: next.sendTime || "07:00",
            timezone: next.timezone || "America/New_York",
            enabled: !!next.enabled,
            selectedScorecardIds: Array.isArray(next.selectedScorecardIds) ? next.selectedScorecardIds : [],
            customBriefEnabled: !!next.customBriefEnabled,
            customBriefPromptIds: Array.isArray(next.customBriefPromptIds) ? next.customBriefPromptIds : [],
            customBriefUserId: next.customBriefUserId || null,
            lastSentAt: next.lastSentAt || null,
            lastError: next.lastError || null,
            lastSentLocalDate: next.lastSentLocalDate || null,
          });
          setSavedPrompts(Array.isArray(settingsJson.savedPrompts) ? settingsJson.savedPrompts : []);
          setCustomBriefReady(settingsJson.customBriefReady !== false);
          setCustomBriefDbError(settingsJson.customBriefDbError ? String(settingsJson.customBriefDbError) : null);
          if (settingsJson.dbError) setError(String(settingsJson.dbError));
        }
        setScorecards(Array.isArray(scorecardsJson.scorecards) ? scorecardsJson.scorecards : []);
        setLoading(false);
      })
      .catch(function (err) {
        setError(err && err.message ? err.message : "Failed to load briefing settings");
        setLoading(false);
      });
  }, []);

  useEffect(function () {
    load();
  }, [load]);

  function patch(partial: Partial<BriefingSettings>) {
    setSettings(function (prev) {
      if (!prev) return prev;
      return {
        recipients: partial.recipients != null ? partial.recipients : prev.recipients,
        daysOfWeek: partial.daysOfWeek != null ? partial.daysOfWeek : prev.daysOfWeek,
        sendTime: partial.sendTime != null ? partial.sendTime : prev.sendTime,
        timezone: partial.timezone != null ? partial.timezone : prev.timezone,
        enabled: partial.enabled != null ? partial.enabled : prev.enabled,
        selectedScorecardIds:
          partial.selectedScorecardIds != null ? partial.selectedScorecardIds : prev.selectedScorecardIds,
        customBriefEnabled:
          partial.customBriefEnabled != null ? partial.customBriefEnabled : prev.customBriefEnabled,
        customBriefPromptIds:
          partial.customBriefPromptIds != null ? partial.customBriefPromptIds : prev.customBriefPromptIds,
        customBriefUserId: prev.customBriefUserId,
        lastSentAt: prev.lastSentAt,
        lastError: prev.lastError,
        lastSentLocalDate: prev.lastSentLocalDate,
      };
    });
  }

  function addRecipient(event?: FormEvent) {
    if (event) event.preventDefault();
    if (!settings) return;
    const email = emailDraft.trim().toLowerCase();
    if (!email) return;
    if (hasId(settings.recipients, email)) {
      setEmailDraft("");
      return;
    }
    const next = settings.recipients.slice();
    next.push(email);
    patch({ recipients: next });
    setEmailDraft("");
  }

  function removeRecipient(email: string) {
    if (!settings) return;
    const next: string[] = [];
    for (let i = 0; i < settings.recipients.length; i++) {
      if (settings.recipients[i] !== email) next.push(settings.recipients[i]);
    }
    patch({ recipients: next });
  }

  async function save() {
    if (!settings) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/briefing/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipients: settings.recipients,
          daysOfWeek: settings.daysOfWeek,
          sendTime: settings.sendTime,
          timezone: settings.timezone,
          enabled: settings.enabled,
          selectedScorecardIds: settings.selectedScorecardIds,
          customBriefEnabled: settings.customBriefEnabled,
          customBriefPromptIds: settings.customBriefPromptIds,
        }),
      });
      const data = await res.json();
      if (!res.ok || (data && data.error)) {
        throw new Error((data && data.error) || "Save failed");
      }
      setSettings(data.settings);
      setNotice("Settings saved.");
    } catch (e: any) {
      setError(e && e.message ? e.message : "Save failed");
    }
    setSaving(false);
  }

  async function sendTest() {
    if (!settings) return;
    setTesting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/briefing/test", { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error((data && data.error) || "Test brief was not sent");
      }
      setNotice("Test brief sent to " + settings.recipients.join(", ") + ".");
    } catch (e: any) {
      setError(e && e.message ? e.message : "Test brief failed");
    }
    setTesting(false);
  }

  if (loading && !settings) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-m-accent"></div>
      </div>
    );
  }

  if (!settings) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Briefing settings</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">Could not load settings</p>
          <p className="text-red-300 text-sm mt-1">{error || "Unknown error"}</p>
        </div>
      </div>
    );
  }

  const timezoneOptions = TIMEZONES.slice();
  if (settings.timezone && TIMEZONES.indexOf(settings.timezone) < 0) {
    timezoneOptions.unshift(settings.timezone);
  }

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-bold text-white mb-1">Briefing settings</h1>
      <p className="text-sm text-m-text-muted mb-6">
        Recipients, schedule, and scorecards are stored in the database. The Vercel cron only ticks; it does not
        choose who gets the mail.
      </p>

      {error ? (
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4 mb-6">
          <p className="text-red-400 font-medium">Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      ) : null}
      {notice ? (
        <div className="bg-green-900/20 border border-green-500/40 rounded-lg p-4 mb-6">
          <p className="text-green-300 text-sm">{notice}</p>
        </div>
      ) : null}

      <section className="bg-m-card rounded-lg p-5 border border-m-border mb-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold">Enabled</p>
            <p className="text-sm text-m-text-muted mt-1">
              When on, the ticker sends once per matching local day after the send time.
            </p>
          </div>
          <button
            type="button"
            onClick={function () {
              patch({ enabled: !settings.enabled });
            }}
            className={
              "relative inline-flex h-7 w-12 items-center rounded-full transition-colors " +
              (settings.enabled ? "bg-m-accent" : "bg-m-border")
            }
            aria-pressed={settings.enabled}
          >
            <span
              className={
                "inline-block h-5 w-5 transform rounded-full bg-white transition " +
                (settings.enabled ? "translate-x-6" : "translate-x-1")
              }
            />
          </button>
        </div>
      </section>

      <section className="bg-m-card rounded-lg p-5 border border-m-border mb-5">
        <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold mb-3">Recipients</p>
        {settings.recipients.length ? (
          <ul className="space-y-2 mb-4">
            {settings.recipients.map(function (email) {
              return (
                <li
                  key={email}
                  className="flex items-center justify-between gap-3 bg-m-dark/60 border border-m-border rounded px-3 py-2"
                >
                  <span className="text-sm text-white">{email}</span>
                  <button
                    type="button"
                    onClick={function () {
                      removeRecipient(email);
                    }}
                    className="min-h-11 px-2 text-xs text-m-text-muted hover:text-white"
                  >
                    Remove
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-m-text-muted mb-4">No recipients yet.</p>
        )}
        <form onSubmit={addRecipient} className="flex flex-col sm:flex-row gap-2">
          <input
            type="email"
            value={emailDraft}
            onChange={function (e) {
              setEmailDraft(e.target.value);
            }}
            placeholder="name@company.com"
            className="flex-1 min-h-11 bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent"
          />
          <button
            type="submit"
            className="min-h-11 px-3 py-2 rounded bg-m-border text-white text-sm hover:bg-[#3d2b5e]"
          >
            Add
          </button>
        </form>
      </section>

      <section className="bg-m-card rounded-lg p-5 border border-m-border mb-5">
        <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold mb-3">Schedule</p>
        <p className="text-xs text-m-text-muted mb-3">Days of week</p>
        <div className="flex flex-wrap gap-2 mb-5">
          {DAYS.map(function (day) {
            const on = hasDay(settings.daysOfWeek, day.n);
            return (
              <button
                key={day.n}
                type="button"
                onClick={function () {
                  patch({ daysOfWeek: toggleDay(settings.daysOfWeek, day.n) });
                }}
                aria-pressed={on}
                className={
                  "min-h-11 px-3 py-1.5 rounded text-sm border " +
                  (on
                    ? "bg-m-accent border-m-accent text-m-on-accent"
                    : "bg-m-dark border-m-border text-m-text-muted hover:text-white")
                }
              >
                {day.label}
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="text-xs text-m-text-muted">Time</span>
            <input
              type="time"
              value={settings.sendTime}
              onChange={function (e) {
                patch({ sendTime: e.target.value });
              }}
              className="mt-1 w-full min-h-11 bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent"
            />
          </label>
          <label className="block">
            <span className="text-xs text-m-text-muted">Timezone</span>
            <select
              value={settings.timezone}
              onChange={function (e) {
                patch({ timezone: e.target.value });
              }}
              className="mt-1 w-full min-h-11 bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent"
            >
              {timezoneOptions.map(function (tz) {
                return (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                );
              })}
            </select>
          </label>
        </div>
      </section>

      <section className="bg-m-card rounded-lg p-5 border border-m-border mb-5">
        <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold mb-1">
          Scorecards to include
        </p>
        <p className="text-xs text-m-text-muted mb-4">
          New scorecards appear here automatically when they are registered. Leave all unchecked to send only the
          executive snapshot.
        </p>
        {!scorecards.length ? (
          <p className="text-sm text-m-text-muted">No scorecards registered.</p>
        ) : (
          <ul className="space-y-3">
            {scorecards.map(function (card) {
              const on = hasId(settings.selectedScorecardIds, card.id);
              return (
                <li key={card.id}>
                  <button
                    type="button"
                    onClick={function () {
                      patch({ selectedScorecardIds: toggleId(settings.selectedScorecardIds, card.id) });
                    }}
                    className={
                      "w-full text-left rounded border px-3 py-3 transition-colors " +
                      (on
                        ? "bg-m-accent/15 border-m-accent "
                        : "bg-m-dark/60 border-m-border hover:border-m-accent/50")
                    }
                    aria-pressed={on}
                  >
                    <span className="flex items-start gap-3">
                      <span
                        className={
                          "mt-0.5 inline-flex h-4 w-4 items-center justify-center rounded border text-[10px] " +
                          (on ? "bg-m-accent border-m-accent text-m-on-accent" : "border-m-border text-transparent")
                        }
                      >
                        ✓
                      </span>
                      <span>
                        <span className="block text-sm text-white font-medium">{card.label}</span>
                        <span className="block text-xs text-m-text-muted mt-0.5">{card.description}</span>
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="bg-m-card rounded-lg p-5 border border-m-border mb-5">
        <div className="flex items-center justify-between gap-4 mb-3">
          <div>
            <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold">Custom Brief</p>
            <p className="text-sm text-m-text-muted mt-1">
              Include Ask Mike saved prompts on the Custom Brief tab and in the emailed Morning Brief. Customize the
              questions in Ask Mike, then pick up to 5 here. Schedules in Ask Mike still send on their own cadence.
            </p>
          </div>
          <button
            type="button"
            onClick={function () {
              patch({ customBriefEnabled: !settings.customBriefEnabled });
            }}
            className={
              "relative inline-flex h-7 w-12 items-center rounded-full transition-colors shrink-0 " +
              (settings.customBriefEnabled ? "bg-m-accent" : "bg-m-border")
            }
            aria-pressed={!!settings.customBriefEnabled}
            aria-label="Enable Custom Brief"
          >
            <span
              className={
                "inline-block h-5 w-5 transform rounded-full bg-white transition " +
                (settings.customBriefEnabled ? "translate-x-6" : "translate-x-1")
              }
            />
          </button>
        </div>
        {customBriefDbError ? (
          <p className="text-sm text-amber-200 mb-3">{customBriefDbError}</p>
        ) : null}
        <div className="flex flex-wrap gap-2 mb-4">
          <button
            type="button"
            onClick={function () {
              openAskMike("", { saved: true });
            }}
            className="min-h-11 px-3 py-2 rounded border border-m-border text-white text-sm hover:bg-m-dark"
          >
            Open Ask Mike saved prompts
          </button>
          <Link
            href="/executive-overview/custom"
            className="min-h-11 inline-flex items-center px-3 py-2 rounded border border-m-border text-white text-sm hover:bg-m-dark"
          >
            View Custom Brief
          </Link>
        </div>
        {!savedPrompts.length ? (
          <p className="text-sm text-m-text-muted">
            No saved Ask Mike prompts yet. Save a question in Ask Mike, then return here to include it.
          </p>
        ) : (
          <ul className="space-y-3">
            {savedPrompts.map(function (prompt) {
              const selected = hasId(settings.customBriefPromptIds || [], prompt.id);
              const atCap = (settings.customBriefPromptIds || []).length >= 5;
              return (
                <li key={prompt.id}>
                  <button
                    type="button"
                    onClick={function () {
                      if (!selected && atCap) return;
                      patch({ customBriefPromptIds: toggleId(settings.customBriefPromptIds || [], prompt.id) });
                    }}
                    className={
                      "w-full text-left rounded border px-3 py-3 transition-colors " +
                      (selected
                        ? "bg-m-accent/15 border-m-accent "
                        : "bg-m-dark/60 border-m-border hover:border-m-accent/50")
                    }
                    aria-pressed={selected}
                    disabled={!selected && atCap}
                  >
                    <span className="flex items-start gap-3">
                      <span
                        className={
                          "mt-0.5 inline-flex h-4 w-4 items-center justify-center rounded border text-[10px] " +
                          (selected ? "bg-m-accent border-m-accent text-m-on-accent" : "border-m-border text-transparent")
                        }
                      >
                        ✓
                      </span>
                      <span>
                        <span className="block text-sm text-white font-medium">
                          {prompt.name}
                          {prompt.mode === "Predict" ? " · Predict" : ""}
                        </span>
                        <span className="block text-xs text-m-text-muted mt-0.5 whitespace-pre-wrap">
                          {prompt.prompt}
                        </span>
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {!customBriefReady ? (
          <p className="text-xs text-m-text-muted mt-3">
            Custom Brief settings will persist after the owner SQL pack is applied.
          </p>
        ) : null}
      </section>

      <section className="bg-m-card rounded-lg p-5 border border-m-border mb-6">
        <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold mb-3">Last send</p>
        <p className="text-sm text-white">
          {settings.lastSentAt ? "Last sent " + settings.lastSentAt : "Never sent"}
          {settings.lastSentLocalDate ? " · local date " + settings.lastSentLocalDate : ""}
        </p>
        {settings.lastError ? (
          <p className="text-sm text-red-300 mt-2">Last error: {settings.lastError}</p>
        ) : (
          <p className="text-sm text-m-text-muted mt-2">No send error on file.</p>
        )}
      </section>

      <div className="flex flex-col sm:flex-row flex-wrap gap-3">
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="min-h-11 px-4 py-2 rounded bg-m-accent text-m-on-accent text-sm font-medium hover:opacity-90 disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save"}
        </button>
        <button
          type="button"
          onClick={sendTest}
          disabled={testing || saving}
          className="min-h-11 px-4 py-2 rounded border border-m-border text-white text-sm hover:bg-m-card disabled:opacity-50"
        >
          {testing ? "Sending…" : "Send test brief now"}
        </button>
      </div>
    </div>
  );
}
