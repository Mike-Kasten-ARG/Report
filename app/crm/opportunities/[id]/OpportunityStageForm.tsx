"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { CrmOpportunityStage } from "../../../lib/crm/opportunityModel";
import { crmOpportunityApiHref } from "../../../lib/crm/opportunityRoutes";
import { requireNextActionForStage, requireStageChangeNextAction } from "../../../lib/crm/salesWorkflow";

export default function OpportunityStageForm({
  opportunityId,
  stage,
  requestedStage,
  stages,
}: {
  opportunityId: string;
  opportunityName?: string;
  nteCustomerId?: string;
  stage: CrmOpportunityStage;
  requestedStage?: CrmOpportunityStage | "";
  stages: readonly CrmOpportunityStage[];
}) {
  const router = useRouter();
  const [value, setValue] = useState(requestedStage || stage);
  const [nextAction, setNextAction] = useState("");
  const [followUpAt, setFollowUpAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const needsNext = requireNextActionForStage(value) && value !== stage;

  async function save(event: FormEvent) {
    event.preventDefault();
    const previous = stage;
    const gate = requireStageChangeNextAction({
      from: previous,
      to: value,
      nextAction: nextAction,
      followUpAt: followUpAt,
    });
    if (gate) {
      setError(gate);
      return;
    }
    if (value === previous) return;
    setBusy(true);
    setError("");
    try {
      const payload: { stage: CrmOpportunityStage; nextAction?: string; followUpAt?: string } = { stage: value };
      if (needsNext) {
        payload.nextAction = nextAction;
        payload.followUpAt = followUpAt;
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
        setValue(previous);
        setError(String(data.error || "Could not update stage"));
        setBusy(false);
        return;
      }
      router.refresh();
    } catch {
      setValue(previous);
      setError("Could not update stage");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="ui-card px-4 py-4" data-crm-slot="opp-next-action">
      <label htmlFor="opp-stage" className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-m-text-muted">
        Stage
      </label>
      <select
        id="opp-stage"
        className="ui-input max-w-xs"
        value={value}
        disabled={busy}
        onChange={function (event) {
          setValue(event.target.value as CrmOpportunityStage);
          setError("");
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
            Follow-up date
            <input
              type="date"
              className="ui-input mt-1 w-full"
              value={followUpAt}
              required
              onChange={function (e) {
                setFollowUpAt(e.target.value);
              }}
            />
          </label>
        </div>
      ) : (
        <p className="mt-3 text-sm text-m-text-muted">
          Moving to Quote, Won, or Lost requires a next action and follow-up date.
        </p>
      )}
      {error ? (
        <p className="mt-3 text-sm text-red-300" role="alert">
          {error}
        </p>
      ) : null}
      <div className="mt-4">
        <button type="submit" className="ui-btn-primary px-4" disabled={busy || value === stage}>
          {busy ? "Saving…" : needsNext ? "Save stage + next action" : "Save stage"}
        </button>
      </div>
    </form>
  );
}
