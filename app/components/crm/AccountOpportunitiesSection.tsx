import Link from "next/link";
import CrmEmptyState from "./CrmEmptyState";
import CrmUiError from "./CrmUiError";
import type { CrmOpportunity } from "../../lib/crm/opportunityModel";
import { formatCrmMoney } from "../../lib/crm/opportunityModel";
import { crmNewOpportunityHref, crmOpportunityHref } from "../../lib/crm/opportunityRoutes";
import { formatDate } from "../../lib/format/display";
import { displayCompanyName } from "../../lib/format/quality";

function OpportunityRow({ opportunity }: { opportunity: CrmOpportunity }) {
  return (
    <li className="min-w-0 overflow-hidden rounded-xl border border-m-border bg-m-dark/70 p-4 lg:rounded-none lg:border-0 lg:border-b lg:border-m-border/50 lg:bg-transparent lg:px-0 lg:py-0">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 lg:items-center lg:gap-4 lg:px-4 lg:py-3">
        <Link
          href={crmOpportunityHref(opportunity.id)}
          className="min-w-0 break-words text-base font-semibold text-m-text hover:text-m-accent lg:text-sm lg:font-medium lg:hover:underline lg:underline-offset-2"
        >
          {displayCompanyName(opportunity.name, { empty: "Untitled opportunity" })}
        </Link>
        <p className="text-sm text-white/90">{opportunity.stage}</p>
        <p className="text-sm tabular-nums text-white/90">{formatCrmMoney(opportunity.amount)}</p>
        <p className="text-sm text-m-text-muted lg:text-white/90">{formatDate(opportunity.closeDate)}</p>
      </div>
    </li>
  );
}

function OpportunityGroup({
  title,
  opportunities,
}: {
  title: string;
  opportunities: CrmOpportunity[];
}) {
  if (!opportunities.length) return null;
  return (
    <div className="mt-4">
      <h3 className="text-[11px] font-medium uppercase tracking-wide text-m-text-muted">{title}</h3>
      <div className="ui-card mt-2 overflow-hidden">
        <div className="hidden border-b border-m-border px-4 py-3 text-[11px] uppercase tracking-wide text-m-text-muted lg:grid lg:grid-cols-4 lg:gap-4">
          <span>Name</span>
          <span>Stage</span>
          <span>Amount</span>
          <span>Close date</span>
        </div>
        <ul className="space-y-3 p-3 lg:space-y-0 lg:p-0">
          {opportunities.map(function (opportunity) {
            return <OpportunityRow key={opportunity.id} opportunity={opportunity} />;
          })}
        </ul>
      </div>
    </div>
  );
}

export default function AccountOpportunitiesSection({
  nteCustomerId,
  open,
  recentClosed,
  loadError,
}: {
  nteCustomerId: string;
  open: CrmOpportunity[];
  recentClosed: CrmOpportunity[];
  loadError?: string;
}) {
  const empty = !open.length && !recentClosed.length;
  const newHref = crmNewOpportunityHref(nteCustomerId);
  const newButton = (
    <Link href={newHref} className="ui-btn-primary min-h-11 px-4">
      New opportunity
    </Link>
  );

  return (
    <section className="mt-10" data-crm-slot="account-opportunities">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold tracking-tight text-m-text">Opportunities</h2>
          <p className="mt-1 text-sm text-m-text-muted">
            Open deals on this account, plus recent closed ones. Each row opens the opportunity.
          </p>
        </div>
        {empty || loadError ? null : newButton}
      </div>
      {loadError ? (
        <div className="mt-4">
          <CrmUiError title="Opportunities" error={loadError} />
          <div className="mt-3">{newButton}</div>
        </div>
      ) : empty ? (
        <div className="mt-4">
          <CrmEmptyState
            title="No opportunities yet"
            body="Start a deal on this account. New opportunity opens the form with this account already filled in."
            action={newButton}
          />
        </div>
      ) : (
        <>
          <OpportunityGroup title="Open" opportunities={open} />
          <OpportunityGroup title="Recent closed" opportunities={recentClosed} />
        </>
      )}
    </section>
  );
}
