import Link from "next/link";
import { UiEmpty } from "../../components/UiStates";
import type { CrmQuote } from "../../lib/crm/opportunityModel";
import { formatCrmMoney } from "../../lib/crm/opportunityModel";
import { crmOpportunityHref } from "../../lib/crm/opportunityRoutes";

export default function QuotesTable({ quotes, empty }: { quotes: CrmQuote[]; empty?: string }) {
  if (!quotes.length) {
    return <UiEmpty>{empty || "No quotes found for this tenant."}</UiEmpty>;
  }

  return (
    <div className="overflow-x-auto table-scroll">
      <table className="w-full min-w-[44rem] text-sm">
        <thead>
          <tr className="border-b border-m-border">
            <th className="px-4 py-3 text-left font-medium text-m-text-muted">Quote</th>
            <th className="px-4 py-3 text-left font-medium text-m-text-muted">Opportunity</th>
            <th className="px-4 py-3 text-left font-medium text-m-text-muted">Account</th>
            <th className="px-4 py-3 text-left font-medium text-m-text-muted">Amount</th>
            <th className="px-4 py-3 text-left font-medium text-m-text-muted">Status</th>
            <th className="px-4 py-3 text-left font-medium text-m-text-muted">Valid until</th>
          </tr>
        </thead>
        <tbody>
          {quotes.map(function (quote) {
            return (
              <tr key={quote.id} className="border-b border-m-border/50 hover:bg-white/[0.03]">
                <td className="px-4 py-3">
                  <p className="font-medium text-white">{quote.quoteNumber || quote.name || quote.id}</p>
                  {quote.name && quote.name !== quote.quoteNumber ? (
                    <p className="mt-0.5 text-xs text-m-text-muted">{quote.name}</p>
                  ) : null}
                </td>
                <td className="px-4 py-3">
                  {quote.opportunityId ? (
                    <Link
                      href={crmOpportunityHref(quote.opportunityId)}
                      className="text-white hover:text-m-accent hover:underline underline-offset-2"
                    >
                      {quote.opportunityName || quote.opportunityId}
                    </Link>
                  ) : (
                    <span className="text-white/90">—</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  {quote.accountHref ? (
                    <Link href={quote.accountHref} className="text-m-accent hover:underline">
                      {quote.accountName || quote.nteCustomerId}
                    </Link>
                  ) : (
                    <span className="text-white/90">{quote.accountName || "—"}</span>
                  )}
                </td>
                <td className="px-4 py-3 text-white/90">{formatCrmMoney(quote.amount)}</td>
                <td className="px-4 py-3 text-white/90">{quote.status || "—"}</td>
                <td className="px-4 py-3 text-white/90">{quote.validUntil || "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
