"use client";

import { useState } from "react";
import { CRM_OPPORTUNITY_STAGES, type CrmOpportunityStage } from "../../lib/crm/opportunityModel";
import { patchOpportunityNextAction } from "../../lib/crm/fieldPathClient";

export default function CrmFieldStagePad({
  opportunityId,
  stage,
  nextAction,
  onSaved,
}: {
  opportunityId: string;
  stage: string;
  nextAction?: string;
  onSaved: (next: { stage: string; nextAction: string }) => void;
}) {
  const [value, setValue] = useState(stage || "Lead");
  const [note, setNote] = useState(nextAction || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(nextStage: CrmOpportunityStage) {
    if (!opportunityId || busy) return;
    const previous = value;
    setValue(nextStage);
    setBusy(true);
    setError("");
    const result = await patchOpportunityNextAction(opportunityId, {
      stage: nextStage,
      nextAction: note.trim() || undefined,
    });
    setBusy(false);
    if (result.error) {
      setValue(previous);
      setError(result.error);
      return;
    }
    onSaved({ stage: result.stage || nextStage, nextAction: result.nextAction || note });
  }

  return (
    <div className="mt-3 space-y-2">
      <p className="text-[11px] font-medium uppercase tracking-wide text-m-text-muted">Stage</p>
      <div className="grid grid-cols-2 gap-2">
        {CRM_OPPORTUNITY_STAGES.map(function (option) {
          const active = value === option;
          return (
            <button
              key={option}
              type="button"
              disabled={busy}
              onClick={function () {
                save(option);
              }}
              className={
                "min-h-11 rounded-xl border px-3 text-sm font-semibold " +
                (active
                  ? "border-m-accent bg-m-accent text-m-on-accent"
                  : "border-m-border bg-m-dark/50 text-white hover:border-m-accent")
              }
            >
              {option}
            </button>
          );
        })}
      </div>
      <label className="block text-[11px] uppercase tracking-wide text-m-text-muted">
        Next action
        <input
          value={note}
          onChange={function (event) {
            setNote(event.target.value);
          }}
          className="ui-input mt-1 w-full"
          placeholder="Call buyer / send cut sheet"
        />
      </label>
      {error ? (
        <p className="text-sm text-red-300" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
