import type { Metadata } from "next";
import Link from "next/link";
import CrmPageHeader from "../../components/crm/CrmPageHeader";
import CrmPickOneCompany from "../../components/crm/CrmPickOneCompany";
import { crmPageCombinedDenied } from "../../lib/crm/accountsAuth";
import { CRM_OPPORTUNITIES_HREF, ownerFilterFromParams, quoteStatusFromParams, searchQueryFromParams } from "../../lib/crm/opportunityRoutes";
import CrmOpportunitiesFrame from "../opportunities/CrmOpportunitiesFrame";
import QuotesListClient from "./QuotesListClient";
import QuotesSearchForm from "./QuotesSearchForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Quotes · Ask Mike CRM",
  description: "CRM quotes with converted / expired / open truth.",
};

export default async function CrmQuotesPage({
  searchParams,
}: {
  searchParams: { q?: string | string[]; status?: string | string[]; owner?: string | string[] };
}) {
  const q = searchQueryFromParams(searchParams);
  const status = quoteStatusFromParams(searchParams);
  const owner = ownerFilterFromParams(searchParams);
  if (await crmPageCombinedDenied()) {
    return (
      <CrmOpportunitiesFrame>
        <CrmPickOneCompany title="Quotes" />
      </CrmOpportunitiesFrame>
    );
  }

  return (
    <CrmOpportunitiesFrame>
      <CrmPageHeader title="Quotes">
        Warehouse quote book. Status is open, expired, or converted — converted wins when both are present.
        Conversion KPIs count converted quotes, time to convert, expired quotes, and booked sales-order $ vs quote $ when
        order dollars are on this book.
      </CrmPageHeader>
      <QuotesSearchForm q={q} status={status} owner={owner} />
      <p className="mt-4 text-sm text-m-text-muted">
        <Link href={CRM_OPPORTUNITIES_HREF} className="text-m-accent hover:underline">
          Open opportunity pipeline
        </Link>
      </p>
      <QuotesListClient q={q} status={status} owner={owner} />
    </CrmOpportunitiesFrame>
  );
}
