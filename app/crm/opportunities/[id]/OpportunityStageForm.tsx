"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { postCrmActivity } from "../../../lib/crm/activityClient";
import type { CrmOpportunityStage } from "../../../lib/crm/opportunityModel";
import { crmOpportunityApiHref } from "../../../lib/crm/opportunityRoutes";
import { requireNextActionForStage, requireStageNextAction } from "../../../lib/crm/salesWorkflow";

export default function OpportunityStageForm({
  opportunityId,
  opportunityName,
  nteCustomerId,
  stage,
  stages,
}: {
  opportunityId: string;
  opportunityName?: string;
  nteCustomerId?: string;
  stage: CrmOpportunityStage;
  stages: readonly CrmOpportunityStage[];
}) {
  const router = useRouter();
  const [value, setValue] = useState(stage);
  const [nextAction, setNextAction] = useState("");
  const [followUpAt, setFollowUpAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const needsNext = requireNextActionForStage(value);

  async function save(event: FormEvent) {
    event.preventDefault();
    const previous = stage;
    const gate = requireStageNextAction({ stage: value, nextAction: nextAction, followUpAt: followUpAt });
    if (gate) {
      setError(gate);
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (needsNext) {
        const logged = await postCrmActivity({
          entityType: "opportunity",
          entityId: opportunityId,
          entityName: opportunityName,
          nteCustomerId: nteCustomerId,
          opportunityId: opportunityId,
          noteType: "note",
          body: nextAction,
          followUpAt: followUpAt,
          nextAction: nextAction,
        });
        if (!logged.note) {
          setError(logged.error || "Could not save next action");
          setBusy(false);
          return;
        }
      }
      if (value !== previous) {
        const res = await fetch(crmOpportunityApiHref(opportunityId), {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ stage: value }),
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
        <button type="submit" className="ui-btn-primary px-4" disabled={busy || (value === stage && !needsNext)}>
          {busy ? "Saving…" : needsNext ? "Save stage + next action" : "Save stage"}
        </button>
      </div>
    </form>
  );
}
