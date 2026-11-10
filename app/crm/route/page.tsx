import type { Metadata } from "next";
import Link from "next/link";
import CrmPageHeader from "../../components/crm/CrmPageHeader";
import CrmPickOneCompany from "../../components/crm/CrmPickOneCompany";
import { crmPageCombinedDenied } from "../../lib/crm/accountsAuth";
import { localIsoDate, parseIsoDateParam } from "../../lib/crm/fieldPath";
import { CRM_TODAY_HREF } from "../../lib/crm/nav";
import CrmRouteClient from "./CrmRouteClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Route · Ask Mike CRM",
  description: "Today’s and nearby stops for the signed-in salesperson book.",
};

function firstParam(value?: string | string[]): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return String(raw || "").trim();
}

export default async function CrmRoutePage({
  searchParams,
}: {
  searchParams: { date?: string | string[] };
}) {
  const date = parseIsoDateParam(firstParam(searchParams.date), localIsoDate());
  if (await crmPageCombinedDenied()) {
    return <CrmPickOneCompany title="Route" />;
  }
  return (
    <div className="mx-auto w-full max-w-xl px-4 py-5 sm:max-w-3xl sm:px-6">
      <CrmPageHeader title="Route">
        Day’s follow-ups plus nearby accounts from your book. Call, voice note, or log the visit
        outcome — the next follow-up lands on Today.{" "}
        <Link href={CRM_TODAY_HREF} className="text-m-accent hover:underline">
          Today’s list
        </Link>
        .
      </CrmPageHeader>
      <div className="mt-5 pb-20">
        <CrmRouteClient initialDate={date} />
      </div>
    </div>
  );
}
