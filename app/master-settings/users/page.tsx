import { redirect } from "next/navigation";
import { ADMIN_USERS_HREF } from "../../lib/admin/routes";

/** Legacy Master Settings User Master → Ask Mike Admin. */
export default function MasterSettingsUsersRedirectPage() {
  redirect(ADMIN_USERS_HREF);
}
