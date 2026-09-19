import type { Metadata } from "next";
import Link from "next/link";
import { DataTimestamp } from "../../components/DashLoadStates";
import { UiError } from "../../components/UiStates";
import { resolveCrmPageContext } from "../../lib/crm/accountsAuth";
import { listCrmQuotes, type CrmQuote } from "../../lib/crm/opportunities";
import { formatCrmMoney } from "../../lib/crm/opportunityModel";
import {
  CRM_OPPORTUNITIES_HREF,
  CRM_QUOTES_HREF,
  crmQuotesHref,
  quoteStatusFromParams,
  searchQueryFromParams,
} from "../../lib/crm/opportunityRoutes";
import { CRM_QUOTE_STATUSES } from "../../lib/crm/quoteTruthModel";
import CrmOpportunitiesFrame from "../opportunities/CrmOpportunitiesFrame";
import QuotesTable from "./QuotesTable";
import { demoPayload } from "../../lib/demo/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Quotes · Ask Mike CRM",
  description: "CRM quotes from public.nte_quotes_h with converted / expired / open truth.",
};

export default async function CrmQuotesPage({
  searchParams,
}: {
  searchParams: { q?: string | string[]; status?: string | string[] };
}) {
  const q = searchQueryFromParams(searchParams);
  const status = quoteStatusFromParams(searchParams);
  let error = "";
  let quotes: CrmQuote[] = [];
  let summary = { total: 0, open: 0, expired: 0, converted: 0, openAmount: 0 };
  let truncated = false;
  try {
    const ctx = await resolveCrmPageContext();
    const data = await listCrmQuotes({ tenantId: ctx.tenantId, q: q, status: status || null, scope: ctx.scope });
    quotes = await demoPayload(data.quotes);
    if (data.source && data.source.summary) summary = data.source.summary;
    truncated = !!(data.source && data.source.truncated);
  } catch (e: any) {
    error = e && e.message ? String(e.message) : "Failed to load CRM quotes";
  }

  return (
    <CrmOpportunitiesFrame>
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Ask Mike CRM</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">Quotes</h1>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
        Warehouse quote book from <code className="text-white/80">public.nte_quotes_h</code>. Status is{" "}
        <code className="text-white/80">open</code>, <code className="text-white/80">expired</code>, or{" "}
        <code className="text-white/80">converted</code> — converted table wins over status letters. Account joins
        existing <code className="text-white/80">nte_customer.cust_num</code>. Converted quotes deep-link the booked
        SO.
      </p>
      <DataTimestamp asOf={new Date().toISOString().slice(0, 10)} extra="Quote book from public.nte_quotes_h" />
      <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="ui-card px-4 py-3">
          <dt className="text-[11px] uppercase tracking-wide text-m-text-muted">Open</dt>
          <dd className="mt-1 text-lg font-semibold text-white">{summary.open}</dd>
          <p className="mt-0.5 text-xs text-m-text-muted">{formatCrmMoney(summary.openAmount)}</p>
        </div>
        <div className="ui-card px-4 py-3">
          <dt className="text-[11px] uppercase tracking-wide text-m-text-muted">Converted</dt>
          <dd className="mt-1 text-lg font-semibold text-white">{summary.converted}</dd>
        </div>
        <div className="ui-card px-4 py-3">
          <dt className="text-[11px] uppercase tracking-wide text-m-text-muted">Expired</dt>
          <dd className="mt-1 text-lg font-semibold text-white">{summary.expired}</dd>
        </div>
        <div className="ui-card px-4 py-3">
          <dt className="text-[11px] uppercase tracking-wide text-m-text-muted">All</dt>
          <dd className="mt-1 text-lg font-semibold text-white">{summary.total}</dd>
        </div>
      </dl>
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
            placeholder="Quote #, customer, cust #, or booked SO"
            className="ui-input"
          />
        </div>
        {status ? <input type="hidden" name="status" value={status} /> : null}
        <div className="flex gap-2">
          <button type="submit" className="ui-btn-primary px-4">
            Search
          </button>
          {q || status ? (
            <a href={CRM_QUOTES_HREF} className="ui-btn px-4">
              Clear
            </a>
          ) : null}
        </div>
      </form>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link
          href={crmQuotesHref({ q: q })}
          className={!status ? "ui-btn-primary px-3 py-1 text-xs" : "ui-btn px-3 py-1 text-xs"}
        >
          All
        </Link>
        {CRM_QUOTE_STATUSES.map(function (value) {
          return (
            <Link
              key={value}
              href={crmQuotesHref({ q: q, status: value })}
              className={status === value ? "ui-btn-primary px-3 py-1 text-xs capitalize" : "ui-btn px-3 py-1 text-xs capitalize"}
            >
              {value}
            </Link>
          );
        })}
      </div>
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
              {status ? " · " + status : ""}
              {q ? " matching “" + q + "”" : ""}
              {truncated ? " · showing first page" : ""}
            </p>
          </div>
          <QuotesTable quotes={quotes} />
        </div>
      )}
    </CrmOpportunitiesFrame>
  );
}
