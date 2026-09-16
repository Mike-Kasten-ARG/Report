import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ProspectDetailClient from "./ProspectDetailClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Prospect · MCubed CRM",
  description: "CRM prospect detail from Lead-stage opportunities.",
};

export default function CrmProspectDetailPage({ params }: { params: { id: string } }) {
  const prospectId = decodeURIComponent(String(params.id || "")).trim();
  if (!prospectId) notFound();
  return <ProspectDetailClient prospectId={prospectId} />;
}
