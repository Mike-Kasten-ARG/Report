import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import OppActivitySlot from "../../../components/crm/OppActivitySlot";
import CrmFieldQuickActions from "../../../components/crm/CrmFieldQuickActions";
import CrmFieldStickyActions from "../../../components/crm/CrmFieldStickyActions";
import CustomerVarianceSection from "../../../components/mikes360/CustomerVarianceSection";
import CrmUiError from "../../../components/crm/CrmUiError";
import { crmDisplayLabel } from "../../../lib/crm/userFacing";
import { crmPageError } from "../../../lib/crm/schemaErrors";
import { listCrmAccounts } from "../../../lib/crm/accounts";
import CrmPageAccessNotice from "../../../components/crm/CrmPageAccessNotice";
import { crmPageDenied, resolveCrmPageContext } from "../../../lib/crm/accountsAuth";
import { crmAccountVarianceApiHref } from "../../../lib/crm/accountsRoutes";
import { opportunityContactDetailLines } from "../../../lib/crm/accountOpportunities";
import { loadCrmContact } from "../../../lib/crm/contacts";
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
  description: "CRM opportunity detail.",
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="ui-card px-4 py-3">
      <dt className="text-[11px] uppercase tracking-wide text-m-text-muted">{label}</dt>
      <dd className="mt-1 break-words text-sm text-m-text">{children}</dd>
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

  if (await crmPageDenied()) {
    return (
      <CrmOpportunitiesFrame>
        <CrmPageAccessNotice title="Opportunity" />
      </CrmOpportunitiesFrame>
    );
  }

  let error = "";
  let data = null;
  let accounts: AccountOption[] = [];
  let contactName = "";
  let contactTitle = "";
  let contactPhone = "";
  let contactMissing = false;
  try {
    const ctx = await resolveCrmPageContext();
    const tenantId = ctx.tenantId;
    data = await getCrmOpportunity({
      tenantId: tenantId,
      companyTag: ctx.companyTag,
      opportunityId: opportunityId,
      scope: ctx.scope,
    });
    const contactId = data && data.opportunity ? data.opportunity.contactId : "";
    const [listed, loadedContact] = await Promise.all([
      listCrmAccounts({ tenantId: tenantId, companyTag: ctx.companyTag, limit: 400, scope: ctx.scope }).catch(function () {
        return [] as Awaited<ReturnType<typeof listCrmAccounts>>;
      }),
      contactId
        ? // Tenant-only lookup: the opportunity was already book-scoped above.
          loadCrmContact(contactId, { tenantId: tenantId, companyTag: ctx.companyTag }).catch(function () {
            return null;
          })
        : Promise.resolve(null),
    ]);
    accounts = listed.map(function (account) {
      return { nteCustomerId: account.nteCustomerId, name: account.name };
    });
    data = await demoPayload(data);
    accounts = await demoPayload(accounts);
    const contact = loadedContact ? await demoPayload(loadedContact.contact) : null;
    const lines = opportunityContactDetailLines(contact);
    if (lines) {
      contactName = lines.name;
      contactTitle = lines.title;
      contactPhone = lines.phone;
    } else if (contactId) {
      contactMissing = true;
    }
  } catch (e: any) {
    error = crmPageError(e, "Failed to load CRM opportunity");
  }

  if (!error && !data) notFound();

  const opportunity = data && data.opportunity;
  const quotes = data && data.quotes ? data.quotes : [];

  return (
    <CrmOpportunitiesFrame>
      <Link href={CRM_OPPORTUNITIES_HREF} className="text-sm text-m-text-muted hover:text-m-text">
        ← Opportunities
      </Link>
      {error ? (
        <div className="mt-6">
          <CrmUiError title="Opportunity" error={error} />
        </div>
      ) : opportunity ? (
        <>
          <p className="mt-4 text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Opportunity</p>
          <h1 className="mt-2 break-words text-2xl font-semibold tracking-tight text-m-text">{opportunity.name}</h1>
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
                  {crmDisplayLabel(opportunity.accountName, opportunity.nteCustomerId, "Account")}
                </Link>
              ) : (
                crmDisplayLabel(opportunity.accountName, "", "—")
              )}
            </Field>
            <Field label="Amount">{formatCrmMoney(opportunity.amount)}</Field>
            <Field label="Expected close">{opportunity.closeDate || "—"}</Field>
            <Field label="Probability">
              {opportunity.probability == null ? "—" : String(Math.round(opportunity.probability)) + "%"}
            </Field>
            <Field label="Owner">{displayCrmOwner(opportunity.owner)}</Field>
            <Field label="Contact">
              {opportunity.contactId ? (
                <span>
                  <Link href={crmContactDetailHref(opportunity.contactId)} className="font-medium text-m-accent hover:underline">
                    {contactName || (contactMissing ? "Contact not found" : "Open contact")}
                  </Link>
                  {contactTitle ? <span className="mt-1 block text-sm text-m-text-muted">{contactTitle}</span> : null}
                  {contactPhone ? <span className="mt-1 block text-sm text-m-text-muted">{contactPhone}</span> : null}
                </span>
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
            <OpportunityEditor
              mode="edit"
              opportunity={opportunity}
              accounts={accounts}
              initialContactName={contactName}
            />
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
          <h2 className="mt-10 text-lg font-semibold text-m-text">Quotes</h2>
          <p className="mt-1 text-sm text-m-text-muted">
            Pipeline notes on this opportunity. Warehouse quote → order truth lives on{" "}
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
