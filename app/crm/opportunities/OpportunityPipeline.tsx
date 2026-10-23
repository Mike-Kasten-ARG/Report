"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import OpportunitySoftnessChip from "../../components/crm/OpportunitySoftnessChip";
import { useDeskOpportunityVariance } from "../../components/crm/OpportunityVarianceScope";
import { UiEmpty } from "../../components/UiStates";
import type { CrmOpportunity } from "../../lib/crm/opportunityModel";
import { CRM_OPPORTUNITY_STAGES, formatCrmMoney, hasRequiredNextAction, requireNextActionForStage } from "../../lib/crm/opportunityModel";
import { crmOpportunityApiHref, crmOpportunityHref, crmOpportunityStageHref } from "../../lib/crm/opportunityRoutes";
import { crmDisplayLabel, crmUserFacingError } from "../../lib/crm/userFacing";

const STAGE_HINT: Record<string, string> = {
  Lead: "New demand",
  Quote: "Quote issued",
  Won: "Closed won",
  Lost: "Closed lost",
};

export default function OpportunityPipeline({
  opportunities,
  byStage,
}: {
  opportunities: CrmOpportunity[];
  byStage: Record<(typeof CRM_OPPORTUNITY_STAGES)[number], CrmOpportunity[]>;
}) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState("");
  const [error, setError] = useState("");
  const variance = useDeskOpportunityVariance(opportunities);

  async function onStageChange(opportunity: CrmOpportunity, stage: string) {
    if (stage === opportunity.stage) return;
    if (
      requireNextActionForStage(stage) &&
      !hasRequiredNextAction({ nextAction: opportunity.nextAction, nextActionDue: opportunity.nextActionDue })
    ) {
      router.push(crmOpportunityStageHref(opportunity.id, stage));
      return;
    }
    setPendingId(opportunity.id);
    setError("");
    try {
      const res = await fetch(crmOpportunityApiHref(opportunity.id), {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ stage: stage }),
      });
      const data = await res.json().catch(function () {
        return {};
      });
      if (!res.ok) {
        setError(crmUserFacingError(data.error || "Could not update stage"));
        return;
      }
      router.refresh();
    } catch {
      setError("Could not update stage");
    } finally {
      setPendingId("");
    }
  }

  if (!opportunities.length) {
    return <UiEmpty>No opportunities in this pipeline yet.</UiEmpty>;
  }

  return (
    <div>
      {error ? (
        <p className="mb-3 text-sm text-red-300" role="alert">
          {error}
        </p>
      ) : null}
      <div className="min-w-0 space-y-4 lg:flex lg:gap-3 lg:space-y-0 lg:overflow-x-auto lg:pb-2 lg:table-scroll">
        {CRM_OPPORTUNITY_STAGES.map(function (stage) {
          const cards = byStage[stage] || [];
          let total = 0;
          for (let i = 0; i < cards.length; i++) {
            if (cards[i].amount != null) total += cards[i].amount as number;
          }
          return (
            <section
              key={stage}
              className="flex w-full min-w-0 flex-col rounded-xl border border-m-border bg-m-card/40 lg:w-[16.5rem] lg:shrink-0"
              aria-label={stage}
            >
              <header className="border-b border-m-border px-3 py-3">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-sm font-semibold text-m-text">{stage}</h2>
                  <p className="text-xs text-m-text-muted">{cards.length}</p>
                </div>
                <p className="mt-1 text-[11px] text-m-text-muted">{STAGE_HINT[stage]}</p>
                <p className="mt-1 text-xs text-m-text/80">{formatCrmMoney(total)}</p>
              </header>
              <div className="flex flex-1 flex-col gap-2 p-2">
                {cards.length ? (
                  cards.map(function (opp) {
                    const busy = pendingId === opp.id;
                    return (
                      <article key={opp.id} className="min-w-0 rounded-lg border border-m-border bg-m-dark/70 p-3">
                        <Link
                          href={crmOpportunityHref(opp.id)}
                          className="block break-words text-sm font-medium text-m-text hover:text-m-accent hover:underline underline-offset-2"
                        >
                          {opp.name}
                        </Link>
                        {opp.accountHref ? (
                          <Link
                            href={opp.accountHref}
                            className="mt-1 block truncate text-xs text-m-accent hover:underline"
                          >
                            {crmDisplayLabel(opp.accountName, opp.nteCustomerId, "Account")}
                          </Link>
                        ) : (
                          <p className="mt-1 truncate text-xs text-m-text-muted">{opp.accountName || "No account"}</p>
                        )}
                        <p className="mt-2 text-sm text-m-text">{formatCrmMoney(opp.amount)}</p>
                        <div className="mt-2">
                          <OpportunitySoftnessChip
                            softness={opp.nteCustomerId ? variance.byId[opp.nteCustomerId] || null : null}
                            loading={variance.loading}
                            size="card"
                          />
                        </div>
                        <div className="mt-2 flex items-center justify-between gap-2">
                          <p className="text-[11px] text-m-text-muted">{opp.closeDate || "No close date"}</p>
                          {opp.quoteCount ? (
                            <p className="text-[11px] text-m-text-muted">
                              {opp.quoteCount} {opp.quoteCount === 1 ? "quote" : "quotes"}
                            </p>
                          ) : null}
                        </div>
                        <Link
                          href={crmOpportunityHref(opp.id)}
                          className="ui-btn mt-3 inline-flex min-h-11 w-full items-center justify-center px-3 text-sm"
                        >
                          Open
                        </Link>
                        <label className="sr-only" htmlFor={"stage-" + opp.id}>
                          Stage for {opp.name}
                        </label>
                        <select
                          id={"stage-" + opp.id}
                          className="ui-input mt-2 min-h-11 py-1 text-sm"
                          value={opp.stage}
                          disabled={busy}
                          onChange={function (event) {
                            onStageChange(opp, event.target.value);
                          }}
                        >
                          {CRM_OPPORTUNITY_STAGES.map(function (option) {
                            return (
                              <option key={option} value={option}>
                                {option}
                              </option>
                            );
                          })}
                        </select>
                      </article>
                    );
                  })
                ) : (
                  <p className="px-1 py-6 text-center text-xs text-m-text-muted">Empty</p>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
