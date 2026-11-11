"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { PUBLIC_UI_ERROR_MESSAGE } from "../../lib/http/publicErrorMessage";
import type { ReportSchedule } from "../../lib/reports/types";
import { PickOneOrFallback } from "../PickOneTenantNotice";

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

function hasDay(days: number[], n: number) {
  for (let i = 0; i < days.length; i++) {
    if (days[i] === n) return true;
  }
  return false;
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

export default function ReportSchedulePanel({
  reportId,
  canEdit,
}: {
  reportId: string;
  canEdit: boolean;
}) {
  const [schedule, setSchedule] = useState<ReportSchedule | null>(null);
  const [emailDraft, setEmailDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(
    function () {
      setLoading(true);
      fetch("/api/reports/" + reportId + "/schedule")
        .then(function (r) {
          return r.json();
        })
        .then(function (data) {
          if (data && data.error && !data.schedule) setError(String(data.error));
          else setSchedule(data.schedule);
          setLoading(false);
        })
        .catch(function (e) {
          setError(e && e.message ? e.message : "Failed to load schedule");
          setLoading(false);
        });
    },
    [reportId]
  );

  useEffect(
    function () {
      load();
    },
    [load]
  );

  function patch(partial: Partial<ReportSchedule>) {
    setSchedule(function (prev) {
      if (!prev) return prev;
      return Object.assign({}, prev, partial);
    });
  }

  function addRecipient(event?: FormEvent) {
    if (event) event.preventDefault();
    if (!schedule || !canEdit) return;
    const email = emailDraft.trim().toLowerCase();
    if (!email || email.indexOf("@") < 1) return;
    if (schedule.recipients.indexOf(email) >= 0) {
      setEmailDraft("");
      return;
    }
    patch({ recipients: schedule.recipients.concat([email]) });
    setEmailDraft("");
  }

  function removeRecipient(email: string) {
    if (!schedule || !canEdit) return;
    patch({
      recipients: schedule.recipients.filter(function (row) {
        return row !== email;
      }),
    });
  }

  async function save() {
    if (!schedule || !canEdit) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/reports/" + reportId + "/schedule", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipients: schedule.recipients,
          daysOfWeek: schedule.daysOfWeek,
          sendTime: schedule.sendTime,
          timezone: schedule.timezone,
          enabled: schedule.enabled,
          attachPdf: schedule.attachPdf,
          attachCsv: schedule.attachCsv,
        }),
      });
      const data = await res.json();
      if (!res.ok || (data && data.error)) throw new Error((data && data.error) || "Save failed");
      setSchedule(data.schedule);
      setNotice("Email schedule saved.");
    } catch (e: any) {
      setError(e && e.message ? e.message : "Save failed");
    }
    setSaving(false);
  }

  async function sendTest() {
    if (!schedule || !canEdit) return;
    setTesting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/reports/" + reportId + "/send-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error((data && data.error) || "Test email was not sent");
      setNotice("Test email sent to " + schedule.recipients.join(", ") + ".");
    } catch (e: any) {
      setError(e && e.message ? e.message : "Test email failed");
    }
    setTesting(false);
  }

  if (loading && !schedule) {
    return <p className="text-xs text-m-text-muted">Loading email schedule…</p>;
  }
  if (!schedule) {
    return (
      <PickOneOrFallback
        error={error}
        fallback={<p className="text-xs text-red-300">{PUBLIC_UI_ERROR_MESSAGE}</p>}
      />
    );
  }

  const timezoneOptions = TIMEZONES.slice();
  if (schedule.timezone && TIMEZONES.indexOf(schedule.timezone) < 0) {
    timezoneOptions.unshift(schedule.timezone);
  }

  return (
    <div className="space-y-3">
      <div>
        <p className="text-[11px] uppercase tracking-wide text-m-text-muted font-semibold">Email this report</p>
        <p className="text-[11px] text-m-text-muted mt-1">
          Sends on the days and time below. Each email uses fresh numbers and attaches a new PDF
          {schedule.attachCsv ? " + CSV" : ""}. Delivery is checked about every 15 minutes.
        </p>
      </div>
      {error ? (
        <PickOneOrFallback
          error={error}
          fallback={<p className="text-[11px] text-red-300">{PUBLIC_UI_ERROR_MESSAGE}</p>}
        />
      ) : null}
      {notice ? <p className="text-[11px] text-green-300">{notice}</p> : null}
      <label className="flex items-center justify-between gap-2 text-xs text-m-text">
        <span>Send on this schedule</span>
        <input
          type="checkbox"
          checked={schedule.enabled}
          disabled={!canEdit}
          onChange={function (e) {
            patch({ enabled: e.target.checked });
          }}
        />
      </label>
      <div>
        <p className="text-[11px] text-m-text-muted mb-1">Recipients</p>
        {schedule.recipients.length ? (
          <ul className="space-y-1 mb-2">
            {schedule.recipients.map(function (email) {
              return (
                <li key={email} className="flex items-center justify-between gap-2 text-xs text-white">
                  <span className="truncate">{email}</span>
                  {canEdit ? (
                    <button type="button" onClick={function () { removeRecipient(email); }} className="text-m-text-muted hover:text-white">
                      ×
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-[11px] text-m-text-muted mb-2">No recipients yet. Add an email to start a schedule.</p>
        )}
        {canEdit ? (
          <form onSubmit={addRecipient} className="flex gap-1">
            <input
              type="email"
              value={emailDraft}
              onChange={function (e) {
                setEmailDraft(e.target.value);
              }}
              placeholder="name@company.com"
              className="flex-1 bg-m-dark border border-m-border rounded px-2 py-1 text-[11px] text-white"
            />
            <button type="submit" className="px-2 py-1 rounded border border-m-border text-[11px] text-white">
              Add
            </button>
          </form>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-1">
        {DAYS.map(function (day) {
          const on = hasDay(schedule.daysOfWeek, day.n);
          return (
            <button
              key={day.n}
              type="button"
              disabled={!canEdit}
              onClick={function () {
                patch({ daysOfWeek: toggleDay(schedule.daysOfWeek, day.n) });
              }}
              className={
                "px-2 py-0.5 rounded text-[10px] border " +
                (on ? "bg-m-accent border-m-accent text-m-on-accent" : "border-m-border text-m-text-muted")
              }
            >
              {day.label}
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-[11px] text-m-text-muted">
          Time
          <input
            type="time"
            value={schedule.sendTime}
            disabled={!canEdit}
            onChange={function (e) {
              patch({ sendTime: e.target.value });
            }}
            className="mt-1 w-full bg-m-dark border border-m-border rounded px-2 py-1 text-xs text-white"
          />
        </label>
        <label className="block text-[11px] text-m-text-muted">
          Timezone
          <select
            value={schedule.timezone}
            disabled={!canEdit}
            onChange={function (e) {
              patch({ timezone: e.target.value });
            }}
            className="mt-1 w-full bg-m-dark border border-m-border rounded px-2 py-1 text-xs text-white"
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
      <label className="flex items-center justify-between gap-2 text-xs text-m-text">
        <span>Attach PDF</span>
        <input
          type="checkbox"
          checked={schedule.attachPdf}
          disabled={!canEdit}
          onChange={function (e) {
            patch({ attachPdf: e.target.checked });
          }}
        />
      </label>
      <label className="flex items-center justify-between gap-2 text-xs text-m-text">
        <span>Attach CSV</span>
        <input
          type="checkbox"
          checked={schedule.attachCsv}
          disabled={!canEdit}
          onChange={function (e) {
            patch({ attachCsv: e.target.checked });
          }}
        />
      </label>
      <p className="text-[11px] text-m-text-muted">
        {schedule.lastSentAt ? "Last sent " + schedule.lastSentAt : "Never sent"}
        {schedule.lastError ? " · " + schedule.lastError : ""}
      </p>
      {canEdit ? (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="flex-1 py-1.5 rounded bg-m-accent text-m-on-accent text-[11px] font-medium disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save schedule"}
          </button>
          <button
            type="button"
            onClick={sendTest}
            disabled={testing || saving}
            className="flex-1 py-1.5 rounded border border-m-border text-[11px] text-white disabled:opacity-50"
          >
            {testing ? "Sending…" : "Send test"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
