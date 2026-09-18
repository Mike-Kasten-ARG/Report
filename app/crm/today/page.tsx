import type { Metadata } from "next";
import CrmPageHeader from "../../components/crm/CrmPageHeader";
import CrmTodayClient from "./CrmTodayClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Today · Ask Mike CRM",
  description: "CRM follow-ups due today from public.crm_activities and opportunity next actions.",
};

/** Chrome-first: header paints immediately; due follow-ups load client-side. */
export default function CrmTodayPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <CrmPageHeader title="Today">
        Follow-ups due today from Account and Opportunity activity, plus opportunity next actions.
        Chrome paints immediately — the list loads from{" "}
        <code className="text-white/80">public.crm_activities</code>.
      </CrmPageHeader>
      <div className="mt-6">
        <CrmTodayClient />
      </div>
    </div>
  );
}
