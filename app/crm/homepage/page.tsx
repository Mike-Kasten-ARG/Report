import { redirect } from "next/navigation";
import { CRM_HOME_HREF } from "../../lib/crm/nav";

/** Alias — product landing lives at /crm. */
export default function CrmHomepageAliasPage() {
  redirect(CRM_HOME_HREF);
}
