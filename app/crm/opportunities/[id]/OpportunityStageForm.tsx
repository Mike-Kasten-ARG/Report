"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { CrmOpportunityStage } from "../../../lib/crm/opportunityModel";
import { crmOpportunityApiHref } from "../../../lib/crm/opportunityRoutes";

export default function OpportunityStageForm({
  opportunityId,
  stage,
  stages,
}: {
  opportunityId: string;
  stage: CrmOpportunityStage;
  stages: readonly CrmOpportunityStage[];
}) {
  const router = useRouter();
  const [value, setValue] = useState(stage);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function onChange(next: CrmOpportunityStage) {
    const previous = value;
    setValue(next);
    setBusy(true);
    setError("");
    try {
      const res = await fetch(crmOpportunityApiHref(opportunityId), {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ stage: next }),
      });
      const data = await res.json().catch(function () {
        return {};
      });
      if (!res.ok) {
        setValue(previous);
        setError(String(data.error || "Could not update stage"));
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
    <div>
      <label htmlFor="opp-stage" className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-m-text-muted">
        Stage
      </label>
      <select
        id="opp-stage"
        className="ui-input max-w-xs"
        value={value}
        disabled={busy}
        onChange={function (event) {
          onChange(event.target.value as CrmOpportunityStage);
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
      {error ? (
        <p className="mt-2 text-sm text-red-300" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
