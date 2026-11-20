import type { Metadata } from "next";
import Link from "next/link";
import CrmCaptureSettings from "../../components/crm/CrmCaptureSettings";
import CrmPageHeader from "../../components/crm/CrmPageHeader";
import CrmPageAccessNotice from "../../components/crm/CrmPageAccessNotice";
import { crmPageDenied } from "../../lib/crm/accountsAuth";
import { publicCaptureQueryError } from "../../lib/crm/captureModel";
import { CRM_ACTIVITY_HREF } from "../../lib/crm/nav";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Mailbox + calendar · Ask Mike CRM",
  description: "Connect Outlook or Google to capture emails and meetings onto accounts and opportunities.",
};

export default async function CrmIntegrationsPage({
  searchParams,
}: {
  searchParams?: { connected?: string | string[]; error?: string | string[]; provider?: string | string[] };
}) {
  if (await crmPageDenied()) {
    return <CrmPageAccessNotice title="Mailbox + calendar" />;
  }
  const errorParam = searchParams && searchParams.error;
  const connectedParam = searchParams && searchParams.connected;
  const error = publicCaptureQueryError(Array.isArray(errorParam) ? errorParam[0] : errorParam);
  const connected = Array.isArray(connectedParam) ? connectedParam[0] : connectedParam;
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
      <CrmPageHeader title="Mailbox + calendar">
        Capture email threads and calendar meetings onto Account and Opportunity activity. Matching uses contact
        and account emails.{" "}
        <Link href={CRM_ACTIVITY_HREF} className="text-m-accent hover:underline">
          Activity
        </Link>{" "}
        still holds manual notes.
      </CrmPageHeader>
      <div className="mt-6">
        <CrmCaptureSettings justConnected={connected === "1"} error={error} />
      </div>
    </div>
  );
}
