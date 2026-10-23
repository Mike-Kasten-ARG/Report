"use client";

import { useEffect, useState, type FormEvent } from "react";
import { localIsoDate } from "../../lib/crm/fieldPath";
import {
  CRM_VISIT_OUTCOMES,
  crmVisitOutcome,
  nextFollowUpFromOutcome,
  parseCrmVisitOutcomeId,
  visitOutcomeBody,
  visitOutcomeSubject,
  type CrmVisitOutcomeId,
} from "../../lib/crm/fieldSales";
import { flushFieldSalesQueue, persistFieldSalesWrite } from "../../lib/crm/fieldSalesClient";

export type CrmVisitOutcomeSlotProps = {
  accountId?: string;
  accountName?: string;
  opportunityId?: string;
  opportunityName?: string;
  activityId?: string;
  nextAction?: string;
  onLogged?: () => void;
};

export default function CrmVisitOutcomeSlot({
  accountId,
  accountName,
  opportunityId,
  opportunityName,
  activityId,
  nextAction,
  onLogged,
}: CrmVisitOutcomeSlotProps) {
  const [open, setOpen] = useState(false);
  const [outcomeId, setOutcomeId] = useState<CrmVisitOutcomeId>("spoke");
  const [note, setNote] = useState("");
  const [due, setDue] = useState(nextFollowUpFromOutcome("spoke"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const hasTarget = Boolean(accountId || opportunityId);
  const targetName = opportunityName || accountName || "This stop";
  const outcome = crmVisitOutcome(outcomeId);
  const canSubmit = hasTarget && !busy;

  useEffect(
    function () {
      if (!open) return;
      void flushFieldSalesQueue();
    },
    [open]
  );

  function close() {
    if (busy) return;
    setOpen(false);
    setError("");
  }

  function pickOutcome(id: CrmVisitOutcomeId) {
    setOutcomeId(id);
    setDue(nextFollowUpFromOutcome(id, localIsoDate()));
  }

  async function submit(nextDue?: string) {
    if (!canSubmit) return;
    setBusy(true);
    setError("");
    setSaved("");
    const followUpAt = nextDue !== undefined ? nextDue : due || "";
    const result = await persistFieldSalesWrite({
      kind: followUpAt ? "reschedule" : "complete",
      accountId: accountId,
      accountName: accountName,
      opportunityId: opportunityId,
      opportunityName: opportunityName,
      activityId: activityId,
      type: outcome.type,
      subject: visitOutcomeSubject(outcomeId),
      body: visitOutcomeBody(outcomeId, note),
      followUpAt: followUpAt || undefined,
      nextAction: followUpAt ? note.trim() || outcome.nextAction || nextAction || outcome.label : "",
    });
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setNote("");
    setSaved(result.queued ? "Saved on this phone. It will post when you are back online." : "Outcome logged");
    if (onLogged && !result.queued) onLogged();
    window.setTimeout(function () {
      setSaved("");
      setOpen(false);
    }, 800);
  }

  async function onFormSubmit(event: FormEvent) {
    event.preventDefault();
    await submit();
  }

  return (
    <div
      data-crm-slot="field-visit-outcome"
      data-account-id={accountId || ""}
      data-opportunity-id={opportunityId || ""}
      data-activity-id={activityId || ""}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={function () {
          setOpen(true);
          setError("");
          pickOutcome(outcomeId);
        }}
        className="ui-btn inline-flex min-h-11 items-center justify-center px-3 text-sm"
      >
        Outcome
      </button>
      {open ? (
        <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Visit outcome">
          <button type="button" className="absolute inset-0 bg-black/60" aria-label="Close visit outcome" onClick={close} />
          <form
            onSubmit={onFormSubmit}
            className="absolute inset-x-0 bottom-0 max-h-[92vh] overflow-y-auto rounded-t-2xl border border-m-border bg-m-card px-4 pt-4 shadow-2xl"
            style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom, 0px))" }}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wide text-m-accent">Visit outcome</p>
                <p className="mt-0.5 truncate text-sm font-semibold text-white">{targetName}</p>
              </div>
              <button type="button" className="ui-btn min-h-11 px-3 text-sm" onClick={close}>
                Close
              </button>
            </div>
            <div role="radiogroup" aria-label="Visit outcome" className="mt-3 grid grid-cols-2 gap-2">
              {CRM_VISIT_OUTCOMES.map(function (item) {
                const selected = item.id === outcomeId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={busy}
                    onClick={function () {
                      pickOutcome(parseCrmVisitOutcomeId(item.id));
                    }}
                    className={
                      "min-h-12 rounded-xl border px-3 text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-m-accent/60 " +
                      (selected
                        ? "border-m-accent bg-m-accent text-m-on-accent"
                        : "border-m-border bg-m-dark/70 text-white/85 hover:border-m-accent/50")
                    }
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
            <label className="mt-3 block">
              <span className="sr-only">Outcome note</span>
              <textarea
                value={note}
                rows={2}
                disabled={busy || !hasTarget}
                placeholder="Optional line for the book…"
                onChange={function (event) {
                  setNote(event.target.value);
                }}
                className="ui-input w-full resize-none text-base"
              />
            </label>
            <label className="mt-2 flex items-center gap-2 text-[11px] uppercase tracking-wide text-m-text-muted">
              Next follow-up
              <input
                type="date"
                value={due}
                disabled={busy}
                onChange={function (event) {
                  setDue(event.target.value);
                }}
                className="ui-input min-h-11 flex-1 normal-case tracking-normal"
              />
            </label>
            <button type="submit" disabled={!canSubmit} className="ui-btn-primary mt-3 min-h-12 w-full text-base">
              {busy ? "Saving…" : saved ? saved : due ? "Log + schedule " + due : "Log outcome"}
            </button>
            <button
              type="button"
              disabled={!canSubmit}
              onClick={function () {
                setDue("");
                void submit("");
              }}
              className="ui-btn mt-2 min-h-12 w-full text-base"
            >
              Complete (no further follow-up)
            </button>
            {error ? (
              <p className="mt-2 text-sm text-red-300" role="alert">
                {error}
              </p>
            ) : (
              <p className="mt-2 text-[11px] text-m-text-muted">
                {due
                  ? "Saves the outcome and puts the next follow-up on Today."
                  : "Saves the outcome with no next follow-up."}
              </p>
            )}
          </form>
        </div>
      ) : null}
    </div>
  );
}
