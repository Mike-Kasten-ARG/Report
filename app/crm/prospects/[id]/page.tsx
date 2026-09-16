import { redirect } from "next/navigation";
import { crmProspectHref } from "../../../lib/crm/prospectRoutes";

export const dynamic = "force-dynamic";

/** Prospect detail opens on Accounts as a drawer. */
export default function CrmProspectDetailRedirectPage({ params }: { params: { id: string } }) {
  const prospectId = decodeURIComponent(String(params.id || "")).trim();
  redirect(crmProspectHref(prospectId));
}
