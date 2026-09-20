import Link from "next/link";
import { CRM_QUOTES_HREF, crmQuotesHref } from "../../lib/crm/opportunityRoutes";
import { CRM_QUOTE_STATUSES } from "../../lib/crm/quoteTruthModel";

export default function QuotesSearchForm({ q, status }: { q: string; status: string }) {
  return (
    <>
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
    </>
  );
}
