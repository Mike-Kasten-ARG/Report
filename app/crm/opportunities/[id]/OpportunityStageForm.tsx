"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  hasRequiredNextAction,
  requireNextActionForStage,
  requireStageChangeNextAction,
  type CrmOpportunityStage,
} from "../../../lib/crm/opportunityModel";
import { crmOpportunityApiHref } from "../../../lib/crm/opportunityRoutes";
import { crmUserFacingError } from "../../../lib/crm/userFacing";

export default function OpportunityStageForm({
  opportunityId,
  stage,
  requestedStage,
  nextAction: savedNextAction,
  nextActionDue: savedNextActionDue,
  stages,
}: {
  opportunityId: string;
  stage: CrmOpportunityStage;
  requestedStage?: CrmOpportunityStage | "";
  nextAction?: string;
  nextActionDue?: string;
  stages: readonly CrmOpportunityStage[];
}) {
  const router = useRouter();
  const [value, setValue] = useState(requestedStage || stage);
  const [nextAction, setNextAction] = useState(savedNextAction || "");
  const [nextActionDue, setNextActionDue] = useState(savedNextActionDue || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const alreadyHasNext = hasRequiredNextAction({ nextAction: nextAction, nextActionDue: nextActionDue });
  const needsNext = requireNextActionForStage(value) && value !== stage && !alreadyHasNext;

  async function saveStage(next: CrmOpportunityStage, action: string, due: string) {
    const gate = requireStageChangeNextAction({
      from: stage,
      to: next,
      nextAction: action,
      nextActionDue: due,
    });
    if (gate) {
      setError(gate);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const payload: { stage: CrmOpportunityStage; nextAction?: string; nextActionDue?: string } = { stage: next };
      if (requireNextActionForStage(next) && next !== stage) {
        payload.nextAction = action;
        payload.nextActionDue = due;
      }
      const res = await fetch(crmOpportunityApiHref(opportunityId), {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(function () {
        return {};
      });
      if (!res.ok) {
        setValue(stage);
        setError(crmUserFacingError(data.error || "Could not update stage"));
        return;
      }
      router.refresh();
    } catch {
      setValue(stage);
      setError("Could not update stage");
    } finally {
      setBusy(false);
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (value === stage) return;
    await saveStage(value, nextAction, nextActionDue);
  }

  return (
    <form onSubmit={onSubmit} className="ui-card px-4 py-4" data-crm-slot="opp-next-action">
      <label htmlFor="opp-stage" className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-m-text-muted">
        Stage
      </label>
      <select
        id="opp-stage"
        className="ui-input max-w-xs"
        value={value}
        disabled={busy}
        onChange={function (event) {
          const next = event.target.value as CrmOpportunityStage;
          setValue(next);
          setError("");
          if (next === stage) return;
          if (requireNextActionForStage(next) && !alreadyHasNext) return;
          void saveStage(next, nextAction, nextActionDue);
        }}
      >
        {stages.map(function (option) {
          return (
            <option key={option} value={option}>
              {option}
            </option>
          );
        })}
      </select>
      {needsNext ? (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block text-[11px] uppercase tracking-wide text-m-text-muted sm:col-span-2">
            Next action
            <input
              className="ui-input mt-1 w-full"
              value={nextAction}
              required
              placeholder="Call buyer, send revised quote, schedule kickoff…"
              onChange={function (e) {
                setNextAction(e.target.value);
              }}
            />
          </label>
          <label className="block text-[11px] uppercase tracking-wide text-m-text-muted">
            Next action due
            <input
              type="date"
              className="ui-input mt-1 w-full"
              value={nextActionDue}
              required
              onChange={function (e) {
                setNextActionDue(e.target.value);
              }}
            />
          </label>
        </div>
      ) : (
        <p className="mt-3 text-sm text-m-text-muted">
          Moving to Quote, Won, or Lost requires a next action and due date.
        </p>
      )}
      {error ? (
        <p className="mt-3 text-sm text-red-300" role="alert">
          {error}
        </p>
      ) : null}
      {needsNext || value !== stage ? (
        <div className="mt-4">
          <button type="submit" className="ui-btn-primary px-4" disabled={busy || value === stage}>
            {busy ? "Saving…" : needsNext ? "Save stage + next action" : "Save stage"}
          </button>
        </div>
      ) : null}
    </form>
  );
}
