"use client";

import { useEffect, useState, type FormEvent } from "react";
import { localIsoDate, parseIsoDateParam } from "../../lib/crm/fieldPath";
import { logFieldActivity, patchOpportunityNextAction } from "../../lib/crm/fieldPathClient";

/**
 * One-tap reschedule on Today. Opportunities persist nextActionAt;
 * account-only stops log a follow-up date on the existing activity API.
 */
export type CrmTodayRescheduleSlotProps = {
  accountId?: string;
  accountName?: string;
  opportunityId?: string;
  opportunityName?: string;
  nextAction?: string;
  followUpAt?: string;
  /** Full-width trigger in the phone action grid. */
  stretch?: boolean;
  onChanged?: () => void;
};

export default function CrmTodayRescheduleSlot({
  accountId,
  accountName,
  opportunityId,
  opportunityName,
  nextAction,
  followUpAt,
  stretch,
  onChanged,
}: CrmTodayRescheduleSlotProps) {
  const initialDue = parseIsoDateParam(followUpAt, localIsoDate());
  const [open, setOpen] = useState(false);
  const [due, setDue] = useState(initialDue);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const hasTarget = Boolean(accountId || opportunityId);
  const targetName = opportunityName || accountName || "This stop";

  useEffect(
    function () {
      setDue(parseIsoDateParam(followUpAt, localIsoDate()));
    },
    [followUpAt]
  );

  function close() {
    if (busy) return;
    setOpen(false);
    setError("");
  }

  async function submit() {
    if (!hasTarget || !due || busy) return;
    setBusy(true);
    setError("");
    setSaved(false);
    if (opportunityId) {
      const result = await patchOpportunityNextAction(opportunityId, {
        nextAction: nextAction,
        nextActionAt: due,
      });
      setBusy(false);
      if (result.error) {
        setError(result.error);
        return;
      }
    } else {
      const result = await logFieldActivity({
        accountId: accountId,
        entityName: accountName,
        type: "note",
        body: nextAction ? "Rescheduled: " + nextAction : "Rescheduled follow-up",
        followUpAt: due,
      });
      setBusy(false);
      if (!result.activity) {
        setError(result.error || "Failed to reschedule");
        return;
      }
    }
    setSaved(true);
    if (onChanged) onChanged();
    window.setTimeout(function () {
      setSaved(false);
      setOpen(false);
    }, 700);
  }

  async function onFormSubmit(event: FormEvent) {
    event.preventDefault();
    await submit();
  }

  return (
    <div
      data-crm-slot="today-reschedule"
      data-account-id={accountId || ""}
      data-opportunity-id={opportunityId || ""}
      data-follow-up-at={followUpAt || ""}
      className={stretch ? "min-w-0 w-full sm:w-auto" : undefined}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        disabled={!hasTarget}
        onClick={function () {
          setOpen(true);
          setError("");
        }}
        className={
          "ui-btn inline-flex min-h-11 items-center justify-center px-3 text-sm" + (stretch ? " w-full sm:w-auto" : "")
        }
      >
        Reschedule
      </button>
      {open ? (
        <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Reschedule follow-up">
          <button type="button" className="absolute inset-0 bg-black/60" aria-label="Close reschedule" onClick={close} />
          <form
            onSubmit={onFormSubmit}
            className="absolute inset-x-0 bottom-0 rounded-t-2xl border border-m-border bg-m-card px-4 pt-4 shadow-2xl"
            style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom, 0px))" }}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wide text-m-accent">Reschedule</p>
                <p className="mt-0.5 truncate text-sm font-semibold text-white">{targetName}</p>
              </div>
              <button type="button" className="ui-btn min-h-11 px-3 text-sm" onClick={close}>
                Close
              </button>
            </div>
            <label className="mt-3 block">
              <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Due date</span>
              <input
                type="date"
                value={due}
                disabled={busy}
                onChange={function (event) {
                  setDue(event.target.value);
                }}
                className="ui-input min-h-11 w-full"
              />
            </label>
            <button type="submit" disabled={!hasTarget || !due || busy} className="ui-btn-primary mt-3 min-h-12 w-full text-base">
              {busy ? "Saving…" : saved ? "Rescheduled" : "Save date"}
            </button>
            {error ? (
              <p className="mt-2 text-sm text-red-300" role="alert">
                {error}
              </p>
            ) : (
              <p className="mt-2 text-[11px] text-m-text-muted">Moves this stop to the date you pick.</p>
            )}
          </form>
        </div>
      ) : null}
    </div>
  );
}
