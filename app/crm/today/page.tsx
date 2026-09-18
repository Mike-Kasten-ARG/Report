import type { Metadata } from "next";
import CrmPageHeader from "../../components/crm/CrmPageHeader";
import CrmTodayClient from "./CrmTodayClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Today · Ask Mike CRM",
  description: "Today's sales follow-ups from public.crm_activities.",
};

/** Chrome-first daily follow-up list. Not a calendar grid. */
export default function CrmTodayPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <CrmPageHeader title="Today">
        Follow-ups due today, plus overdue. Dates live on{" "}
        <code className="text-white/80">public.crm_activities</code>.
      </CrmPageHeader>
      <div className="mt-6">
        <CrmTodayClient />
      </div>
    </div>
  );
}
