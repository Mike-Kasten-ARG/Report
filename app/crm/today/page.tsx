import type { Metadata } from "next";
import CrmPageHeader from "../../components/crm/CrmPageHeader";
import CrmTodayLogSlot from "../../components/crm/CrmTodayLogSlot";
import { localIsoDate, parseIsoDateParam } from "../../lib/crm/fieldPath";
import CrmTodayClient from "./CrmTodayClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Today · Ask Mike CRM",
  description: "Calls, emails, and notes due today, plus opportunity next actions.",
};

function firstParam(value?: string | string[]): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return String(raw || "").trim();
}

function truthy(value?: string | string[]): boolean {
  const raw = firstParam(value).toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes";
}

/**
 * Overdue vs due-today cards (WD #222). Field-path query hooks stay live:
 *   ?date=YYYY-MM-DD  — list day
 *   ?log=1            — open data-crm-slot="today-quick-log-fab"
 *   ?account=         — preselect account on the log slot
 *   ?opp=             — preselect opportunity on the log slot
 */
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
  const openLog = truthy(searchParams.log);
  const accountId = firstParam(searchParams.account);
  const opportunityId = firstParam(searchParams.opp);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <CrmPageHeader title="Today">Calls, emails, and notes due today — plus opportunity next actions.</CrmPageHeader>
      <div className="mt-6 pb-20">
        <CrmTodayClient />
      </div>
      <div
        className="fixed bottom-[max(1rem,env(safe-area-inset-bottom,0px))] right-4 z-30"
        data-crm-slot="today-quick-log-fab"
        data-crm-log-open={openLog ? "1" : ""}
        data-account-id={accountId}
        data-opportunity-id={opportunityId}
      >
        <CrmTodayLogSlot
          variant="fab"
          autoOpen={openLog}
          accountId={accountId}
          opportunityId={opportunityId}
          followUpAt={date}
          type="call"
        />
      </div>
    </div>
  );
}
