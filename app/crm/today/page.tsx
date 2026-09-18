import type { Metadata } from "next";
import CrmPageHeader from "../../components/crm/CrmPageHeader";
import { localIsoDate, parseIsoDateParam } from "../../lib/crm/fieldPath";
import CrmFieldClient from "./CrmFieldClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Today · Ask Mike CRM",
  description: "Today’s follow-ups and calls — log a note in seconds and update opportunity stage from the phone.",
};

function firstParam(value?: string | string[]): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return String(raw || "").trim();
}

function truthy(value?: string | string[]): boolean {
  const raw = firstParam(value).toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes";
}

/** Mobile-first today list. Consumes Coder 4 activities + /crm/today follow-ups. */
export default function CrmTodayPage({
  searchParams,
}: {
  searchParams: {
    date?: string | string[];
    log?: string | string[];
    account?: string | string[];
    opp?: string | string[];
  };
}) {
  const date = parseIsoDateParam(firstParam(searchParams.date), localIsoDate());
  return (
    <div className="mx-auto w-full max-w-xl px-4 py-5 sm:max-w-3xl sm:px-6">
      <CrmPageHeader title="Today">
        Calls and follow-ups due today. Log a call, email, or note in a few seconds, then move the opportunity if the
        stage changed. Near me puts the closest stop first.
      </CrmPageHeader>
      <div className="mt-5 pb-20">
        <CrmFieldClient
          initialDate={date}
          openLog={truthy(searchParams.log)}
          initialAccountId={firstParam(searchParams.account)}
          initialOpportunityId={firstParam(searchParams.opp)}
        />
      </div>
    </div>
  );
}
