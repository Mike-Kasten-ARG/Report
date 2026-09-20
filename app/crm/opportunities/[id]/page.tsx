import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import OppActivitySlot from "../../../components/crm/OppActivitySlot";
import CrmFieldQuickActions from "../../../components/crm/CrmFieldQuickActions";
import CrmFieldStickyActions from "../../../components/crm/CrmFieldStickyActions";
import CustomerVarianceSection from "../../../components/mikes360/CustomerVarianceSection";
import { UiError } from "../../../components/UiStates";
import { listCrmAccounts } from "../../../lib/crm/accounts";
import { resolveCrmPageContext } from "../../../lib/crm/accountsAuth";
import { crmAccountVarianceApiHref } from "../../../lib/crm/accountsRoutes";
import { getCrmOpportunity } from "../../../lib/crm/opportunities";
import { CRM_OPPORTUNITY_STAGES, formatCrmMoney, parseOpportunityStage } from "../../../lib/crm/opportunityModel";
import { CRM_OPPORTUNITIES_HREF, CRM_QUOTES_HREF } from "../../../lib/crm/opportunityRoutes";
import { displayCrmOwner } from "../../../lib/crm/ownerFilters";
import { crmContactDetailHref, crmContactsByAccountHref } from "../../../lib/crm/routes";
import CrmOpportunitiesFrame from "../CrmOpportunitiesFrame";
import OpportunityEditor, { type AccountOption } from "../OpportunityEditor";
import QuoteEditor from "../QuoteEditor";
import QuotesTable from "../../quotes/QuotesTable";
import OpportunityDetailSoftness from "./OpportunityDetailSoftness";
import OpportunityStageForm from "./OpportunityStageForm";
import { demoPayload } from "../../../lib/demo/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Opportunity · Ask Mike CRM",
  description: "CRM opportunity detail from public.crm_opportunities.",
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="ui-card px-4 py-3">
      <dt className="text-[11px] uppercase tracking-wide text-m-text-muted">{label}</dt>
      <dd className="mt-1 break-words text-sm text-white">{children}</dd>
    </div>
  );
}

export default async function CrmOpportunityDetailPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams?: { stage?: string | string[] };
}) {
  const opportunityId = decodeURIComponent(String(params.id || "")).trim();
  if (!opportunityId) notFound();
  const stageParam = searchParams && searchParams.stage;
  const requestedStageRaw = Array.isArray(stageParam) ? stageParam[0] : stageParam;

  let error = "";
  let data = null;
  let accounts: AccountOption[] = [];
  try {
    const ctx = await resolveCrmPageContext();
    const tenantId = ctx.tenantId;
    data = await getCrmOpportunity({ tenantId: tenantId, opportunityId: opportunityId, scope: ctx.scope });
    try {
      const listed = await listCrmAccounts({ tenantId: tenantId, limit: 400, scope: ctx.scope });
      accounts = listed.map(function (account) {
        return { nteCustomerId: account.nteCustomerId, name: account.name };
      });
    } catch {
      accounts = [];
    }
    data = await demoPayload(data);
    accounts = await demoPayload(accounts);
  } catch (e: any) {
    error = e && e.message ? String(e.message) : "Failed to load CRM opportunity";
  }

  if (!error && !data) notFound();

  const opportunity = data && data.opportunity;
  const quotes = data && data.quotes ? data.quotes : [];

  return (
    <CrmOpportunitiesFrame>
      <Link href={CRM_OPPORTUNITIES_HREF} className="text-sm text-m-text-muted hover:text-white">
        ← Opportunities
      </Link>
      {error ? (
        <div className="mt-6">
          <UiError title="Opportunity" error={error} />
        </div>
      ) : opportunity ? (
        <>
          <p className="mt-4 text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Opportunity</p>
          <h1 className="mt-2 break-words text-2xl font-semibold tracking-tight text-white">{opportunity.name}</h1>
          <p className="mt-1 text-sm text-m-text-muted">
            {opportunity.quoteCount ? opportunity.quoteCount + (opportunity.quoteCount === 1 ? " quote" : " quotes") : "No quotes yet"}
          </p>
          {opportunity.nteCustomerId ? <OpportunityDetailSoftness nteCustomerId={opportunity.nteCustomerId} /> : null}
          <CrmFieldStickyActions>
            <CrmFieldQuickActions
              accountId={opportunity.nteCustomerId}
              accountName={opportunity.accountName}
              opportunityId={opportunity.id}
              opportunityName={opportunity.name}
              nextAction={opportunity.nextAction}
              followUpAt={opportunity.nextActionDue}
              openHref={opportunity.accountHref || CRM_OPPORTUNITIES_HREF}
            />
          </CrmFieldStickyActions>
          <div className="mt-5">
            <OpportunityStageForm
              opportunityId={opportunity.id}
              stage={opportunity.stage}
              requestedStage={requestedStageRaw ? parseOpportunityStage(requestedStageRaw) : ""}
              nextAction={opportunity.nextAction}
              nextActionDue={opportunity.nextActionDue}
              stages={CRM_OPPORTUNITY_STAGES}
            />
          </div>
          <dl className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Account">
              {opportunity.accountHref ? (
                <Link href={opportunity.accountHref} className="font-medium text-m-accent hover:underline">
                  {opportunity.accountName || opportunity.nteCustomerId}
                </Link>
              ) : (
                opportunity.accountName || "—"
              )}
              {opportunity.nteCustomerId ? (
                <p className="mt-1 text-xs text-m-text-muted">
                  nteCustomerId <code className="text-white/80">{opportunity.nteCustomerId}</code>
                </p>
              ) : null}
            </Field>
            <Field label="Amount">{formatCrmMoney(opportunity.amount)}</Field>
            <Field label="Expected close">{opportunity.closeDate || "—"}</Field>
            <Field label="Probability">
              {opportunity.probability == null ? "—" : String(Math.round(opportunity.probability)) + "%"}
            </Field>
            <Field label="Owner">{displayCrmOwner(opportunity.owner)}</Field>
            <Field label="Contact">
              {opportunity.contactId ? (
                <Link href={crmContactDetailHref(opportunity.contactId)} className="text-m-accent hover:underline">
                  {opportunity.contactId}
                </Link>
              ) : (
                "—"
              )}
            </Field>
            <Field label="Lost reason">{opportunity.lostReason || "—"}</Field>
            <Field label="Next action">{opportunity.nextAction || "—"}</Field>
            <Field label="Next action due">{opportunity.nextActionDue || "—"}</Field>
            <Field label="Notes">{opportunity.notes || "—"}</Field>
          </dl>
          <div className="mt-6">
            <OpportunityEditor mode="edit" opportunity={opportunity} accounts={accounts} />
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            {opportunity.accountHref ? (
              <Link href={opportunity.accountHref} className="ui-btn-primary min-h-11 px-4">
                Open account
              </Link>
            ) : null}
            {opportunity.nteCustomerId ? (
              <Link href={crmContactsByAccountHref(opportunity.nteCustomerId)} className="ui-btn min-h-11 px-4">
                Account contacts
              </Link>
            ) : null}
            <Link href={CRM_QUOTES_HREF} className="ui-btn min-h-11 px-4">
              All quotes
            </Link>
          </div>
          {opportunity.nteCustomerId ? (
            <CustomerVarianceSection chrome="crm" apiHref={crmAccountVarianceApiHref(opportunity.nteCustomerId)} />
          ) : (
            <section className="ui-card mt-6 px-4 py-4">
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Variance</p>
              <p className="mt-2 text-sm text-m-text-muted">
                YTD vs prior-year YTD needs an account on this opportunity so we can read invoice lines.
              </p>
            </section>
          )}
          <OppActivitySlot
            opportunityId={opportunity.id}
            opportunityName={opportunity.name}
            nteCustomerId={opportunity.nteCustomerId}
          />
          <h2 className="mt-10 text-lg font-semibold text-white">Quotes</h2>
          <p className="mt-1 text-sm text-m-text-muted">
            Pipeline notes on <code className="text-white/80">public.crm_quotes</code>. Warehouse quote → order truth
            lives on{" "}
            <Link href={CRM_QUOTES_HREF} className="text-m-accent hover:underline">
              Quotes
            </Link>
            .
          </p>
          <div className="ui-card mt-4 overflow-hidden">
            <QuotesTable quotes={quotes} empty="No quotes on this opportunity." />
          </div>
          <div className="mt-4 flex flex-wrap items-start gap-2 pb-24 md:pb-0">
            <QuoteEditor opportunityId={opportunity.id} nteCustomerId={opportunity.nteCustomerId} />
            {quotes.map(function (quote) {
              return (
                <QuoteEditor
                  key={quote.id}
                  opportunityId={opportunity.id}
                  nteCustomerId={opportunity.nteCustomerId || quote.nteCustomerId}
                  quote={quote}
                />
              );
            })}
          </div>
        </>
      ) : null}
    </CrmOpportunitiesFrame>
  );
}
