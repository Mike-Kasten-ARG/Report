"use client";

import { useState } from "react";
import { persistFieldSalesWrite } from "../../lib/crm/fieldSalesClient";

/**
 * Explicit complete on Today: no further follow-up date.
 * Clears the activity reminder and the opportunity next action together.
 */
export type CrmTodayCompleteSlotProps = {
  accountId?: string;
  accountName?: string;
  opportunityId?: string;
  opportunityName?: string;
  activityId?: string;
  nextAction?: string;
  stretch?: boolean;
  onChanged?: () => void;
};

export default function CrmTodayCompleteSlot({
  accountId,
  accountName,
  opportunityId,
  opportunityName,
  activityId,
  nextAction,
  stretch,
  onChanged,
}: CrmTodayCompleteSlotProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const hasTarget = Boolean(accountId || opportunityId || activityId);
  const targetName = opportunityName || accountName || "This follow-up";

  function close() {
    if (busy) return;
    setOpen(false);
    setError("");
  }

  async function submit() {
    if (!hasTarget || busy) return;
    setBusy(true);
    setError("");
    setSaved(false);
    const result = await persistFieldSalesWrite({
      kind: "complete",
      accountId: accountId,
      accountName: accountName,
      opportunityId: opportunityId,
      opportunityName: opportunityName,
      activityId: activityId,
      type: "note",
      body: nextAction ? "Completed — no further follow-up\n" + nextAction : "Completed — no further follow-up",
    });
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setSaved(true);
    if (onChanged && !result.queued) onChanged();
    window.setTimeout(function () {
      setSaved(false);
      setOpen(false);
    }, 700);
  }

  return (
    <div
      data-crm-slot="today-complete"
      data-account-id={accountId || ""}
      data-opportunity-id={opportunityId || ""}
      data-activity-id={activityId || ""}
      className={stretch ? "min-w-0 w-full sm:w-auto" : undefined}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Complete (no further follow-up)"
        disabled={!hasTarget}
        onClick={function () {
          setOpen(true);
          setError("");
        }}
        className={"ui-btn inline-flex min-h-11 items-center justify-center px-3 text-sm" + (stretch ? " w-full sm:w-auto" : "")}
      >
        Complete
      </button>
      {open ? (
        <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Complete follow-up">
          <button type="button" className="absolute inset-0 bg-black/60" aria-label="Close complete" onClick={close} />
          <div
            className="absolute inset-x-0 bottom-0 rounded-t-2xl border border-m-border bg-m-card px-4 pt-4 shadow-2xl"
            style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom, 0px))" }}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wide text-m-accent">Complete</p>
                <p className="mt-0.5 truncate text-sm font-semibold text-white">{targetName}</p>
              </div>
              <button type="button" className="ui-btn min-h-11 px-3 text-sm" onClick={close}>
                Close
              </button>
            </div>
            <p className="mt-3 text-sm text-white/85">
              Finish this follow-up with no further date. It leaves Today and overdue.
            </p>
            <button
              type="button"
              disabled={!hasTarget || busy}
              onClick={function () {
                void submit();
              }}
              className="ui-btn-primary mt-3 min-h-12 w-full text-base"
            >
              {busy ? "Saving…" : saved ? "Completed" : "Complete (no further follow-up)"}
            </button>
            {error ? (
              <p className="mt-2 text-sm text-red-300" role="alert">
                {error}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
