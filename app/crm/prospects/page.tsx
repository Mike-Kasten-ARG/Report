import { redirect } from "next/navigation";
import { CRM_ACCOUNTS_HREF } from "../../lib/crm/accountsRoutes";

export const dynamic = "force-dynamic";

/** Create Prospect lives on Accounts (+ Create). Keep this path as a redirect. */
export default function CrmProspectsRedirectPage() {
  redirect(CRM_ACCOUNTS_HREF);
}
