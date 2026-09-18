import { redirect } from "next/navigation";
import { CRM_TODAY_HREF } from "../../lib/crm/nav";

/** Alias — mobile field path is /crm/today (Coder 4 follow-ups MVP). */
export default function CrmFieldAliasPage() {
  redirect(CRM_TODAY_HREF);
}
