import type { Metadata } from "next";
import Link from "next/link";
import CrmPageHeader from "../../components/crm/CrmPageHeader";
import { CRM_OPPORTUNITIES_HREF, ownerFilterFromParams, quoteStatusFromParams, searchQueryFromParams } from "../../lib/crm/opportunityRoutes";
import CrmOpportunitiesFrame from "../opportunities/CrmOpportunitiesFrame";
import QuotesListClient from "./QuotesListClient";
import QuotesSearchForm from "./QuotesSearchForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Quotes · Ask Mike CRM",
  description: "CRM quotes from public.nte_quotes_h with converted / expired / open truth.",
};

export default function CrmQuotesPage({
  searchParams,
}: {
  searchParams: { q?: string | string[]; status?: string | string[]; owner?: string | string[] };
}) {
  const q = searchQueryFromParams(searchParams);
  const status = quoteStatusFromParams(searchParams);
  const owner = ownerFilterFromParams(searchParams);

  return (
    <CrmOpportunitiesFrame>
      <CrmPageHeader title="Quotes">
        Warehouse quote book from <code className="text-white/80">public.nte_quotes_h</code>. Status is{" "}
        <code className="text-white/80">open</code>, <code className="text-white/80">expired</code>, or{" "}
        <code className="text-white/80">converted</code> — converted table wins over status letters. Account joins
        existing <code className="text-white/80">nte_customer.cust_num</code>. Conversion KPIs count converted quotes,
        time to convert, expired (lost on this book), and booked SO $ vs quote $ when the extract is present.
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
