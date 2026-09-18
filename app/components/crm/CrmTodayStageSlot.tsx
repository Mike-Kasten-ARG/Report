"use client";

import { useEffect, useState } from "react";
import { CRM_OPPORTUNITY_STAGES, localIsoDate, todayStageChipValue } from "../../lib/crm/fieldPath";
import { fetchCrmOpportunity, patchOpportunityNextAction } from "../../lib/crm/fieldPathClient";
import { type CrmOpportunityStage } from "../../lib/crm/opportunityModel";

/**
 * Web Designer slot — mobile opportunity stage picker.
 * Persist only via patchOpportunityNextAction(id, { stage, nextAction, nextActionAt }).
 * Coder 5 owns Today list wiring; this slot does not fetch follow-ups.
 */
export type CrmTodayStageSlotProps = {
  opportunityId: string;
  stage?: string;
  nextAction?: string;
  nextActionAt?: string;
  onChanged?: () => void;
};

function selectedClass(stage: CrmOpportunityStage): string {
  if (stage === "Won") return "border-emerald-400/70 bg-emerald-500/20 text-white";
  if (stage === "Lost") return "border-rose-400/60 bg-rose-500/15 text-white";
  if (stage === "Quote") return "border-m-accent bg-m-accent text-m-on-accent";
  return "border-m-accent/80 bg-m-accent-2/45 text-white";
}

export default function CrmTodayStageSlot({
  opportunityId,
  stage,
  nextAction,
  nextActionAt,
  onChanged,
}: CrmTodayStageSlotProps) {
  const stamped = todayStageChipValue(stage);
  const [value, setValue] = useState<CrmOpportunityStage | "">(stamped);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(
    function () {
      setValue(todayStageChipValue(stage));
    },
    [stage]
  );

  useEffect(
    function () {
      if (todayStageChipValue(stage) || !opportunityId) return;
      let cancelled = false;
      fetchCrmOpportunity(opportunityId).then(function (data) {
        if (cancelled || data.error) return;
        const live = todayStageChipValue(data.stage);
        if (live) setValue(live);
      });
      return function () {
        cancelled = true;
      };
    },
    [opportunityId, stage]
  );

  if (!opportunityId) return null;

  async function pick(next: CrmOpportunityStage) {
    if (busy || next === value) return;
    const previous = value;
    setValue(next);
    setBusy(true);
    setError("");
    const result = await patchOpportunityNextAction(opportunityId, {
      stage: next,
      nextAction: nextAction,
      nextActionAt: nextActionAt || localIsoDate(),
    });
    setBusy(false);
    if (result.error) {
      setValue(previous);
      setError(result.error);
      return;
    }
    if (result.stage) setValue(todayStageChipValue(result.stage) || next);
    if (onChanged) onChanged();
  }

  return (
    <div
      data-crm-slot="today-stage"
      data-opportunity-id={opportunityId}
      data-stage={value || stage || ""}
      data-next-action={nextAction || ""}
      className="w-full"
    >
      <div role="radiogroup" aria-label="Opportunity stage" className="grid grid-cols-4 gap-1">
        {CRM_OPPORTUNITY_STAGES.map(function (option) {
          const selected = !!value && option === value;
          return (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={busy}
              onClick={function () {
                void pick(option);
              }}
              className={
                "min-h-11 rounded-lg border px-1 text-[11px] font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-m-accent/60 " +
                (selected
                  ? selectedClass(option)
                  : "border-m-border bg-m-dark/65 text-white/80 hover:border-m-accent/50")
              }
            >
              {option}
            </button>
          );
        })}
      </div>
      {error ? (
        <p className="mt-1 text-xs text-red-300" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
