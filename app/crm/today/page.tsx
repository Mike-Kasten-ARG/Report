import type { Metadata } from "next";
import CrmPageHeader from "../../components/crm/CrmPageHeader";
import CrmTodayClient from "./CrmTodayClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Today · Ask Mike CRM",
  description: "Calls, emails, and notes due today, plus opportunity next actions.",
};

/** Chrome-first daily follow-up list. Overdue vs due-today cards. Not a calendar grid. */
export default function CrmTodayPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <CrmPageHeader title="Today">Calls, emails, and notes due today — plus opportunity next actions.</CrmPageHeader>
      <div className="mt-6">
        <CrmTodayClient />
      </div>
    </div>
  );
}
