import type { Metadata } from "next";
import CrmManagerExceptionsPanel from "../../components/crm/CrmManagerExceptionsPanel";
import CrmPageHeader from "../../components/crm/CrmPageHeader";
import { canViewCrmManagerExceptions } from "../../lib/auth/crmRoles";
import CrmPickOneCompany from "../../components/crm/CrmPickOneCompany";
import { crmPageCombinedDenied, resolveCrmPageContext } from "../../lib/crm/accountsAuth";
import { crmRouteHref } from "../../lib/crm/fieldSales";
import { localIsoDate, parseIsoDateParam } from "../../lib/crm/fieldPath";
import { loadCrmInactivityExceptionsSafe } from "../../lib/crm/inactivityExceptions";
import { demoPayload } from "../../lib/demo/session";
import Link from "next/link";
import CrmFieldClient from "./CrmFieldClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Today · Ask Mike CRM",
  description: "Today’s follow-ups and calls — work the list on the phone.",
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
 * Football Program #223 — Field Today feed + quick-log + stage persist.
 *   ?date=YYYY-MM-DD  — list day
 *   ?log=1            — open data-crm-slot="today-quick-log" / today-quick-log-fab
 *   ?account=         — preselect account on the log slot
 *   ?opp=             — preselect opportunity on the log / stage slots
 */
export default async function CrmTodayPage({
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
  if (await crmPageCombinedDenied()) {
    return <CrmPickOneCompany title="Today" />;
  }
  const ctx = await resolveCrmPageContext();
  const showManagerExceptions = canViewCrmManagerExceptions(ctx.scope);
  let exceptions = null;
  let exceptionsError = "";
  if (showManagerExceptions) {
    const loaded = await loadCrmInactivityExceptionsSafe(ctx.tenantId);
    exceptions = await demoPayload(loaded.data);
    exceptionsError = loaded.error;
  }
  return (
    <div className="mx-auto w-full min-w-0 max-w-xl overflow-x-hidden px-4 py-5 sm:max-w-3xl sm:px-6">
      <CrmPageHeader title="Today">
        Calls and follow-ups due today. Each card shows the customer, contact, phone, reason, related opportunity, and
        due time. Call, Log, Reschedule, Complete, or Open in one tap. Near me puts the closest stop first.{" "}
        <Link href={crmRouteHref({ date: date })} className="text-m-accent hover:underline">
          Route
        </Link>{" "}
        adds nearby book stops plus voice note and visit outcome.
      </CrmPageHeader>
      {showManagerExceptions ? (
        <div className="mt-5">
          <CrmManagerExceptionsPanel data={exceptions} error={exceptionsError} />
        </div>
      ) : null}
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
