import Link from "next/link";
import { UiEmpty } from "../../components/UiStates";
import type { CrmQuote } from "../../lib/crm/opportunityModel";
import { formatCrmMoney } from "../../lib/crm/opportunityModel";
import { formatDaysToConvert } from "../../lib/crm/quoteConversion";
import { displayCompanyName, displayStatus } from "../../lib/format/quality";
import { crmOpportunityHref, crmQuoteHref } from "../../lib/crm/opportunityRoutes";
import { crmDisplayLabel } from "../../lib/crm/userFacing";
import { statusClass } from "./quoteStatusClass";

export { statusClass };

function quoteHref(quote: CrmQuote) {
  return quote.href || crmQuoteHref(quote.quoteNumber || quote.id);
}

function QuoteStatusBadge({ status }: { status: string }) {
  return (
    <span className={"inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize " + statusClass(status)}>
      {displayStatus(status)}
    </span>
  );
}

function QuoteIdentity({ quote }: { quote: CrmQuote }) {
  return (
    <>
      <Link href={quoteHref(quote)} className="font-medium text-white hover:text-m-accent hover:underline underline-offset-2">
        {crmDisplayLabel(quote.quoteNumber || quote.name, "", "Quote")}
      </Link>
      {quote.name && quote.name !== quote.quoteNumber ? (
        <p className="mt-0.5 text-xs text-m-text-muted">{quote.name}</p>
      ) : null}
    </>
  );
}

function QuoteAccount({ quote }: { quote: CrmQuote }) {
  return (
    <>
      {quote.accountHref ? (
        <Link href={quote.accountHref} className="text-m-accent hover:underline">
          {crmDisplayLabel(displayCompanyName(quote.accountName, { empty: "" }), quote.custNum || quote.nteCustomerId, "Account")}
        </Link>
      ) : (
        <span className="text-white/90">{displayCompanyName(quote.accountName)}</span>
      )}
      {crmDisplayLabel(quote.custNum, "", "") ? (
        <p className="mt-0.5 text-xs text-m-text-muted">Account # {crmDisplayLabel(quote.custNum)}</p>
      ) : null}
    </>
  );
}

function BookedSoLink({ quote }: { quote: CrmQuote }) {
  if (quote.soHref && quote.soOrderNum) {
    return (
      <Link href={quote.soHref} className="text-m-accent hover:underline">
        {quote.soOrderNum}
      </Link>
    );
  }
  if (quote.opportunityId) {
    return (
      <Link
        href={crmOpportunityHref(quote.opportunityId)}
        className="text-white hover:text-m-accent hover:underline underline-offset-2"
      >
        {crmDisplayLabel(quote.opportunityName, "", "Opportunity")}
      </Link>
    );
  }
  return null;
}

function BookedSoCell({ quote }: { quote: CrmQuote }) {
  if ((quote.soHref && quote.soOrderNum) || quote.opportunityId) {
    return <BookedSoLink quote={quote} />;
  }
  return <span className="text-white/90">—</span>;
}

export default function QuotesTable({ quotes, empty }: { quotes: CrmQuote[]; empty?: string }) {
  if (!quotes.length) {
    return <UiEmpty>{empty || "No quotes found for this tenant."}</UiEmpty>;
  }

  const showConversionCols = quotes.some(function (quote) {
    return !!quote.converted || quote.status === "converted";
  });

  return (
    <div>
      <ul className="divide-y divide-m-border sm:hidden">
        {quotes.map(function (quote) {
          return (
            <li key={quote.id} className="px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <QuoteIdentity quote={quote} />
                  <div className="mt-1 min-w-0">
                    <QuoteAccount quote={quote} />
                  </div>
                </div>
                <p className="shrink-0 text-sm tabular-nums text-white/90">{formatCrmMoney(quote.amount)}</p>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                <QuoteStatusBadge status={quote.status} />
                <BookedSoLink quote={quote} />
              </div>
            </li>
          );
        })}
      </ul>
      <div className="hidden overflow-x-auto table-scroll sm:block">
        <table className={"w-full text-sm " + (showConversionCols ? "min-w-[58rem]" : "min-w-[52rem]")}>
          <thead>
            <tr className="border-b border-m-border">
              <th className="px-4 py-3 text-left font-medium text-m-text-muted">Quote</th>
              <th className="px-4 py-3 text-left font-medium text-m-text-muted">Account</th>
              <th className="px-4 py-3 text-left font-medium text-m-text-muted">Status</th>
              <th className="px-4 py-3 text-left font-medium text-m-text-muted">$</th>
              <th className="hidden px-4 py-3 text-left font-medium text-m-text-muted sm:table-cell">Booked SO</th>
              {showConversionCols ? (
                <th className="hidden px-4 py-3 text-left font-medium text-m-text-muted sm:table-cell">Days</th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {quotes.map(function (quote) {
              return (
                <tr key={quote.id} className="border-b border-m-border/50 hover:bg-white/[0.03]">
                  <td className="px-4 py-3">
                    <QuoteIdentity quote={quote} />
                  </td>
                  <td className="px-4 py-3">
                    <QuoteAccount quote={quote} />
                  </td>
                  <td className="px-4 py-3">
                    <QuoteStatusBadge status={quote.status} />
                  </td>
                  <td className="px-4 py-3 text-white/90">{formatCrmMoney(quote.amount)}</td>
                  <td className="hidden px-4 py-3 sm:table-cell">
                    <BookedSoCell quote={quote} />
                  </td>
                  {showConversionCols ? (
                    <td className="hidden px-4 py-3 text-white/90 sm:table-cell">
                      {quote.converted || quote.status === "converted"
                        ? formatDaysToConvert(quote.daysToConvert)
                        : "—"}
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
