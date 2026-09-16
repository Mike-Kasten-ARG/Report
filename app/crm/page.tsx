import { redirect } from "next/navigation";
import { CRM_HOME_HREF } from "../lib/crm/nav";

export default function CrmIndexPage() {
  redirect(CRM_HOME_HREF);
}
