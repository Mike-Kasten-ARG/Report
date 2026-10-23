"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import OpportunitySoftnessChip from "../../components/crm/OpportunitySoftnessChip";
import { useDeskOpportunityVariance } from "../../components/crm/OpportunityVarianceScope";
import { UiEmpty } from "../../components/UiStates";
import OpportunityStaleBadge from "../../components/crm/OpportunityStaleBadge";
import type { CrmOpportunity } from "../../lib/crm/opportunityModel";
import { formatCrmMoney, hasRequiredNextAction } from "../../lib/crm/opportunityModel";
import { formatDate } from "../../lib/format/display";
import { displayCrmOwner } from "../../lib/crm/ownerFilters";
import { displayCompanyName } from "../../lib/format/quality";
import { crmDisplayLabel, crmUserFacingError } from "../../lib/crm/userFacing";
import { crmOpportunityApiHref, crmOpportunityHref, crmOpportunityStageHref } from "../../lib/crm/opportunityRoutes";
import { staleEmptyCopy, type CrmStaleOpportunity } from "../../lib/crm/stalePipeline";

export default function OpenOpportunitiesTable({
  opportunities,
  staleOnly,
  owner,
}: {
  opportunities: Array<CrmOpportunity | CrmStaleOpportunity>;
  staleOnly?: boolean;
  owner?: string;
}) {
  const variance = useDeskOpportunityVariance(opportunities);
  const router = useRouter();
  const [pendingId, setPendingId] = useState("");
  const [error, setError] = useState("");

  async function markStage(opportunity: CrmOpportunity, stage: "Won" | "Lost") {
    if (!hasRequiredNextAction({ nextAction: opportunity.nextAction, nextActionDue: opportunity.nextActionDue })) {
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
    return (
      <UiEmpty>
        {staleOnly
          ? staleEmptyCopy()
          : owner
            ? "No open opportunities for owner " + owner + " in this book."
            : "No open opportunities yet."}
      </UiEmpty>
    );
  }

  return (
    <div className="min-w-0">
      {error ? (
        <p className="mb-3 text-sm text-red-300" role="alert">
          {error}
        </p>
      ) : null}
      <ul className="space-y-3 lg:hidden">
        {opportunities.map(function (opp) {
          const busy = pendingId === opp.id;
          const stale = "stale" in opp ? !!opp.stale : false;
          return (
            <li
              key={opp.id}
              className={
                "min-w-0 overflow-hidden rounded-xl border border-m-border bg-m-dark/70 p-4 " +
                (stale ? "border-l-2 border-l-red-500 bg-red-500/[0.06]" : "")
              }
              data-stale={stale ? "1" : "0"}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <Link
                  href={crmOpportunityHref(opp.id)}
                  className="min-w-0 break-words text-base font-semibold text-m-text hover:text-m-accent"
                >
                  {displayCompanyName(opp.name, { empty: "Untitled opportunity" })}
                </Link>
                <OpportunityStaleBadge mark={"stale" in opp ? opp : null} />
              </div>
              {opp.accountHref ? (
                <Link href={opp.accountHref} className="mt-1 block truncate text-sm text-m-accent">
                  {crmDisplayLabel(displayCompanyName(opp.accountName, { empty: "" }), opp.nteCustomerId, "—")}
                </Link>
              ) : (
                <p className="mt-1 truncate text-sm text-m-text-muted">{displayCompanyName(opp.accountName)}</p>
              )}
              <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                <p className="text-m-text/90">{opp.stage}</p>
                <p className="text-right tabular-nums text-m-text/90">{formatCrmMoney(opp.amount)}</p>
                <p className="text-m-text-muted">{displayCrmOwner(opp.owner)}</p>
                <p className="text-right text-m-text-muted">{formatDate(opp.closeDate)}</p>
              </div>
              <div className="mt-3">
                <OpportunitySoftnessChip
                  softness={opp.nteCustomerId ? variance.byId[opp.nteCustomerId] || null : null}
                  loading={variance.loading}
                  size="card"
                />
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Link href={crmOpportunityHref(opp.id)} className="ui-btn min-h-11 w-full px-3 text-sm">
                  Open
                </Link>
                <button
                  type="button"
                  className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-green-500/40 bg-green-500/15 px-3 text-sm font-medium text-green-300 hover:bg-green-500/25 disabled:opacity-50"
                  disabled={busy}
                  onClick={function () {
                    markStage(opp, "Won");
                  }}
                >
                  Won
                </button>
                <button
                  type="button"
                  className="col-span-2 inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-red-500/40 bg-red-500/15 px-3 text-sm font-medium text-red-300 hover:bg-red-500/25 disabled:opacity-50"
                  disabled={busy}
                  onClick={function () {
                    markStage(opp, "Lost");
                  }}
                >
                  Lost
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="hidden overflow-x-auto table-scroll lg:block">
        <table className="w-full min-w-[60rem] text-sm">
          <thead>
            <tr className="border-b border-m-border">
              <th className="px-4 py-3 text-left font-medium text-m-text-muted">Name</th>
              <th className="px-4 py-3 text-left font-medium text-m-text-muted">Account</th>
              <th className="px-4 py-3 text-left font-medium text-m-text-muted">Account YTD</th>
              <th className="px-4 py-3 text-left font-medium text-m-text-muted">Stage</th>
              <th className="px-4 py-3 text-left font-medium text-m-text-muted">Amount</th>
              <th className="px-4 py-3 text-left font-medium text-m-text-muted">Owner</th>
              <th className="px-4 py-3 text-left font-medium text-m-text-muted">Close date</th>
              <th className="px-4 py-3 text-right font-medium text-m-text-muted">Close</th>
            </tr>
          </thead>
          <tbody>
            {opportunities.map(function (opp) {
              const busy = pendingId === opp.id;
              const stale = "stale" in opp ? !!opp.stale : false;
              return (
                <tr
                  key={opp.id}
                  className={
                    "border-b border-l-2 border-m-border/50 hover:bg-white/[0.03] " +
                    (stale ? "border-l-red-500 bg-red-500/[0.06]" : "border-l-transparent")
                  }
                  data-stale={stale ? "1" : "0"}
                >
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={crmOpportunityHref(opp.id)}
                        className="font-medium text-m-text hover:text-m-accent hover:underline underline-offset-2"
                      >
                        {displayCompanyName(opp.name, { empty: "Untitled opportunity" })}
                      </Link>
                      <OpportunityStaleBadge mark={"stale" in opp ? opp : null} />
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {opp.accountHref ? (
                      <Link href={opp.accountHref} className="text-m-accent hover:underline">
                        {crmDisplayLabel(displayCompanyName(opp.accountName, { empty: "" }), opp.nteCustomerId, "—")}
                      </Link>
                    ) : (
                      <span className="text-m-text/90">{displayCompanyName(opp.accountName)}</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <OpportunitySoftnessChip
                      softness={opp.nteCustomerId ? variance.byId[opp.nteCustomerId] || null : null}
                      loading={variance.loading}
                      size="table"
                    />
                  </td>
                  <td className="px-4 py-3 text-m-text/90">{opp.stage}</td>
                  <td className="px-4 py-3 tabular-nums text-m-text/90">{formatCrmMoney(opp.amount)}</td>
                  <td className="px-4 py-3 text-m-text/90">{displayCrmOwner(opp.owner)}</td>
                  <td className="px-4 py-3 text-m-text/90">{formatDate(opp.closeDate)}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        className="rounded-md border border-green-500/40 bg-green-500/15 px-2.5 py-1 text-xs font-medium text-green-300 hover:bg-green-500/25 disabled:opacity-50"
                        disabled={busy}
                        onClick={function () {
                          markStage(opp, "Won");
                        }}
                      >
                        Won
                      </button>
                      <button
                        type="button"
                        className="rounded-md border border-red-500/40 bg-red-500/15 px-2.5 py-1 text-xs font-medium text-red-300 hover:bg-red-500/25 disabled:opacity-50"
                        disabled={busy}
                        onClick={function () {
                          markStage(opp, "Lost");
                        }}
                      >
                        Lost
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
