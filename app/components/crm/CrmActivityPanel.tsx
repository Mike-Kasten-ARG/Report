"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  CRM_ACTIVITY_NOTE_TYPES,
  crmActivityNoteTypeLabel,
  type CrmActivityNote,
  type CrmActivityNoteType,
} from "../../lib/crm/activityModel";
import { fetchCrmActivity, postCrmActivity } from "../../lib/crm/activityClient";
import { displayCrmActivitySubject } from "../../lib/crm/salesWorkflow";

function fmtStamp(value: string) {
  const raw = String(value || "");
  if (!raw) return "Never";
  const date = raw.slice(0, 10);
  const time = raw.length >= 16 ? raw.slice(11, 16) : "";
  return time ? date + " " + time : date;
}

/** Call / email / note log for Account and Opportunity detail. */
export default function CrmActivityPanel({
  entityType,
  entityId,
  entityName,
  nteCustomerId,
  opportunityId,
  compact,
}: {
  entityType: "account" | "contact" | "opportunity";
  entityId: string;
  entityName?: string;
  nteCustomerId?: string;
  opportunityId?: string;
  compact?: boolean;
}) {
  const [notes, setNotes] = useState<CrmActivityNote[]>([]);
  const [lastTouchAt, setLastTouchAt] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [body, setBody] = useState("");
  const [noteType, setNoteType] = useState<CrmActivityNoteType>("note");
  const [followUpAt, setFollowUpAt] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    function () {
      if (!entityId) return;
      let cancelled = false;
      setLoading(true);
      setError("");
      fetchCrmActivity({
        entityType: entityType,
        entityId: entityId,
        nteCustomerId: nteCustomerId,
        limit: compact ? 25 : 50,
      }).then(function (data) {
        if (cancelled) return;
        setNotes(data.notes);
        setLastTouchAt(data.lastTouchAt);
        setError(data.error || "");
        setLoading(false);
      });
      return function () {
        cancelled = true;
      };
    },
    [compact, entityId, entityType, nteCustomerId]
  );

  useEffect(
    function () {
      return load();
    },
    [load]
  );

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!body.trim() || busy) return;
    setBusy(true);
    setError("");
    const result = await postCrmActivity({
      entityType: entityType,
      entityId: entityId,
      entityName: entityName,
      nteCustomerId: nteCustomerId,
      opportunityId: opportunityId,
      noteType: noteType,
      body: body,
      followUpAt: followUpAt,
    });
    setBusy(false);
    if (!result.note) {
      setError(result.error || "Failed to add note");
      return;
    }
    setBody("");
    setNotes(function (prev) {
      return [result.note as CrmActivityNote].concat(prev);
    });
    setLastTouchAt(result.lastTouchAt || result.note.createdAt);
  }

  return (
    <section className={compact ? "mt-4" : "mt-8"} data-crm-slot="activity-notes">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-white">Activity</h2>
        <p className="text-xs text-m-text-muted">Last touch {fmtStamp(lastTouchAt)}</p>
      </div>
      <form onSubmit={onSubmit} className="mt-3 space-y-2">
        <label className="block text-[11px] uppercase tracking-wide text-m-text-muted">
          Type
          <select
            value={noteType}
            onChange={function (e) {
              setNoteType(e.target.value as CrmActivityNoteType);
            }}
            className="ui-input mt-1 w-full"
          >
            {CRM_ACTIVITY_NOTE_TYPES.map(function (type) {
              return (
                <option key={type} value={type}>
                  {crmActivityNoteTypeLabel(type)}
                </option>
              );
            })}
          </select>
        </label>
        <label className="block text-[11px] uppercase tracking-wide text-m-text-muted">
          Follow-up date
          <input
            type="date"
            value={followUpAt}
            onChange={function (e) {
              setFollowUpAt(e.target.value);
            }}
            className="ui-input mt-1 w-full"
          />
        </label>
        <label className="block text-[11px] uppercase tracking-wide text-m-text-muted">
          Note
          <textarea
            value={body}
            onChange={function (e) {
              setBody(e.target.value);
            }}
            rows={compact ? 3 : 4}
            className="ui-input mt-1 w-full"
            placeholder="Log a call, email, or note"
          />
        </label>
        <button type="submit" className="ui-btn-primary px-4" disabled={busy || !body.trim()}>
          {busy ? "Saving…" : "Add activity"}
        </button>
      </form>
      {error ? (
        <p className="mt-3 text-sm text-red-300" role="alert">
          {error}
        </p>
      ) : null}
      {loading ? <p className="mt-3 text-sm text-m-text-muted">Loading activity…</p> : null}
      {!loading && !error && notes.length === 0 ? (
        <p className="mt-3 text-sm text-m-text-muted">No activity yet.</p>
      ) : null}
      <ol className="mt-4 space-y-3">
        {notes.map(function (row) {
          const title = displayCrmActivitySubject(row.subject, "");
          return (
            <li key={row.id} className="ui-card px-3 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-xs font-medium uppercase tracking-wide text-m-accent">
                  {crmActivityNoteTypeLabel(row.noteType)}
                </p>
                <p className="text-xs text-m-text-muted">{fmtStamp(row.createdAt)}</p>
              </div>
              {title && title !== row.body ? <p className="mt-2 text-sm font-medium text-white">{title}</p> : null}
              {row.followUpAt ? <p className="mt-2 text-xs text-m-accent">Follow-up {row.followUpAt}</p> : null}
              <p className="mt-2 whitespace-pre-wrap text-sm text-white">{row.body}</p>
              <p className="mt-2 text-xs text-m-text-muted">
                {row.createdBy || "Unknown"}
                {row.entityType === "contact" && entityType === "account" ? " · " + row.entityName : ""}
              </p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
