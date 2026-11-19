import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import CrmUiError from "../../../components/crm/CrmUiError";
import { crmDisplayLabel } from "../../../lib/crm/userFacing";
import { crmPageError } from "../../../lib/crm/schemaErrors";
import CrmPageAccessNotice from "../../../components/crm/CrmPageAccessNotice";
import { crmPageDenied, resolveCrmPageContext } from "../../../lib/crm/accountsAuth";
import { getCrmQuote } from "../../../lib/crm/opportunities";
import { formatCrmMoney } from "../../../lib/crm/opportunityModel";
import { daysBetweenInformDates, formatDaysToConvert } from "../../../lib/crm/quoteConversion";
import { deriveQuoteStatus } from "../../../lib/crm/quoteTruthModel";
import { CRM_QUOTES_HREF } from "../../../lib/crm/opportunityRoutes";
import CrmOpportunitiesFrame from "../../opportunities/CrmOpportunitiesFrame";
import { demoPayload } from "../../../lib/demo/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Quote · Ask Mike CRM",
  description: "CRM quote detail with booked SO deep-link.",
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="ui-card px-4 py-3">
      <dt className="text-[11px] uppercase tracking-wide text-m-text-muted">{label}</dt>
      <dd className="mt-1 break-words text-sm text-white">{children}</dd>
    </div>
  );
}

function quotePageStatus(quote: {
  status?: string | null;
  converted?: boolean | null;
  allStatus?: string | null;
  validUntil?: string | null;
}, detail?: { allStatus?: string | null; expDate?: string | null; validUntil?: string | null } | null) {
  const allStatus = quote.allStatus || (detail && detail.allStatus) || "";
  const expDate = quote.validUntil || (detail && (detail.expDate || detail.validUntil)) || "";
  if (quote.converted || allStatus || expDate) {
    return deriveQuoteStatus({ converted: quote.converted, allStatus: allStatus, expDate: expDate });
  }
  return quote.status || "—";
}

export default async function CrmQuoteDetailPage({ params }: { params: { id: string } }) {
  const quoteId = decodeURIComponent(String(params.id || "")).trim();
  if (!quoteId) notFound();

  if (await crmPageDenied()) {
    return (
      <CrmOpportunitiesFrame>
        <CrmPageAccessNotice title="Quote" />
      </CrmOpportunitiesFrame>
    );
  }

  let error = "";
  let data = null;
  try {
    const ctx = await resolveCrmPageContext();
    data = await demoPayload(
      await getCrmQuote({ tenantId: ctx.tenantId, companyTag: ctx.companyTag, quoteId: quoteId, scope: ctx.scope })
    );
  } catch (e: any) {
    error = crmPageError(e, "Failed to load CRM quote");
  }

  if (!error && !data) notFound();

  const quote = data && data.quote;
  const detail = data && data.detail;
  const dollars = (quote && quote.dollars) || (detail && detail.dollars);
  const lines = detail && detail.lines ? detail.lines : [];
  const bookedSo = detail && detail.bookedSo;
  const statusLabel = quote ? quotePageStatus(quote, detail) : "—";

  return (
    <CrmOpportunitiesFrame>
      <Link href={CRM_QUOTES_HREF} className="text-sm text-m-text-muted hover:text-white">
        ← Quotes
      </Link>
      {error ? (
        <div className="mt-6">
          <CrmUiError title="Quote" error={error} />
        </div>
      ) : quote ? (
        <>
          <p className="mt-4 text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Quote</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">
            {crmDisplayLabel(quote.quoteNumber || quote.name, "", "Quote")}
          </h1>
          <p className="mt-1 text-sm capitalize text-m-text-muted">
            {statusLabel}
            {quote.converted && quote.soOrderNum ? " · booked SO " + quote.soOrderNum : ""}
          </p>
          <dl className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Status">
              <span className="capitalize">{statusLabel}</span>
            </Field>
            <Field label="Account">
              {quote.accountHref ? (
                <Link href={quote.accountHref} className="text-m-accent hover:underline">
                  {crmDisplayLabel(quote.accountName, quote.custNum || quote.nteCustomerId, "Account")}
                </Link>
              ) : (
                crmDisplayLabel(quote.accountName, quote.custNum, "—")
              )}
              {crmDisplayLabel(quote.custNum, "", "") ? (
                <p className="mt-1 text-xs text-m-text-muted">Account # {crmDisplayLabel(quote.custNum)}</p>
              ) : null}
            </Field>
            <Field label="Quote date">{quote.quoteDate || quote.createdAt || "—"}</Field>
            <Field label="Valid until">{quote.validUntil || "—"}</Field>
            <Field label="$">{formatCrmMoney(dollars ? dollars.ordVal : quote.amount)}</Field>
            <Field label="Merchandise">{formatCrmMoney(dollars ? dollars.mdseTot : null)}</Field>
            <Field label="Cost">{formatCrmMoney(dollars ? dollars.costTot : null)}</Field>
            <Field label="GP $">{formatCrmMoney(dollars ? dollars.gp : null)}</Field>
            <Field label="Tax">{formatCrmMoney(dollars ? dollars.taxAmt : null)}</Field>
            <Field label="Freight">{formatCrmMoney(dollars ? dollars.freight : null)}</Field>
            <Field label="Misc">{formatCrmMoney(dollars ? dollars.miscChargeAmt : null)}</Field>
            <Field label="Warehouse status">{quote.allStatus || "—"}</Field>
          </dl>
          {quote.converted ? (
            <section className="ui-card mt-6 px-4 py-4">
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Quote → order</p>
              {quote.soHref && quote.soOrderNum ? (
                <p className="mt-2 text-sm text-white">
                  Converted to{" "}
                  <Link href={quote.soHref} className="text-m-accent hover:underline">
                    SO {quote.soOrderNum}
                  </Link>
                  {quote.convertedEntryDate ? " on " + quote.convertedEntryDate : ""}. Read-only from the booked sales order.
                </p>
              ) : (
                <p className="mt-2 text-sm text-m-text-muted">Converted, but no SO order number is on the bridge row.</p>
              )}
              <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <dt className="text-[11px] uppercase tracking-wide text-m-text-muted">Time to convert</dt>
                  <dd className="mt-1 text-sm text-white">
                    {formatDaysToConvert(
                      quote.daysToConvert != null
                        ? quote.daysToConvert
                        : daysBetweenInformDates(quote.quoteDate || quote.createdAt, quote.convertedEntryDate)
                    )}
                  </dd>
                  <p className="mt-0.5 text-xs text-m-text-muted">
                    {quote.quoteDate || quote.createdAt || quote.convertedEntryDate
                      ? "Quote date → converted entry date."
                      : "No quote date + conversion date pair — not 0 days."}
                  </p>
                </div>
                <div>
                  <dt className="text-[11px] uppercase tracking-wide text-m-text-muted">Quote $</dt>
                  <dd className="mt-1 text-sm text-white">{formatCrmMoney(dollars ? dollars.ordVal : quote.amount)}</dd>
                </div>
                <div>
                  <dt className="text-[11px] uppercase tracking-wide text-m-text-muted">Actual order $</dt>
                  <dd className="mt-1 text-sm text-white">
                    {bookedSo && bookedSo.found
                      ? formatCrmMoney(bookedSo.dollars.ordVal)
                      : quote.soAmount != null
                        ? formatCrmMoney(quote.soAmount)
                        : "—"}
                  </dd>
                  <p className="mt-0.5 text-xs text-m-text-muted">
                    {bookedSo && !bookedSo.found
                      ? "The sales order is no longer open — order $ is unknown, not $0. Conversion still stands."
                      : bookedSo && bookedSo.found
                        ? "Booked sales-order dollars."
                        : "Sales-order dollars are missing — order $ is unknown, not $0."}
                  </p>
                </div>
              </dl>
              {bookedSo && !bookedSo.found ? (
                <p className="mt-2 text-sm text-m-text-muted">
                  SO {bookedSo.orderNum} is no longer an open sales order. The conversion still stands.
                </p>
              ) : null}
            </section>
          ) : null}
          <h2 className="mt-10 text-lg font-semibold text-white">Lines</h2>
          <p className="mt-1 text-sm text-m-text-muted">
            Lines for this quote.
          </p>
          <div className="ui-card mt-4 overflow-hidden">
            {lines.length ? (
              <div className="overflow-x-auto table-scroll">
                <table className="w-full min-w-[44rem] text-sm">
                  <thead>
                    <tr className="border-b border-m-border">
                      <th className="px-4 py-3 text-left font-medium text-m-text-muted">Product</th>
                      <th className="px-4 py-3 text-left font-medium text-m-text-muted">Qty open</th>
                      <th className="px-4 py-3 text-left font-medium text-m-text-muted">Price</th>
                      <th className="px-4 py-3 text-left font-medium text-m-text-muted">Net</th>
                      <th className="px-4 py-3 text-left font-medium text-m-text-muted">GP</th>
                      <th className="px-4 py-3 text-left font-medium text-m-text-muted">Whse</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map(function (line, index) {
                      return (
                        <tr key={line.prod + "-" + index} className="border-b border-m-border/50">
                          <td className="px-4 py-3 text-white">
                            {line.prod || "—"}
                            {line.itemGroup ? <p className="mt-0.5 text-xs text-m-text-muted">{line.itemGroup}</p> : null}
                          </td>
                          <td className="px-4 py-3 text-white/90">{line.qtyOpen == null ? "—" : line.qtyOpen}</td>
                          <td className="px-4 py-3 text-white/90">{formatCrmMoney(line.price)}</td>
                          <td className="px-4 py-3 text-white/90">{formatCrmMoney(line.netPrice)}</td>
                          <td className="px-4 py-3 text-white/90">{formatCrmMoney(line.gpDollars)}</td>
                          <td className="px-4 py-3 text-white/90">{line.warehouse || "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="px-4 py-6 text-sm text-m-text-muted">No lines on this quote.</p>
            )}
          </div>
        </>
      ) : null}
    </CrmOpportunitiesFrame>
  );
}
