import type { Metadata } from "next";
import Link from "next/link";
import { UiError } from "../../components/UiStates";
import { crmAccountsTenantId } from "../../lib/crm/accountsAuth";
import { listCrmQuotes, type CrmQuote } from "../../lib/crm/opportunities";
import { CRM_OPPORTUNITIES_HREF, CRM_QUOTES_HREF, searchQueryFromParams } from "../../lib/crm/opportunityRoutes";
import ChromeProductLabel from "../../components/ChromeProductLabel";
import { CRM_PRODUCT_NAME } from "../../lib/brand";
import CrmOpportunitiesFrame from "../opportunities/CrmOpportunitiesFrame";
import QuotesTable from "./QuotesTable";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Quotes · Ask Mike CRM",
  description: "CRM quotes from public.crm_quotes.",
};

export default async function CrmQuotesPage({
  searchParams,
}: {
  searchParams: { q?: string | string[] };
}) {
  const q = searchQueryFromParams(searchParams);
  let error = "";
  let quotes: CrmQuote[] = [];
  try {
    const tenantId = await crmAccountsTenantId();
    const data = await listCrmQuotes({ tenantId: tenantId, q: q });
    quotes = data.quotes;
  } catch (e: any) {
    error = e && e.message ? String(e.message) : "Failed to load CRM quotes";
  }

  return (
    <CrmOpportunitiesFrame>
      <ChromeProductLabel>{CRM_PRODUCT_NAME}</ChromeProductLabel>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">Quotes</h1>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
        <code className="text-white/80">public.crm_quotes</code> via{" "}
        <code className="text-white/80">CRM_DATABASE_URL</code>. Opportunity names open the pipeline detail; accounts
        use <code className="text-white/80">/crm/accounts/[nteCustomerId]</code>.
      </p>
      <form action={CRM_QUOTES_HREF} method="get" className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <label htmlFor="crm-quote-q" className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-m-text-muted">
            Search
          </label>
          <input
            id="crm-quote-q"
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Quote number, opportunity, or account"
            className="ui-input"
          />
        </div>
        <div className="flex gap-2">
          <button type="submit" className="ui-btn-primary px-4">
            Search
          </button>
          {q ? (
            <a href={CRM_QUOTES_HREF} className="ui-btn px-4">
              Clear
            </a>
          ) : null}
        </div>
      </form>
      <p className="mt-4 text-sm text-m-text-muted">
        <Link href={CRM_OPPORTUNITIES_HREF} className="text-m-accent hover:underline">
          Open opportunity pipeline
        </Link>
      </p>
      {error ? (
        <div className="mt-6">
          <UiError error={error} />
        </div>
      ) : (
        <div className="ui-card mt-6 overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-m-border px-4 py-3">
            <p className="text-sm text-m-text-muted">
              {quotes.length} {quotes.length === 1 ? "quote" : "quotes"}
              {q ? " matching “" + q + "”" : ""}
            </p>
          </div>
          <QuotesTable quotes={quotes} />
        </div>
      )}
    </CrmOpportunitiesFrame>
  );
}
