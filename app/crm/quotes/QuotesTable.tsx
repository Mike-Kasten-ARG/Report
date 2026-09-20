import Link from "next/link";
import { UiEmpty } from "../../components/UiStates";
import type { CrmQuote } from "../../lib/crm/opportunityModel";
import { formatCrmMoney } from "../../lib/crm/opportunityModel";
import { formatDaysToConvert } from "../../lib/crm/quoteConversion";
import { displayCompanyName, displayStatus, displayText } from "../../lib/format/quality";
import { crmOpportunityHref, crmQuoteHref } from "../../lib/crm/opportunityRoutes";
import { crmDisplayLabel } from "../../lib/crm/userFacing";

function statusClass(status: string) {
  const raw = String(status || "").toLowerCase();
  if (raw === "converted") return "bg-sky-500/15 text-sky-200";
  if (raw === "expired") return "bg-amber-500/15 text-amber-200";
  if (raw === "open") return "bg-emerald-500/15 text-emerald-200";
  return "bg-white/5 text-m-text-muted";
}

export default function QuotesTable({ quotes, empty }: { quotes: CrmQuote[]; empty?: string }) {
  if (!quotes.length) {
    return <UiEmpty>{empty || "No quotes found for this tenant."}</UiEmpty>;
  }

  const showConversionCols = quotes.some(function (quote) {
    return !!quote.converted || quote.status === "converted";
  });

  return (
    <div className="overflow-x-auto table-scroll">
      <table className={"w-full text-sm " + (showConversionCols ? "min-w-[58rem]" : "min-w-[52rem]")}>
        <thead>
          <tr className="border-b border-m-border">
            <th className="px-4 py-3 text-left font-medium text-m-text-muted">Quote</th>
            <th className="px-4 py-3 text-left font-medium text-m-text-muted">Account</th>
            <th className="px-4 py-3 text-left font-medium text-m-text-muted">Status</th>
            <th className="px-4 py-3 text-left font-medium text-m-text-muted">$</th>
            <th className="px-4 py-3 text-left font-medium text-m-text-muted">Booked SO</th>
            {showConversionCols ? <th className="px-4 py-3 text-left font-medium text-m-text-muted">Days</th> : null}
          </tr>
        </thead>
        <tbody>
          {quotes.map(function (quote) {
            const href = quote.href || crmQuoteHref(quote.quoteNumber || quote.id);
            return (
              <tr key={quote.id} className="border-b border-m-border/50 hover:bg-white/[0.03]">
                <td className="px-4 py-3">
                  <Link href={href} className="font-medium text-white hover:text-m-accent hover:underline underline-offset-2">
                    {crmDisplayLabel(quote.quoteNumber || quote.name, "", "Quote")}
                  </Link>
                  {quote.name && quote.name !== quote.quoteNumber ? (
                    <p className="mt-0.5 text-xs text-m-text-muted">{quote.name}</p>
                  ) : null}
                </td>
                <td className="px-4 py-3">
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
                </td>
                <td className="px-4 py-3">
                  <span className={"inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize " + statusClass(quote.status)}>
                    {displayStatus(quote.status)}
                  </span>
                </td>
                <td className="px-4 py-3 text-white/90">{formatCrmMoney(quote.amount)}</td>
                <td className="px-4 py-3">
                  {quote.soHref && quote.soOrderNum ? (
                    <Link href={quote.soHref} className="text-m-accent hover:underline">
                      {quote.soOrderNum}
                    </Link>
                  ) : quote.opportunityId ? (
                    <Link
                      href={crmOpportunityHref(quote.opportunityId)}
                      className="text-white hover:text-m-accent hover:underline underline-offset-2"
                    >
                      {crmDisplayLabel(quote.opportunityName, "", "Opportunity")}
                    </Link>
                  ) : (
                    <span className="text-white/90">—</span>
                  )}
                </td>
                {showConversionCols ? (
                  <td className="px-4 py-3 text-white/90">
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
  );
}
